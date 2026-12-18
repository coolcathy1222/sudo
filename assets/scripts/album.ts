import { Color, JsonAsset, Label, Node, resources, UIOpacity, UITransform, view } from 'cc';
import { portraitStage } from './artwork';
import { buyCat, equip, prices, Progress } from './core/garden';
import { getLocale, t } from './core/i18n';
import { label, loadPictures, node, onTap, picture, swapPicture } from './widgets';

type State = 'used' | 'owned' | 'locked';
type Caption = 'coins' | 'name' | 'bio' | 'price' | 'status' | 'method' | 'source' | 'action' | 'remaining' | 'confirm';
interface Box {
  anchor?: 'left' | 'right'; x: number; y: number; width: number; height: number; modal?: boolean; card?: number;
}
interface Layer extends Box {
  image?: string; opacity?: number; flipX?: boolean; veil?: boolean; blink?: boolean;
  label?: Caption; lang?: 'zh' | 'en'; font?: number; color?: string;
  choice?: number; selected?: boolean; unselected?: boolean; state?: State;
}
interface Hit extends Box { action: 'back' | 'shop' | 'select' | 'cta' | 'close' | 'confirm' }
interface Layout { width: number; height: number; background: string; layers: Layer[]; hits: Hit[] }
interface Art { phone: Layout; pad: Layout }
interface Actions { back(): void; shop(): void; save(): void; insufficient(): void }
export interface AlbumSelection { index: number; confirming: boolean }

let art: Art;
export async function loadAlbumArt() {
  const layout = await new Promise<JsonAsset>((resolve, reject) => {
    resources.load('art/album/layout', JsonAsset, (error, data) => error ? reject(error) : resolve(data));
  });
  const data = layout.json as Art;
  const images = new Set<string>();
  for (const board of [data.phone, data.pad]) {
    images.add(board.background);
    for (const layer of board.layers) {
      if (!layer.image) continue;
      images.add(layer.image);
      if (layer.blink) images.add(layer.image + '-blink');
    }
  }
  await loadPictures([...images]);
  art = data;
}

function caption(key: Caption, p: Progress, i: number, state: State) {
  const n = prices[i];
  switch (key) {
    case 'coins': return String(p.coins);
    case 'name': return t('cat.' + i);
    case 'bio': return t('album.bio.' + i);
    case 'price': return String(n);
    case 'status': return state === 'locked' ? String(n) : t(state === 'used' ? 'skins.using' : 'album.owned');
    case 'method': return t('album.method');
    case 'source': return t(state === 'locked' ? 'album.cost' : n ? 'album.redeemed' : 'album.gift', { n });
    case 'action': return t(state === 'used' ? 'skins.using' : state === 'owned' ? 'album.use' : 'album.redeem');
    case 'remaining': return t(p.coins >= n ? 'album.remaining' : 'album.short', { n: Math.abs(p.coins - n) });
    case 'confirm': return t('album.confirm');
  }
}

export function createAlbum(parent: Node, p: Progress, selection: AlbumSelection, actions: Actions) {
  const { board, page, uiLeft, uiTop, uiWidth, uiHeight, h } = portraitStage(parent, 'Album', art, b => b.background);
  const lang = getLocale() === 'en-US' ? 'en' : 'zh';
  const state = (i: number): State => p.cat === i ? 'used' : p.unlocked.includes(i) ? 'owned' : 'locked';
  const bindings: (() => void)[] = [];
  const portraits: { sprite: Node; key: string; index: number; closed: boolean }[] = [];
  const refresh = () => bindings.forEach(update => update());
  const dx = uiLeft + (uiWidth - board.width) / 2;
  const dy = uiTop - (uiHeight - board.height) / 2;

  function position(box: Box) {
    if (!box.anchor) return { x: dx + box.x, y: dy - box.y };
    const offset = box.anchor === 'right' ? uiWidth - board.width : 0;
    return { x: uiLeft + offset + box.x, y: uiTop - box.y };
  }

  for (const layer of board.layers) {
    if (layer.lang && layer.lang !== lang) continue;
    const { x, y } = position(layer);
    let child: Node;
    let text: Label | undefined;
    if (layer.label) {
      const bio = layer.label === 'bio';
      text = label(page, '', x, y, layer.font, layer.width, layer.color, bio);
      text.isBold = true;
      if (bio || layer.label === 'source') text.horizontalAlign = Label.HorizontalAlign.LEFT;
      if (bio) text.node.getComponent(UITransform)!.setContentSize(layer.width, Math.max(layer.height, 94));
      child = text.node;
    } else {
      const key = layer.image!;
      // The dimmer extends beyond the design canvas on tall and landscape screens.
      const w = layer.veil ? h * view.getVisibleSize().width / view.getVisibleSize().height : layer.width;
      const height = layer.veil ? h : layer.height;
      child = picture(page, key, layer.veil ? 0 : x, layer.veil ? 0 : y, w, height);
      child.getComponent(UITransform)!.setContentSize(w, height);
      if (layer.opacity != null) child.addComponent(UIOpacity).opacity = Math.round(layer.opacity * 255);
      if (layer.flipX) child.setScale(-1, 1, 1);
      if (layer.blink) portraits.push({ sprite: child, key, index: layer.card ?? layer.choice!, closed: false });
    }
    bindings.push(() => {
      const i = layer.card ?? selection.index;
      child.active = (!layer.modal || selection.confirming) &&
        (layer.choice == null || layer.choice === selection.index) &&
        (!layer.selected || i === selection.index) && (!layer.unselected || i !== selection.index) &&
        (!layer.state || layer.state === state(i));
      if (child.active && text && layer.label) {
        text.string = caption(layer.label, p, i, state(i));
        if (layer.label === 'remaining') text.color = new Color(p.coins < prices[i] ? '#B13C2E' : layer.color!);
      }
    });
  }

  function tap(hit: Hit) {
    if (selection.confirming !== !!hit.modal) return;
    const i = selection.index;
    switch (hit.action) {
      case 'back': return actions.back();
      case 'shop': return actions.shop();
      case 'select': selection.index = hit.card!; break;
      case 'close': selection.confirming = false; break;
      case 'cta':
        if (state(i) === 'locked') selection.confirming = true;
        else if (state(i) === 'owned' && equip(p, i)) actions.save();
        break;
      case 'confirm':
        if (!buyCat(p, i)) return actions.insufficient();
        selection.confirming = false;
        actions.save();
        break;
    }
    refresh();
  }
  for (const hit of board.hits) {
    const { x, y } = position(hit);
    const target = node(page, hit.action, x, y, hit.width, hit.height);
    onTap(target, () => tap(hit));
    bindings.push(() => { target.active = selection.confirming === !!hit.modal; });
  }
  refresh();
  let clock = 0;
  return (dt: number) => {
    clock = (clock + dt) % 4.4;
    for (const cat of portraits) {
      if (!cat.sprite.active) continue;
      const closed = (clock + cat.index * 0.62) % 4.4 >= 4.23;
      if (closed !== cat.closed) {
        swapPicture(cat.sprite, cat.key + (closed ? '-blink' : ''));
        cat.closed = closed;
      }
    }
  };
}
