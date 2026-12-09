import { Node, UITransform, view } from 'cc';
import { label, node, picture } from './widgets';

// Bounds are in pixels on the 941 × 1672 artboard, measured from its upper-left corner.
const bounds = {
  'gear': [17, 15, 107, 103],
  'wallet': [125, 24, 228, 79],
  'title-zh': [207, 116, 525, 339],
  'hero': [221, 449, 404, 368],
  'peek': [609, 669, 179, 153],
  'continue': [143, 840, 644, 204],
  'levels': [45, 1069, 197, 187],
  'album': [271, 1069, 187, 187],
  'skins': [487, 1069, 183, 187],
  'ranks': [697, 1069, 198, 187],
  'checkin': [28, 1265, 286, 254],
  'gift': [326, 1301, 275, 219],
  'contest': [616, 1297, 295, 223],
  'lives-other': [98, 157, 298, 103],
  'lives': [98, 157, 298, 103],
  'level-counter': [400, 177, 197, 83],
  'mouse-counter': [601, 169, 241, 92],
  'rules': [23, 275, 897, 146],
  'board-rim': [83, 475, 776, 702],
  'board-cat': [22, 1184, 240, 235],
  'undo': [277, 1241, 162, 164],
  'find': [473, 1240, 163, 165],
  'hint': [680, 1240, 164, 165],
  'timer': [261, 1429, 388, 98],
} as const;
export type Piece = keyof typeof bounds;

export function artPage(parent: Node, background: string) {
  const { width, height } = view.getVisibleSize();
  const page = node(parent, 'Illustration', 0, 0, 941, 1672);
  const fit = Math.min(width / 941, height / 1672);
  // Allow a small aspect adjustment for phones. Wider windows retain a portrait play area.
  const sx = Math.min(width / 941, fit * 1.08);
  const sy = Math.min(height / 1672, fit * 1.08);
  page.setScale(sx, sy, 1);
  const field = 'ui/' + background;
  picture(page, field, 0, 0, 941, 1672);
  // Reflect the outermost landscape in spare margins. The artwork meets at its own edge.
  for (let i = 1; (i - 0.5) * 941 < width / (2 * sx) - 0.5; i++) {
    for (const direction of [-1, 1])
      picture(page, field, direction * i * 941, 0, 941, 1672).setScale(i % 2 ? -1 : 1, 1, 1);
  }
  for (let i = 1; (i - 0.5) * 1672 < height / (2 * sy) - 0.5; i++) {
    for (const direction of [-1, 1])
      picture(page, field, 0, direction * i * 1672, 941, 1672).setScale(1, i % 2 ? -1 : 1, 1);
  }
  return page;
}
export function piece(page: Node, key: Piece) {
  const [left, top, width, height] = bounds[key];
  return picture(page, 'ui/' + key, left + width/2 - 470.5, 836 - top - height/2, width, height);
}
export function lettering(parent: Node, value: string, x: number, y: number, size: number,
  width: number, color = '#693B19', wrap = false) {
  const text = label(parent, value, x, y, size, width, color, wrap, true);
  text.isBold = true;
  text.outlineWidth = Math.max(1, size * 0.048);
  return text;
}
export function tileSprite(frame: Node, x: number, y: number, w: number, h: number, region: number, patterned: boolean) {
  const colors = ['rose','honey','leaf','blue','lilac','apricot','mint'];
  const motifs = ['check','honey-dot','stripe','flower','lilac-lattice','apricot-wave','mint-seed'];
  const name = patterned ? motifs[region] : colors[region];
  const tile = picture(frame, 'ui/tile-' + name, x, y, w, h);
  tile.getComponent(UITransform)!.setContentSize(w, h);
  return tile;
}
