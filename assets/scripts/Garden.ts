import { artPage, lettering, Piece, piece, tileSprite } from './artwork';
import { _decorator, AudioClip, AudioSource, Color, Component, EventTouch, game, Game, Graphics, Label, Node, profiler, resources, Sprite, Tween, UITransform, sys, tween, Vec2, Vec3 } from 'cc';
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
  private tiles: Node[] = [];
  private tileSize = 0;
  private hearts: Sprite[] = [];
  private count?: Label;
  private clock?: Label;
  private findBadge?: Label;
  private pending: { cell: number; at: number } | null = null;
  private stroke: { on: boolean; origin: number; moved: boolean; changed: boolean; last: number } | null = null;
  private eyes = new Map<number, { pupils: Node[]; lids: Node[]; homes: Vec3[]; rest: Vec3 }>();
  private look = -1;
  private focusCat: number | null = null;
  private readonly gridSpan = 664;
  private readonly gridTop = 334;
  private gridPitchX = 0;
  private gridSpanX = 0;
  private fraction = 0;
  private liveCat?: Node;
  private liveCatKey = '';
  private blink = 0;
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
      await loadArt();
    } catch {
      if (this.isValid) loading.string = t('loadFailed');
      return;
    }
    if (!this.isValid) return;
    resources.loadDir('audio', AudioClip, (error, clips) => {
      if (!error && this.isValid) for (const clip of clips) this.clips.set(clip.name, clip);
    });
    this.ready = true;
    this.draw();
  }
  onDestroy() {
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
    if (this.liveCat) {
      this.blink = (this.blink + dt) % 4.4;
      swapPicture(this.liveCat, this.liveCatKey + (this.blink > 4.23 ? '-blink' : ''));
    }
    const r = this.p.session;
    if (this.screen !== 'board' || !r) return;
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
    this.flush();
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
    clear(this.root);
    this.liveCat = undefined;
    this.tiles = [];
    this.eyes.clear();
    this.look = -1;
    this.hearts = [];
    this.clock = this.count = this.findBadge = undefined;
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
  private illustratedCat(page: Node, pose: 'hero' | 'board-cat') {
    if (this.p.cat === 4 && pose === 'hero') {
      // The home slot used the five-legged hero. The level explorer is the cat that belongs there.
      this.liveCatKey = 'ui/board-cat';
      this.liveCat = picture(page, 'ui/board-cat', -47.5, 203, 404, 368);
    } else if (this.p.cat === 4) {
      this.liveCatKey = 'ui/board-cat';
      this.liveCat = piece(page, 'board-cat');
    } else {
      const home = pose === 'hero';
      this.liveCatKey = 'cat-' + this.p.cat;
      this.liveCat = picture(page, this.liveCatKey, home ? -47 : -328,
        home ? 202 : -468, home ? 404 : 240, home ? 368 : 235);
    }
    tween(this.liveCat).repeatForever(tween<Node>()
      .to(1.25, { scale: new Vec3(1.008, 0.992, 1) }, { easing: 'sineInOut' })
      .to(1.25, { scale: Vec3.ONE }, { easing: 'sineInOut' })).start();
  }

  private home() {
    const p = this.p;
    const page = artPage(this.root, 'home-field');
    onTap(piece(page, 'gear'), () => this.openSettings());
    const wallet = piece(page, 'wallet');
    const coins = lettering(wallet, String(p.coins), 4, 0, 38, 112, '#FFFFFF');
    coins.enableOutline = false;
    const plus = node(wallet, 'Shop', 78, 0, 73, 79);
    onTap(plus, () => this.navigate('shop'));

    if (getLocale() === 'zh-CN') piece(page, 'title-zh');
    else lettering(page, t('home.title'), 0, 537, 98, 730);
    this.illustratedCat(page, 'hero');
    piece(page, 'peek');

    const active = p.session ?? p.held;
    const index = active?.i ?? Math.min(p.level, levels.length - 1);
    const sign = piece(page, 'continue');
    lettering(sign, t('home.level', { n: index + 1 }), 0, 31, 73, 480);
    lettering(sign, t(active || p.level > 0 ? 'home.continue' : 'home.begin'), 0, -38, 43, 330, '#BD5917');
    onTap(sign, () => this.play(index, false, active?.mode ?? 'campaign'));

    const menus: [Piece, string, Screen, number, number][] = [
      ['levels', 'home.play', 'levels', -48, 35], ['album', 'home.album', 'album', -48, 35],
      ['skins', 'home.skins', 'skins', -48, 35], ['ranks', 'home.ranks', 'records', -48, 35],
      ['checkin', 'home.checkin', 'daily', -78, 38], ['gift', 'home.online', 'online', -59, 37],
      ['contest', 'home.contest', 'contest', -62, 37],
    ];
    for (const [key, caption, destination, y, font] of menus) {
      const target = piece(page, key);
      const w = target.getComponent(UITransform)!.width;
      lettering(target, t(caption), key === 'gift' ? 24 : 0, y, font, w - (key === 'gift' ? 69 : 18));
      onTap(target, () => {
        if (destination === 'levels') this.page = Math.floor(index / 16);
        if (destination === 'album') this.focusCat = null;
        this.navigate(destination);
      });
    }
  }

  private board() {
    const r = this.p.session!;
    const level = levels[r.i];
    const page = artPage(this.root, 'board-field');
    onTap(piece(page, 'gear'), () => this.openSettings());
    const lives = piece(page, this.p.cat === 4 ? 'lives' : 'lives-other');
    if (this.p.cat !== 4) {
      picture(lives, 'ui/portrait-' + this.p.cat, -93, 0, 125, 106);
    }
    for (let i = 0; i < 3; i++) {
      const heart = picture(lives, 'ui/heart', 4 + i * 46, -6, 45, 40);
      this.hearts.push(heart.getComponent(Sprite)!);
    }
    lettering(piece(page, 'level-counter'), t('home.level', { n: r.i + 1 }), 0, 0, 35, 140);
    this.count = lettering(piece(page, 'mouse-counter'), '', 41, 0, 48, 122);
    const rules = piece(page, 'rules');
    for (const [name, x] of [['color', -228], ['line', 52], ['touch', 335]] as const) {
      lettering(rules, t('board.rule.' + name), x, 2, 30, 160, '#693B19', true);
    }

    const frame = piece(page, 'board-rim');
    // The page is scaled a little wider than it is tall, so equal local sizes still look rectangular.
    // Keep the vertical span and size each cell so it is square on screen.
    const sx = Math.abs(page.scale.x) || 1;
    const sy = Math.abs(page.scale.y) || 1;
    const pitchY = this.gridSpan / level.size;
    const pitchX = pitchY * sy / sx;
    const sideY = pitchY - 4;
    const sideX = sideY * sy / sx;
    this.tileSize = sideY;
    this.gridPitchX = pitchX;
    this.gridSpanX = pitchX * level.size;
    level.regions.forEach((region, i) => {
      const col = i % level.size, row = Math.floor(i / level.size);
      const x = -this.gridSpanX / 2 + (col + 0.5) * pitchX;
      const y = this.gridTop - (row + 0.5) * pitchY;
      const tile = tileSprite(frame, x, y, sideX, sideY, region, this.p.settings.pattern);
      this.tiles.push(tile);
      this.bindTile(tile, i);
      this.paint(i);
    });

    this.illustratedCat(page, 'board-cat');
    const tools: [Piece, string, () => void][] = [
      ['undo', 'board.undo', () => {
        this.flush(); undo(r); this.tiles.forEach((_, i) => this.paint(i)); this.save();
      }],
      ['find', 'board.find', () => this.tool('find')],
      ['hint', 'board.hint', () => this.tool('hint')],
    ];
    for (const [key, caption, action] of tools) {
      const control = piece(page, key);
      lettering(control, t(caption), 0, -35, 34, 132);
      onTap(control, action);
    }
    this.findBadge = this.toolBadge(page, 133, '', () => this.tool('find'));
    this.toolBadge(page, 339, '+', () => this.navigate('shop'));
    this.clock = lettering(piece(page, 'timer'), '', 48, 2, 36, 268);
    this.updateHud();
  }

  private toolBadge(page: Node, x: number, value: string, tap: () => void) {
    const badge = picture(page, 'ui/badge', x, -422, 62, 62);
    const caption = lettering(badge, value, 0, 0, 32, 55, '#FFFFFF');
    caption.enableOutline = false;
    onTap(badge, tap);
    return caption;
  }

  private updateHud() {
    const r = this.p.session;
    if (!r || !this.count || !this.clock) return;
    this.hearts.forEach((heart, i) => { heart.grayscale = i >= r.life; });
    this.count.string = t('board.count', { found: r.found.length, total: levels[r.i].size });
    if (this.findBadge) this.findBadge.string = String(this.p.tools.find);
    const left = Math.max(0, this.limit() - r.elapsed);
    this.clock.string = t('board.time', { n: clock(left) });
  }
  private paint(i: number, pop = false) {
    const r = this.p.session!;
    const tile = this.tiles[i], size = this.tileSize;
    this.eyes.delete(i);
    clear(tile);
    if (r.found.includes(i)) {
      const tileH = tile.getComponent(UITransform)!.height;
      const mouse = picture(tile, 'ui/mouse-peek', 0, 0, size * 0.96, size * 1.2);
      const height = mouse.getComponent(UITransform)!.height;
      const rest = new Vec3(0, -tileH / 2 + height / 2, 0);
      mouse.setPosition(rest);
      if (pop) {
        mouse.setScale(0.45, 0.45, 1);
        mouse.setPosition(rest.x, rest.y - size * 0.12, 0);
        tween(mouse).to(0.24, { scale: Vec3.ONE, position: rest }, { easing: 'backOut' }).start();
      }
      const eyes = this.mouseEyes(mouse);
      eyes.rest = mouse.position.clone();
      this.eyes.set(i, eyes);
      if (this.look >= 0) this.aim(i, this.look);
    } else if (r.wrong.includes(i)) {
      picture(tile, 'paw', 0, 0, size * 0.62, size * 0.62);
      label(tile, '×', 8, -8, size * 0.42, size, '#E15B6A');
    } else if (r.marks.includes(i)) picture(tile, 'paw', 0, -2, size * 0.55, size * 0.55);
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
      this.paint(pending.cell);
      this.save();
    }
  }
  private oval(parent: Node, x: number, y: number, w: number, h: number, color: string) {
    const spot = node(parent, 'eye', x, y, w, h);
    const g = spot.addComponent(Graphics);
    g.fillColor = new Color(color);
    g.ellipse(0, 0, w / 2, h / 2);
    g.fill();
    return spot;
  }
  private mouseEyes(mouse: Node) {
    const size = mouse.getComponent(UITransform)!;
    const w = size.width, h = size.height;
    const local = (ix: number, iy: number) => new Vec3((ix - 256) / 512 * w, (185.5 - iy) / 371 * h, 0);
    const homes = [local(195, 311), local(308, 312)];
    const pupils: Node[] = [];
    const lids: Node[] = [];
    for (const home of homes) {
      const pw = 26 / 512 * w, ph = 42 / 371 * h;
      this.oval(mouse, home.x, home.y, pw * 1.85, ph * 1.35, '#F6D7B8');
      pupils.push(this.oval(mouse, home.x, home.y, pw * 0.62, ph * 0.72, '#3A2410'));
      const lid = this.oval(mouse, home.x, home.y, pw * 1.95, ph * 1.4, '#F4C9A6');
      lid.setScale(1, 0.02, 1);
      lids.push(lid);
    }
    return { pupils, lids, homes, rest: new Vec3() };
  }
  private gaze(cell: number) {
    this.look = cell;
    for (const found of this.eyes.keys()) this.aim(found, cell);
  }
  private aim(found: number, cell: number) {
    const eyes = this.eyes.get(found);
    const round = this.p.session;
    if (!eyes || !round) return;
    const n = levels[round.i].size;
    const dx = (cell % n) - (found % n);
    const dy = Math.floor(cell / n) - Math.floor(found / n);
    const len = Math.hypot(dx, dy) || 1;
    const mouseNode = eyes.pupils[0]?.parent;
    const mouse = mouseNode?.getComponent(UITransform);
    const reachX = mouse ? 14 / 512 * mouse.width : 3;
    const reachY = mouse ? 12 / 371 * mouse.height : 3;
    eyes.pupils.forEach((pupil, i) => {
      const home = eyes.homes[i];
      pupil.setPosition(home.x + dx / len * reachX, home.y - dy / len * reachY, 0);
    });
    if (mouseNode) {
      mouseNode.angle = -dx / len * 18;
      mouseNode.setPosition(eyes.rest.x + dx / len * 8, eyes.rest.y - dy / len * 6, 0);
    }
  }
  private blinkMice(except: number) {
    for (const [cell, eyes] of this.eyes) {
      if (cell === except) continue;
      for (const lid of eyes.lids) {
        Tween.stopAllByTarget(lid);
        lid.setScale(1, 0.08, 1);
        tween(lid).to(0.07, { scale: new Vec3(1, 1, 1) }).delay(0.05).to(0.09, { scale: new Vec3(1, 0.02, 1) }).start();
      }
    }
  }
  private bindTile(tile: Node, cell: number) {
    tile.on(Node.EventType.TOUCH_START, () => this.touchStart(cell), this);
    tile.on(Node.EventType.TOUCH_MOVE, (event: EventTouch) => this.touchMove(event), this);
    tile.on(Node.EventType.TOUCH_END, () => this.touchEnd(), this);
    tile.on(Node.EventType.TOUCH_CANCEL, () => this.touchEnd(), this);
  }
  private touchStart(cell: number) {
    this.gaze(cell);
    if (this.pending && this.pending.cell !== cell) this.commitTap();
    const round = this.p.session;
    if (!round || round.found.includes(cell) || round.wrong.includes(cell)) { this.stroke = null; return; }
    this.stroke = { on: !round.marks.includes(cell), origin: cell, moved: false, changed: false, last: cell };
  }
  private cellAt(event: EventTouch) {
    const frame = this.tiles[0]?.parent?.getComponent(UITransform);
    if (!frame) return -1;
    const point = event.getUILocation();
    const local = frame.convertToNodeSpaceAR(new Vec3(point.x, point.y, 0));
    const n = Math.round(Math.sqrt(this.tiles.length));
    const pitchY = this.gridSpan / n;
    const col = Math.floor((local.x + this.gridSpanX / 2) / this.gridPitchX);
    const row = Math.floor((this.gridTop - local.y) / pitchY);
    if (col < 0 || row < 0 || col >= n || row >= n) return -1;
    return row * n + col;
  }
  private touchMove(event: EventTouch) {
    const stroke = this.stroke;
    if (!stroke || !this.p.session) return;
    const here = this.cellAt(event);
    const dragged = Vec2.distance(event.getUIStartLocation(), event.getUILocation()) > 18;
    if (!stroke.moved && !dragged && (here < 0 || here === stroke.origin)) return;
    stroke.moved = true;
    if (here >= 0) this.gaze(here);
    this.fillStroke(stroke.last, here < 0 ? stroke.last : here);
    if (here >= 0) stroke.last = here;
  }
  private fillStroke(from: number, to: number) {
    const n = Math.round(Math.sqrt(this.tiles.length));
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
    this.paint(cell);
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
    this.flush();
    const r = this.p.session!;
    if (this.p.tools[tool] <= 0) { this.navigate('shop'); return; }
    const coins = this.p.coins;
    const result = useTool(this.p, tool);
    if (!result) { this.notice(t('notice.marks')); return; }
    this.afterReveal(r, result.cell, result.outcome, coins);
  }
  private afterReveal(r: Round, cell: number, outcome: Outcome, before: number) {
    if (outcome === 'won' || outcome === 'lost') { this.end(r, outcome === 'won', this.p.coins - before); return; }
    if (outcome !== 'ignored') this.sound(outcome === 'found' ? 'found' : 'miss');
    this.paint(cell, outcome === 'found');
    if (outcome === 'found') this.blinkMice(cell);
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
  private album() {
    if (this.focusCat != null) { this.catDetail(this.focusCat); return; }
    this.header(t('album.title'));
    label(this.root, t('album.team', { owned: this.p.unlocked.length, total: cats.length, coins: this.p.coins }), 0, 268, 18, 420);
    cats.forEach((_, i) => {
      const card = panel(this.root, (i % 3 - 1) * 150, 130 - Math.floor(i / 3) * 230, 142, 210);
      picture(card, 'cat-' + i, 0, 42, 108, 108);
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
    picture(card, 'cat-' + i, 0, 150, 200, 200);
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
    this.header(t('shop.title'));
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
