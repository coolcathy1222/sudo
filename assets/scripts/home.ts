import { JsonAsset, Mask, Node, Rect, resources, Size, Sprite, SpriteFrame, sys, UIOpacity, UITransform, view } from 'cc';
import { getLocale, t } from './core/i18n';
import { artFrame, label, loadPictures, node, onTap, picture } from './widgets';

type Anchor = 'self' | 'hud' | 'title' | 'actors' | 'play' | 'cards' | 'stones';
type Action = 'settings' | 'shop' | 'play' | 'album' | 'records' | 'daily';
type Caption = 'coins' | 'level' | 'continue' | 'album' | 'ranking' | 'check-in';
interface Placement { x: number; y: number; width: number; anchor: Anchor }
interface Sway { anchor: [number, number]; period: number; delay: number; amplitude: number }
interface Layer extends Placement {
  image?: string; label?: Caption; language?: 'zh' | 'en'; font?: number; stroke?: number; color?: string;
  angle?: number; opacity?: number; sway?: Sway; notice?: 'cat' | 'mouse';
}
interface Artboard {
  width: number; height: number; layers: Layer[]; hits: (Placement & { height: number; action: Action })[];
}
interface Atlas {
  image: string; columns: number; count: number; width: number; height: number; gutter: number;
  bodyHeightRatio: number; topPaddingRatio: number;
}
interface HomeArt { phone: Artboard; pad: Artboard; mouseAtlas: Atlas }
interface HomeState { coins: number; level: number; resume: boolean; cat: number }
let art: HomeArt;
let poses: SpriteFrame[];

export async function loadHomeArt() {
  const layout = await new Promise<JsonAsset>((resolve, reject) => {
    resources.load('art/home/layout', JsonAsset, (error, data) => error ? reject(error) : resolve(data));
  });
  art = layout.json as HomeArt;
  const atlas = art.mouseAtlas;
  const images = new Set([atlas.image, 'cat-blink-printed']);
  for (const board of [art.phone, art.pad]) {
    for (const layer of board.layers) if (layer.image && layer.image !== 'mouse') images.add(layer.image);
  }
  await loadPictures(Array.from(images, name => 'home/' + name));
  const texture = artFrame('home/' + atlas.image).texture;
  poses = Array.from({ length: atlas.count }, (_, i) => {
    const x = (i % atlas.columns) * (atlas.width + 2 * atlas.gutter) + atlas.gutter;
    const y = Math.floor(i / atlas.columns) * (atlas.height + 2 * atlas.gutter) + atlas.gutter;
    const frame = new SpriteFrame();
    frame.reset({ texture, rect: new Rect(x, y, atlas.width, atlas.height), originalSize: new Size(atlas.width, atlas.height) });
    frame.packable = false;
    return frame;
  });
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const clamp = (t: number) => Math.max(0, Math.min(1, t));
function peekDepth(t: number) {
  if (t < 0.84 || t >= 5.22) return 0.82;
  if (t < 1.22) return 0.82 - 0.52 * easeOut((t - 0.84) / 0.38);
  if (t < 1.56) return 0.30;
  if (t < 1.94) return 0.30 * (1 - easeOut((t - 1.56) / 0.38));
  if (t < 4.67) return 0;
  return 0.82 * ((t - 4.67) / 0.55) ** 2;
}
const earBursts = [[1.05, 0.51], [2.24, 0.64], [3.63, 0.51]];
function mouseFrame(t: number) {
  if (t >= 3.22 && t < 3.37) return 24;
  for (const [start, length] of earBursts) {
    const u = (t - start) / length;
    if (u > 0 && u < 1) return Math.round(u * 23);
  }
  return 0;
}

export function createHome(parent: Node, state: HomeState, actions: Record<Action, () => void>) {
  const { width, height } = view.getVisibleSize();
  const safe = sys.getSafeAreaRect(false);
  const board = width / height < 0.65 ? art.phone : art.pad;
  // Keep the groups proportional, and use extra space between them. Wide windows
  // retain a portrait stage with a mirrored continuation of the forest on either side.
  const stageWidth = Math.min(width, height * Math.max(0.8, board.width / board.height));
  const stageLeft = (width - stageWidth) / 2;
  const usableLeft = Math.max(stageLeft, safe.x);
  const usableRight = Math.min(stageLeft + stageWidth, safe.x + safe.width);
  const scale = Math.min((usableRight - usableLeft) / board.width, safe.height / board.height);
  const page = node(parent, 'Home', 0, 0, board.width, board.height);
  page.setScale(scale, scale, 1);
  const w = stageWidth / scale, h = height / scale;
  const uiLeft = (usableLeft - width / 2) / scale;
  const uiWidth = (usableRight - usableLeft) / scale;
  const uiTop = (safe.y + safe.height - height / 2) / scale;
  const uiHeight = safe.height / scale;
  const anchorY = { hud: 0, title: 0.19, actors: 0.55, play: 0.64, cards: 0.80, stones: 0.95 };
  function position(l: Placement) {
    if (l.anchor === 'self') return { x: (l.x / board.width - 0.5) * w, y: (0.5 - l.y / board.height) * h };
    const ax = l.anchor === 'hud' ? 0 : 0.5, ay = anchorY[l.anchor];
    const scenic = l.anchor === 'actors' || l.anchor === 'stones';
    const x = (scenic ? -w / 2 : uiLeft) + l.x + ax * ((scenic ? w : uiWidth) - board.width);
    const y = (scenic ? h / 2 : uiTop) - l.y - ay * ((scenic ? h : uiHeight) - board.height);
    return { x, y };
  }

  const field = 'home/' + board.layers[0].image;
  const edgeCount = Math.ceil((width - stageWidth) / (2 * stageWidth));
  for (let i = -edgeCount; i <= edgeCount; i++) {
    const bg = picture(page, field, i * w, 0, w, h);
    bg.getComponent(UITransform)!.setContentSize(w, h);
    if (i % 2) bg.setScale(-1, 1, 1);
  }
  const captions: Record<Caption, string> = {
    coins: String(state.coins), level: t('home.level', { n: state.level }),
    continue: t(state.resume ? 'home.continue' : 'home.begin'), album: t('home.album'),
    ranking: t('home.ranks'), 'check-in': t('home.checkin'),
  };
  const language = getLocale() === 'en-US' ? 'en' : 'zh';
  const flowers: { node: Node; sway: Sway }[] = [];
  const notices: { opacity: UIOpacity; mouse: boolean }[] = [];
  const explorer = state.cat === 4;
  const catKey = explorer ? 'home/cat-printed' : 'cat-' + state.cat;
  const catFrames = [artFrame(catKey), artFrame(explorer ? 'home/cat-blink-printed' : catKey + '-blink')];
  let cat!: Sprite, mouse!: Sprite, mouseY = 0, mouseHeight = 0;
  for (const l of board.layers.slice(1)) {
    if (l.language && l.language !== language) continue;
    const { x, y } = position(l);
    if (l.label) {
      const text = label(page, captions[l.label], x, y, l.font, l.width, l.color, false, !!l.stroke);
      text.isBold = true;
      text.outlineWidth = l.stroke ?? 0;
      continue;
    }
    if (l.image === 'mouse') {
      const rock = board.layers.find(layer => layer.image === 'stone')!;
      const stoneHeight = rock.width * artFrame('home/stone').height / artFrame('home/stone').width;
      const clipBottom = position(rock).y - 0.15 * stoneHeight;
      const clipHeight = h / 2 - clipBottom;
      const clip = node(page, 'Mouse behind rock', 0, clipBottom + clipHeight / 2, w, clipHeight);
      clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
      mouseHeight = l.width * art.mouseAtlas.bodyHeightRatio;
      const padding = l.width * art.mouseAtlas.topPaddingRatio;
      mouseY = y - clip.position.y + padding / 2;
      const body = node(clip, 'Mouse', x, mouseY, l.width, mouseHeight + padding);
      mouse = body.addComponent(Sprite);
      mouse.sizeMode = Sprite.SizeMode.CUSTOM;
      mouse.spriteFrame = poses[0];
      continue;
    }
    if (l.image === 'cat-watercolor-halo' && !explorer) continue;
    const isCat = l.image === 'cat-printed';
    const key = isCat ? catKey : 'home/' + l.image;
    const reference = artFrame('home/' + l.image);
    const drawHeight = l.width * reference.height / reference.width;
    const sprite = picture(page, key, x, y, l.width, drawHeight);
    if (isCat) {
      cat = sprite.getComponent(Sprite)!;
      const actual = sprite.getComponent(UITransform)!.height;
      sprite.setPosition(x, y + (actual - drawHeight) / 2);
    }
    sprite.angle = l.angle ?? 0;
    if (l.opacity !== undefined || l.notice) {
      const opacity = sprite.addComponent(UIOpacity);
      opacity.opacity = Math.round(255 * (l.opacity ?? 1));
      if (l.notice) notices.push({ opacity, mouse: l.notice === 'mouse' });
    }
    if (l.sway) {
      const [ax, ay] = l.sway.anchor;
      const transform = sprite.getComponent(UITransform)!;
      transform.setAnchorPoint(ax, 1 - ay);
      sprite.setPosition(x + (ax - 0.5) * transform.width, y + (0.5 - ay) * transform.height);
      flowers.push({ node: sprite, sway: l.sway });
    }
  }
  for (const hit of board.hits) {
    const { x, y } = position(hit);
    onTap(node(page, hit.action, x, y, hit.width, hit.height), actions[hit.action]);
  }

  let clock = 2.08;
  function animate(dt: number) {
    clock += dt;
    const t = clock % 7.1, depth = peekDepth(t);
    mouse.node.active = depth < 0.82;
    if (mouse.node.active) {
      mouse.node.setPosition(mouse.node.position.x, mouseY - depth * mouseHeight);
      mouse.spriteFrame = poses[mouseFrame(t)];
    }
    const notice = easeOut(clamp((t - 1.02) / 0.14)) * clamp((5.22 - t) / 0.26);
    for (const ray of notices) ray.opacity.opacity = Math.round(255 * notice * (ray.mouse ? clamp(1 - 5 * depth) : 1));
    cat.spriteFrame = catFrames[clock % 3.81 > 3.65 ? 1 : 0];
    for (const { node: flower, sway } of flowers) {
      const phase = ((clock + sway.delay) % sway.period) / (sway.period * 0.58);
      flower.angle = phase >= 1 ? 0 : -sway.amplitude * 180 / Math.PI *
        Math.pow(Math.sin(phase * Math.PI), 1.5) * Math.sin(3 * Math.PI * phase);
    }
  }
  animate(0);
  return animate;
}
