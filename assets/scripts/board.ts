import { Camera, Color, EventTouch, JsonAsset, Label, Mask, Node, resources, Sprite, UIOpacity, UITransform, Vec3 } from 'cc';
import { equippedCat, flowerMotion, portraitStage, Sway } from './artwork';
import { Progress, Round } from './core/garden';
import { getLocale, t } from './core/i18n';
import { levels } from './core/levels';
import { artFrame, label, loadPictures, node, onTap, picture } from './widgets';

type Action = 'settings' | 'shop' | 'undo' | 'find' | 'hint';
type Caption = 'coins' | 'level' | 'caught' | 'rule-0' | 'rule-1' | 'rule-2' |
  'undo' | 'find' | 'hint' | 'find-badge' | 'hint-badge' | 'timer' | 'timer-num';
interface Layer {
  anchor: 'scene' | 'wallet' | 'status' | 'rules' | 'grid' | 'tools' | 'timer';
  x: number; y: number; width: number; height: number;
  image?: string; angle?: number; opacity?: number; sway?: Sway; tap?: Action;
  cat?: boolean; life?: number; alarm?: boolean; inset?: number;
  label?: Caption; language?: 'zh' | 'en'; font?: number; stroke?: number; color?: string;
}
interface Layout { width: number; height: number; background: string; layers: Layer[] }
interface BoardArt { phone: Layout; pad: Layout; palette: string[]; patterns: string[] }
interface Mouse {
  sprite: Sprite; alert: Node; rise: number; reaction: number; offset: number;
}

const peek = 'board/grid-home-peek-open', blink = 'board/grid-home-peek-blink';
const paw = 'board/board-paw-milk-pink', cross = 'board/miss-cross', empty = 'board/heart-empty';
const ink = '#643B22';
let art: BoardArt;

export async function loadBoardArt() {
  const layout = await new Promise<JsonAsset>((resolve, reject) => {
    resources.load('art/board/layout', JsonAsset, (error, data) => error ? reject(error) : resolve(data));
  });
  const data = layout.json as BoardArt;
  // Home owns the shared wallet, decorations and equipped cat frames.
  const images = new Set([peek, blink, paw, cross, empty, ...data.palette, ...data.patterns]);
  for (const page of [data.phone, data.pad]) {
    images.add(page.background);
    for (const layer of page.layers) if (layer.image?.startsWith('board/')) images.add(layer.image);
  }
  await loadPictures([...images]);
  art = data;
}

export function createBoard(parent: Node, camera: Camera, p: Progress, round: Round, actions: Record<Action, () => void>) {
  const level = levels[round.i], n = level.size;
  const { board, page, w, h, uiLeft, uiWidth, uiTop, uiHeight } =
    portraitStage(parent, 'Board', art, layout => layout.background);
  // Distribute extra height between groups. Keep the grid square and the controls together.
  const anchorY = { wallet: 0, status: 0.12, rules: 0.24, grid: 0.48, tools: 0.75, timer: 0.90 };
  const language = getLocale() === 'en-US' ? 'en' : 'zh';
  const captions: Record<Caption, string> = {
    coins: String(p.coins), level: t('home.level', { n: round.i + 1 }), caught: '',
    'rule-0': t('board.rule.color'), 'rule-1': t('board.rule.line'), 'rule-2': t('board.rule.touch'),
    undo: t('board.undo'), find: t('board.find'), hint: t('board.hint'),
    'find-badge': '', 'hint-badge': '+', timer: t('board.timer'), 'timer-num': '',
  };
  const labels = new Map<Caption, Label>();
  const hearts: Sprite[] = [], alarms: Node[] = [];
  const flowers: ((time: number) => void)[] = [];
  const catFrames = equippedCat(p.cat).map(artFrame);
  let cat!: Sprite, frame!: Node, span = 0;
  for (const l of board.layers) {
    if (l.language && l.language !== language) continue;
    const x = l.anchor === 'scene' ? (l.x / board.width - 0.5) * w :
      uiLeft + l.x + (l.anchor === 'wallet' ? 0 : (uiWidth - board.width) / 2);
    const y = l.anchor === 'scene' ? (0.5 - l.y / board.height) * h :
      uiTop - l.y - anchorY[l.anchor] * (uiHeight - board.height);
    if (l.label) {
      const text = label(page, captions[l.label], x, y, l.font, l.width, l.color ?? ink,
        l.label.startsWith('rule-'), !!l.stroke);
      text.isBold = true;
      if (l.stroke) {
        text.outlineColor = new Color('#FFF0D0');
        text.outlineWidth = l.stroke;
      }
      labels.set(l.label, text);
      continue;
    }
    if (l.cat) {
      const body = picture(page, equippedCat(p.cat)[0], x, y, l.width, l.height);
      body.setPosition(x, y + (body.getComponent(UITransform)!.height - l.height) / 2);
      cat = body.getComponent(Sprite)!;
      continue;
    }
    const part = picture(page, l.image!, x, y, l.width, l.height);
    part.getComponent(UITransform)!.setContentSize(l.width, l.height);
    if (l.angle) part.angle = l.angle;
    if (l.opacity !== undefined) part.addComponent(UIOpacity).opacity = Math.round(l.opacity * 255);
    if (l.sway) flowers.push(flowerMotion(part, l.sway));
    if (l.life) hearts[l.life - 1] = part.getComponent(Sprite)!;
    if (l.alarm) alarms.push(part);
    if (l.tap) onTap(part, actions[l.tap]);
    if (l.inset !== undefined) {
      frame = part;
      span = l.width - 2 * l.inset;
    }
  }

  const pitch = span / n, side = pitch - 4;
  const palette = p.settings.pattern ? art.patterns : art.palette;
  const tiles = level.regions.map((region, i) => {
    const x = (i % n + 0.5) * pitch - span / 2;
    const y = span / 2 - (Math.floor(i / n) + 0.5) * pitch;
    // The touch target includes the painted gutter around each tile.
    const cell = node(frame, 'Cell ' + i, x, y, pitch, pitch);
    const tile = picture(cell, palette[region], 0, 0, side, side);
    tile.getComponent(UITransform)!.setContentSize(side, side);
    return cell;
  });
  const frameTransform = frame.getComponent(UITransform)!;
  function cellAt(event: EventTouch) {
    // The canvas camera can be offset in world space on a fixed-height tablet.
    const point = event.getLocation();
    const world = camera.screenToWorld(new Vec3(point.x, point.y, 0));
    const local = frameTransform.convertToNodeSpaceAR(world);
    const col = Math.floor((local.x + span / 2) / pitch);
    const row = Math.floor((span / 2 - local.y) / pitch);
    return col < 0 || row < 0 || col >= n || row >= n ? -1 : row * n + col;
  }

  const mice = new Map<number, Mouse>();
  const marks = new Map<number, Node>();
  let time = 0;
  function paint(i: number, pop = false) {
    if (mice.has(i)) return;
    const cell = tiles[i];
    const old = marks.get(i);
    if (old) { old.removeFromParent(); old.destroy(); marks.delete(i); }
    if (round.found.includes(i)) {
      const clip = node(cell, 'Peek', 0, 0, side, side);
      clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
      const mouse = picture(clip, peek, 0, 0, pitch * 0.95, pitch);
      const alert = picture(cell, 'board/alert', 0, pitch * 0.355, pitch * 0.61, pitch);
      alert.active = false;
      if (pop) for (const other of mice.values()) {
        other.alert.active = true;
        other.reaction = time + 1;
      }
      const sprite = mouse.getComponent(Sprite)!;
      mice.set(i, { sprite, alert, rise: pop ? time : -1, reaction: 0, offset: 0 });
      mouse.setPosition(0, -pitch * 0.32 - (pop ? pitch : 0));
    } else if (round.wrong.includes(i) || round.marks.includes(i)) {
      const mark = picture(cell, paw, 0, pitch * 0.01, pitch * 0.64, pitch);
      if (round.wrong.includes(i)) picture(mark, cross, 0, -pitch * 0.125, pitch * 0.46, pitch);
      marks.set(i, mark);
    }
  }
  tiles.forEach((_, i) => paint(i));

  function gaze(cell: number) {
    for (const [i, mouse] of mice) {
      const dx = (cell % n) - (i % n), dy = Math.floor(cell / n) - Math.floor(i / n);
      mouse.offset = dx / (Math.hypot(dx, dy) || 1) * pitch * 0.04;
    }
  }
  function animate(dt: number) {
    time += dt;
    for (const sway of flowers) sway(time);
    cat.spriteFrame = catFrames[time % 3.85 > 3.68 ? 1 : 0];
    for (const [i, mouse] of mice) {
      const { sprite, alert, rise, reaction, offset } = mouse;
      sprite.spriteFrame = artFrame((time + i * 0.38) % 4.3 > 4.15 ? blink : peek);
      const down = Math.max(0, 1 - (time - rise) / 0.32) ** 3;
      const height = sprite.node.getComponent(UITransform)!.height;
      sprite.node.setPosition(offset, -pitch * 0.32 - height * 0.97 * down);
      alert.active = time < reaction;
    }
  }
  function updateHud(left: number) {
    hearts.forEach((heart, i) => { heart.spriteFrame = artFrame(i < round.life ? 'board/heart' : empty); });
    labels.get('caught')!.string = t('board.count', { found: round.found.length, total: level.mice.length });
    labels.get('find-badge')!.string = String(p.tools.find);
    const timer = labels.get('timer-num')!;
    timer.string = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    timer.color = new Color(left < 30 ? '#AB4930' : ink);
    for (const alarm of alarms) alarm.active = left < 30;
  }
  animate(0);
  return { tiles, paint, animate, updateHud, gaze, cellAt };
}
