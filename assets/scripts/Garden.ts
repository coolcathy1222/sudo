import { createHome, loadHomeArt } from './home';
import { createBoard, loadBoardArt } from './board';
import { _decorator, AudioClip, AudioSource, Component, EventTouch, game, Game, Node, profiler, ResolutionPolicy, resources, sys, tween, Vec2, Vec3, view } from 'cc';
import { levels } from './core/levels';
import { buy, buyCat, cats, checkedIn, checkIn, claimOnline, contestIndex, contestReward, equip, fresh, Mode, onlineReady, onlineReward, onlineWait, Outcome, prices, Progress, reveal, Round, start, strokeMark, Tool, undo, useTool } from './core/garden';
import { getLocale, isLocale, locales, setLocale, t } from './core/i18n';
import { button, clear, icon, label, loadArt, node, onTap, panel, picture, swapPicture } from './widgets';

type Screen = 'home' | 'board' | 'levels' | 'album' | 'shop' | 'daily' | 'records' | 'settings' | 'result' | 'skins' | 'online' | 'contest';
const gold = '#F8D56A';
const key = 'zhuoshushu.garden.v1';
const clock = (t: number) => Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');

@_decorator.ccclass('Garden')
export class Garden extends Component {
  private p: Progress = fresh();
  private screen: Screen = 'home';
  private root!: Node;
  private ready = false;
  private backgrounded = false;
  private returning: Screen = 'home';
  private page = 0;
  private boardView?: ReturnType<typeof createBoard>;
  private boardReady = false;
  private boardLoading = false;
  private shopBack: Screen = 'home';
  private finishing?: { round: Round; coins: number; remaining: number };
  private pending: { cell: number; at: number } | null = null;
  private stroke: { on: boolean; origin: number; moved: boolean; changed: boolean; last: number } | null = null;
  private focusCat: number | null = null;
  private fraction = 0;
  private animateHome?: (dt: number) => void;
  private priorPolicy?: ResolutionPolicy;
  private resized = false;
  private albumCats: { portrait: Node; key: string; phase: number; closed: boolean }[] = [];
  private albumTime = 0;
  private lastResult = { level: 0, win: false, coins: 0, seconds: 0, contest: false };
  private audio!: AudioSource;
  private clips = new Map<string, AudioClip>();

  async start() {
    this.load();
    profiler.hideStats();
    this.audio = this.node.addComponent(AudioSource);
    game.on(Game.EVENT_HIDE, this.hide, this);
    game.on(Game.EVENT_SHOW, this.show, this);
    this.root = node(this.node, 'Garden UI', 0, 0, 480, 800);
    const loading = label(this.root, t('loading'), 0, 0);
    try {
      await Promise.all([loadArt(), loadHomeArt()]);
    } catch {
      if (this.isValid) loading.string = t('loadFailed');
      return;
    }
    if (!this.isValid) return;
    resources.loadDir('audio', AudioClip, (error, clips) => {
      if (!error && this.isValid) for (const clip of clips) this.clips.set(clip.name, clip);
    });
    view.on('design-resolution-changed', this.onResize, this);
    this.ready = true;
    this.draw();
  }
  private onResize() { this.resized = this.screen === 'home' || this.screen === 'board'; }
  onDestroy() {
    view.off('design-resolution-changed', this.onResize, this);
    this.restoreResolution();
    game.off(Game.EVENT_HIDE, this.hide, this);
    game.off(Game.EVENT_SHOW, this.show, this);
  }
  private load() {
    const base = fresh();
    try {
      const saved = sys.localStorage.getItem(key);
      if (saved) {
        const data = JSON.parse(saved);
        this.p = Object.assign(base, data);
        this.p.settings = Object.assign(base.settings, data.settings ?? {});
        this.p.tools = Object.assign(base.tools, data.tools ?? {});
      } else this.p = base;
    } catch { this.p = base; }
    if (!isLocale(this.p.settings.locale)) this.p.settings.locale = 'zh-CN';
    setLocale(this.p.settings.locale);
  }
  private save() { sys.localStorage.setItem(key, JSON.stringify(this.p)); }
  private hide() { this.flush(); this.backgrounded = true; this.save(); }
  private show() { this.backgrounded = false; }
  private sound(name: string) {
    const clip = this.clips.get(name);
    if (this.p.settings.sound && clip) this.audio.playOneShot(clip, 0.55);
  }
  update(dt: number) {
    if (!this.ready || this.backgrounded) return;
    if (this.resized && !this.finishing) {
      this.flush();
      this.draw();
    }
    this.animateHome?.(dt);
    this.boardView?.animate(dt);
    if (this.finishing) {
      this.finishing.remaining -= dt;
      if (this.finishing.remaining <= 0) {
        const { round, coins } = this.finishing;
        this.finishing = undefined;
        this.end(round, true, coins);
      }
      return;
    }
    if (this.screen === 'album') {
      this.albumTime = (this.albumTime + dt) % 4.4;
      for (const cat of this.albumCats) {
        const closed = (this.albumTime + cat.phase) % 4.4 >= 4.23;
        if (cat.closed !== closed) {
          swapPicture(cat.portrait, cat.key + (closed ? '-blink' : ''));
          cat.closed = closed;
        }
      }
    }
    const r = this.p.session;
    if (!this.boardView || !r) return;
    if (this.pending && Date.now() - this.pending.at >= 280) this.commitTap();
    this.fraction += dt;
    if (this.fraction < 1) return;
    r.elapsed += Math.floor(this.fraction);
    this.fraction %= 1;
    if (r.elapsed >= this.limit()) {
      this.p.session = null;
      this.end(r, false, 0);
    } else this.updateHud();
  }
  private limit() { return 120; }
  private navigate(s: Screen) {
    if (this.finishing) return;
    this.flush();
    if (s === 'shop' && this.screen !== 'shop') this.shopBack = this.screen === 'board' ? 'board' : 'home';
    if (s !== 'album') this.focusCat = null;
    this.screen = s;
    this.save();
    this.draw();
  }
  private play(index: number, restart = false, mode: Mode = 'campaign') {
    this.flush();
    start(this.p, index, restart, mode);
    if (!this.p.session) return;
    this.fraction = 0;
    this.navigate('board');
  }
  private draw() {
    setLocale(this.p.settings.locale);
    this.animateHome = undefined;
    if (this.screen === 'home' || this.screen === 'board') {
      if (!this.priorPolicy) {
        this.priorPolicy = view.getResolutionPolicy();
        const size = view.getDesignResolutionSize();
        view.setDesignResolutionSize(size.width, size.height, ResolutionPolicy.FIXED_HEIGHT);
      }
    } else this.restoreResolution();
    this.resized = false;
    clear(this.root);
    this.boardView = undefined;
    this.albumCats = [];
    this.albumTime = 0;
    if (this.screen !== 'board' && this.screen !== 'home') picture(this.root, 'garden-bg', 0, 0, 480, 800, true);
    switch (this.screen) {
      case 'home': return this.home();
      case 'board': return this.board();
      case 'result': return this.result();
      case 'levels': return this.map();
      case 'album': return this.album();
      case 'skins': return this.skins();
      case 'settings': return this.settings();
      case 'shop': return this.shop();
      case 'daily': return this.daily();
      case 'online': return this.online();
      case 'contest': return this.contest();
      case 'records': return this.records();
    }
  }
  private header(title: string, back: Screen = 'home') {
    button(this.root, t('back'), -186, 352, 84, 44, () => this.navigate(back));
    label(panel(this.root, 8, 352, 196, 48), title, 0, 0, 22, 180);
    this.coins(164, 352);
  }
  private coins(x: number, y: number) {
    const pill = panel(this.root, x, y, 132, 44, '#FFF8EE', 22);
    icon(pill, 'coin', -46, 0, 28);
    label(pill, String(this.p.coins), 8, 0, 18, 70);
    const plus = panel(this.root, x + 78, y, 32, 32, gold, 16);
    label(plus, '+', 0, 0, 20, 28);
    onTap(plus, () => this.navigate('shop'));
  }
  private restoreResolution() {
    if (!this.priorPolicy) return;
    const size = view.getDesignResolutionSize();
    view.setDesignResolutionSize(size.width, size.height, this.priorPolicy);
    this.priorPolicy = undefined;
  }
  private home() {
    const p = this.p;
    const active = p.session ?? p.held;
    const index = active?.i ?? Math.min(p.level, levels.length - 1);
    this.animateHome = createHome(this.root, {
      coins: p.coins, level: index + 1, resume: !!active || p.level > 0, cat: p.cat,
    }, {
      settings: () => this.openSettings(),
      shop: () => this.navigate('shop'),
      play: () => this.play(index, false, active?.mode ?? 'campaign'),
      album: () => { this.focusCat = null; this.navigate('album'); },
      records: () => this.navigate('records'),
      daily: () => this.navigate('daily'),
    });
  }

  private board() {
    if (!this.boardReady) {
      const loading = label(this.root, t('loading'), 0, 0);
      if (this.boardLoading) return;
      this.boardLoading = true;
      loadBoardArt().then(() => {
        this.boardLoading = false;
        this.boardReady = true;
        if (this.isValid && this.screen === 'board') this.draw();
      }, () => {
        this.boardLoading = false;
        if (!this.isValid || this.screen !== 'board') return;
        if (loading.isValid) loading.string = t('loadFailed');
        button(this.root, t('back'), 0, -80, 160, 50, () => this.navigate('home'));
      });
      return;
    }
    const r = this.p.session!;
    const board = createBoard(this.root, this.p, r, {
      settings: () => { if (!this.finishing) this.openSettings(); },
      shop: () => this.navigate('shop'),
      undo: () => {
        if (this.finishing) return;
        this.flush();
        const previous = r.marks;
        undo(r);
        for (const cell of new Set([...previous, ...r.marks])) {
          if (previous.includes(cell) !== r.marks.includes(cell)) board.paint(cell);
        }
        this.save();
      },
      find: () => this.tool('find'),
      hint: () => this.tool('hint'),
    });
    this.boardView = board;
    board.tiles.forEach((tile, i) => this.bindTile(tile, i));
    this.updateHud();
  }

  private updateHud() {
    const round = this.p.session;
    if (round) this.boardView?.updateHud(Math.max(0, this.limit() - round.elapsed));
  }
  private flush() {
    if (this.pending) this.commitTap();
    this.stroke = null;
  }
  private commitTap() {
    const pending = this.pending;
    this.pending = null;
    const round = this.p.session;
    if (!pending || !round || this.screen !== 'board') return;
    if (round.found.includes(pending.cell) || round.wrong.includes(pending.cell)) return;
    if (strokeMark(round, pending.cell, !round.marks.includes(pending.cell), true)) {
      this.boardView!.paint(pending.cell);
      this.save();
    }
  }
  private bindTile(tile: Node, cell: number) {
    tile.on(Node.EventType.TOUCH_START, () => this.touchStart(cell), this);
    tile.on(Node.EventType.TOUCH_MOVE, (event: EventTouch) => this.touchMove(event), this);
    tile.on(Node.EventType.TOUCH_END, () => this.touchEnd(), this);
    tile.on(Node.EventType.TOUCH_CANCEL, () => this.touchEnd(), this);
  }
  private touchStart(cell: number) {
    this.boardView!.gaze(cell);
    if (this.pending && this.pending.cell !== cell) this.commitTap();
    const round = this.p.session;
    if (!round || round.found.includes(cell) || round.wrong.includes(cell)) { this.stroke = null; return; }
    this.stroke = { on: !round.marks.includes(cell), origin: cell, moved: false, changed: false, last: cell };
  }
  private touchMove(event: EventTouch) {
    const stroke = this.stroke;
    if (!stroke || !this.p.session) return;
    const here = this.boardView!.cellAt(event);
    const dragged = Vec2.distance(event.getUIStartLocation(), event.getUILocation()) > 18;
    if (!stroke.moved && !dragged && (here < 0 || here === stroke.origin)) return;
    stroke.moved = true;
    if (here >= 0) this.boardView!.gaze(here);
    this.fillStroke(stroke.last, here < 0 ? stroke.last : here);
    if (here >= 0) stroke.last = here;
  }
  private fillStroke(from: number, to: number) {
    const n = levels[this.p.session!.i].size;
    const c0 = from % n, r0 = Math.floor(from / n);
    const c1 = to % n, r1 = Math.floor(to / n);
    const steps = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0), 1);
    for (let s = 0; s <= steps; s++) {
      const col = Math.round(c0 + (c1 - c0) * s / steps);
      const row = Math.round(r0 + (r1 - r0) * s / steps);
      this.applyStroke(row * n + col);
    }
  }
  private applyStroke(cell: number) {
    const stroke = this.stroke;
    const round = this.p.session;
    if (!stroke || !round) return;
    const changed = strokeMark(round, cell, stroke.on, !stroke.changed);
    if (!changed) return;
    stroke.changed = true;
    this.boardView!.paint(cell);
  }
  private touchEnd() {
    const stroke = this.stroke;
    this.stroke = null;
    const round = this.p.session;
    if (!stroke || !round || this.screen !== 'board') return;
    if (stroke.moved) {
      this.pending = null;
      if (stroke.changed) this.save();
      return;
    }
    const now = Date.now();
    if (this.pending?.cell === stroke.origin && now - this.pending.at < 300) {
      this.pending = null;
      const coins = this.p.coins;
      this.afterReveal(round, stroke.origin, reveal(this.p, stroke.origin), coins);
    } else this.pending = { cell: stroke.origin, at: now };
  }
  private tool(tool: Tool) {
    if (!this.p.session) return;
    this.flush();
    const r = this.p.session!;
    if (this.p.tools[tool] <= 0) { this.navigate('shop'); return; }
    const coins = this.p.coins;
    const result = useTool(this.p, tool);
    if (!result) { this.notice(t('notice.marks')); return; }
    this.afterReveal(r, result.cell, result.outcome, coins);
  }
  private afterReveal(r: Round, cell: number, outcome: Outcome, before: number) {
    if (outcome === 'lost') { this.end(r, false, 0); return; }
    if (outcome === 'won') {
      // The model already committed the reward. Show the last capture before leaving the board.
      this.finishing = { round: r, coins: this.p.coins - before, remaining: 1 };
      this.boardView!.paint(cell, true);
      this.boardView!.updateHud(Math.max(0, this.limit() - r.elapsed));
      this.save();
      return;
    }
    if (outcome !== 'ignored') this.sound(outcome === 'found' ? 'found' : 'miss');
    this.boardView!.paint(cell, outcome === 'found');
    this.updateHud();
    this.save();
  }
  private end(r: Round, win: boolean, coins: number) {
    this.pending = null;
    this.lastResult = { level: r.i, win, coins, seconds: r.elapsed, contest: (r.mode ?? 'campaign') === 'contest' };
    this.sound(win ? 'win' : 'miss');
    this.navigate('result');
  }
  private result() {
    const { level, win, coins, seconds, contest } = this.lastResult;
    const card = panel(this.root, 0, 20, 396, 470);
    picture(card, win ? 'cat-' + this.p.cat : 'mouse-0', 0, 130, 150, 150);
    label(card, t(win ? 'result.win' : 'result.lose'), 0, 20, 28, 360);
    const detail = !win ? t('result.free')
      : contest ? t('result.contest', { time: clock(seconds), bonus: coins ? t('result.bonus', { coins }) : t('result.best') })
      : t(coins ? 'result.first' : 'result.again', { time: clock(seconds), coins });
    label(card, detail, 0, -28, 18, 360);
    const last = level + 1 === levels.length;
    const again = contest ? 'result.contestBack' : win ? last ? 'result.records' : 'result.next' : 'result.retry';
    button(card, t(again), 0, -100, 256, 56, () => {
      if (contest && win) this.navigate('contest');
      else if (win && last) this.navigate('records');
      else this.play(win ? level + 1 : level, true, contest ? 'contest' : 'campaign');
    }, gold, 22);
    button(card, t('result.home'), 0, -172, 170, 46, () => this.navigate('home'));
    card.setScale(0.75, 0.75, 1);
    tween(card).to(0.32, { scale: Vec3.ONE }, { easing: 'backOut' }).start();
  }
  private map() {
    this.header(t('map.title'));
    const card = panel(this.root, 0, -10, 440, 560);
    label(card, t('map.progress', { done: this.p.level, total: levels.length }), 0, 236, 20, 400);
    levels.slice(this.page * 16, this.page * 16 + 16).forEach((_, n) => {
      const i = n + this.page * 16, locked = i > this.p.level;
      button(card, locked ? t('map.cell', { n: i + 1 }) : String(i + 1), (n % 4 - 1.5) * 100, 150 - Math.floor(n / 4) * 72, 90, 56,
        () => locked ? this.notice(t('notice.unlock')) : this.play(i), locked ? '#E7DCC8' : i === this.p.level ? gold : '#FFF8EE');
    });
    if (this.page > 0) button(card, t('map.prev'), -100, -230, 140, 46, () => { this.page--; this.draw(); });
    if ((this.page + 1) * 16 < levels.length) button(card, t('map.next'), 100, -230, 140, 46, () => { this.page++; this.draw(); });
  }
  private albumPortrait(card: Node, index: number, y: number, size: number, phase: number) {
    const key = 'album/cat-' + index;
    const portrait = picture(card, key, 0, y, size, size);
    this.albumCats.push({ portrait, key, phase, closed: false });
  }
  private album() {
    if (this.focusCat != null) { this.catDetail(this.focusCat); return; }
    this.header(t('album.title'));
    label(this.root, t('album.team', { owned: this.p.unlocked.length, total: cats.length, coins: this.p.coins }), 0, 268, 18, 420);
    cats.forEach((_, i) => {
      const card = panel(this.root, (i % 3 - 1) * 150, 130 - Math.floor(i / 3) * 230, 142, 210);
      this.albumPortrait(card, i, 42, 108, i * 0.62);
      label(card, t('cat.' + i), 0, -28, 15, 128);
      const owned = this.p.unlocked.includes(i);
      const caption = this.p.cat === i ? t('skins.using') : owned ? t('album.owned') : t('shop.price', { n: prices[i] });
      label(card, caption, 0, -72, 14, 128);
      onTap(card, () => { this.focusCat = i; this.draw(); });
    });
  }
  private catDetail(i: number) {
    button(this.root, t('back'), -186, 352, 84, 44, () => { this.focusCat = null; this.draw(); });
    label(panel(this.root, 8, 352, 196, 48), t('cat.' + i), 0, 0, 22, 180);
    const card = panel(this.root, 0, -16, 420, 560);
    this.albumPortrait(card, i, 150, 200, 2);
    label(card, t('album.bio.' + i), 0, -10, 18, 360, '#6B4226', true);
    const owned = this.p.unlocked.includes(i);
    if (!owned) button(card, t('album.buy', { n: prices[i] }), 0, -150, 260, 52, () => {
      if (!buyCat(this.p, i)) this.notice(t('notice.coins'));
      else { this.save(); this.draw(); }
    }, gold, 20);
    else if (this.p.cat !== i) button(card, t('album.use'), 0, -150, 220, 52, () => {
      if (equip(this.p, i)) { this.save(); this.draw(); }
    }, gold, 20);
    else label(card, t('skins.using'), 0, -150, 22, 240);
    label(card, t('shop.price', { n: this.p.coins }), 0, -210, 16, 240);
  }
  private skins() {
    this.header(t('skins.title'));
    cats.forEach((_, i) => {
      const card = panel(this.root, (i % 3 - 1) * 150, 150 - Math.floor(i / 3) * 230, 142, 214);
      picture(card, 'cat-' + i, 0, 36, 108, 108);
      label(card, t('cat.' + i), 0, -40, 15, 128);
      const owned = this.p.unlocked.includes(i);
      const caption = this.p.cat === i ? t('skins.using') : owned ? t('skins.use') : t('skins.unlock', { n: prices[i] });
      button(card, caption, 0, -78, 122, 34, () => {
        const ok = owned ? equip(this.p, i) : buyCat(this.p, i);
        if (!ok) this.notice(t('notice.coins'));
        else { this.save(); this.draw(); }
      }, '#F4DEAB', 13);
    });
  }
  private shop() {
    this.header(t('shop.title'), this.shopBack);
    const card = panel(this.root, 0, 10, 420, 420);
    ([['find', 30], ['hint', 15]] as [Tool, number][]).forEach(([tool, price], i) => {
      const y = 110 - i * 130;
      icon(card, tool === 'find' ? 'find' : 'bulb', -150, y, 48);
      label(card, t('shop.owned', { name: t('shop.' + tool), n: this.p.tools[tool] }), -20, y + 18, 22, 200);
      label(card, t('shop.' + tool + 'Desc'), -20, y - 16, 15, 210);
      button(card, t('shop.price', { n: price }), 130, y, 110, 48, () => {
        if (!buy(this.p, tool)) this.notice(t('notice.coins')); else { this.save(); this.draw(); }
      }, gold, 16);
    });
    button(card, t('home.skins'), 0, -150, 220, 48, () => this.navigate('skins'));
  }
  private daily() {
    this.header(t('daily.title'));
    const card = panel(this.root, 0, 20, 390, 400);
    picture(card, 'mouse-2', 0, 80, 140, 140);
    label(card, t('daily.streak', { n: this.p.streak }), 0, -30, 24, 340);
    button(card, t(checkedIn(this.p) ? 'daily.done' : 'daily.claim'), 0, -110, 250, 56, () => {
      if (checkIn(this.p)) { this.save(); this.draw(); this.sound('found'); }
    }, gold);
  }
  private online() {
    this.header(t('online.title'));
    const card = panel(this.root, 0, 20, 390, 400);
    icon(card, 'gift', 0, 90, 80);
    const ready = onlineReady(this.p);
    const left = Math.max(0, Math.ceil((this.p.onlineAt + onlineWait - Date.now()) / 1000));
    label(card, ready ? t('online.ready', { n: onlineReward }) : t('online.wait', { time: clock(left) }), 0, -20, 22, 340);
    button(card, t('online.claim'), 0, -110, 220, 56, () => {
      if (claimOnline(this.p)) { this.save(); this.draw(); this.sound('found'); }
    }, ready ? gold : '#E7DCC8');
  }
  private contest() {
    this.header(t('contest.title'));
    const index = contestIndex();
    const card = panel(this.root, 0, 20, 400, 420);
    picture(card, 'cat-4', 0, 100, 130, 130);
    label(card, t('contest.level', { n: index + 1 }), 0, -10, 24, 360);
    label(card, this.p.contestBest < 0 ? t('contest.none') : t('contest.best', { time: clock(this.p.contestBest) }), 0, -48, 18, 360);
    label(card, t('contest.reward', { n: contestReward }), 0, -84, 16, 360);
    const resume = this.p.session?.mode === 'contest' && this.p.session.i === index;
    button(card, t(resume ? 'contest.resume' : 'contest.play'), 0, -145, 240, 56, () => this.play(index, !resume, 'contest'), gold);
  }
  private records() {
    this.header(t('ranks.title'));
    const card = panel(this.root, 0, -10, 430, 560);
    label(card, t('ranks.progress', { done: this.p.level, total: levels.length }), 0, 236, 22, 390);
    const rows = this.p.records.slice(-8).reverse();
    if (!rows.length) label(card, t('ranks.empty'), 0, 20, 18, 380);
    rows.forEach((r, i) => label(card, t('ranks.row', {
      n: i + 1, level: r.i + 1, time: clock(r.t), hearts: '♥'.repeat(r.life)
    }), 0, 170 - i * 46, 16, 390));
  }
  private openSettings() {
    this.returning = this.screen === 'settings' ? 'home' : this.screen;
    this.navigate('settings');
  }
  private settings() {
    this.header(t('settings.title'), this.returning);
    const card = panel(this.root, 0, 0, 420, 470);
    const options: ['sound' | 'pattern', string][] = [['sound', 'settings.sound'], ['pattern', 'settings.pattern']];
    options.forEach(([name, title], i) => {
      const on = this.p.settings[name];
      label(card, t(title), -70, 150 - i * 78, 20, 210);
      button(card, t(on ? 'settings.on' : 'settings.off'), 120, 150 - i * 78, 82, 42, () => {
        this.p.settings[name] = !on;
        this.save();
        this.draw();
      }, on ? '#D3E4AD' : '#E9DEC5');
    });
    label(card, t('settings.language'), -70, -6, 20, 210);
    button(card, t('settings.lang.' + getLocale()), 110, -6, 110, 42, () => {
      const next = locales[(locales.indexOf(getLocale()) + 1) % locales.length];
      this.p.settings.locale = next;
      setLocale(next);
      this.save();
      this.draw();
    }, gold, 16);
    if (this.returning === 'board' && this.p.session) {
      button(card, t('settings.restart'), 0, -100, 240, 46, () => this.play(this.p.session!.i, true, this.p.session!.mode ?? 'campaign'));
      button(card, t('settings.home'), 0, -162, 240, 46, () => this.navigate('home'));
    } else label(card, t('settings.patternHelp'), 0, -150, 15, 380, '#6B4226', true);
  }
  private notice(message: string) {
    const n = panel(this.root, 0, -230, 360, 46, '#F9EAC4');
    label(n, message, 0, 0, 16, 340);
    this.scheduleOnce(() => { if (n.isValid) n.destroy(); }, 1.35);
  }
}
