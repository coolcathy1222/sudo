import { Node, sys, UITransform, view } from 'cc';
import { node, picture } from './widgets';

interface Size { width: number; height: number }
export interface Sway { anchor: [number, number]; period: number; delay: number; amplitude: number }

// Both illustrated pages use uniform UI scale, with full-bleed scenery outside the safe area.
export function portraitStage<T extends Size>(parent: Node, name: string, art: { phone: T; pad: T },
  field: (board: T) => string) {
  const { width, height } = view.getVisibleSize();
  const safe = sys.getSafeAreaRect(false);
  const board = width / height < 0.65 ? art.phone : art.pad;
  const stageWidth = Math.min(width, height * 0.8);
  const stageLeft = (width - stageWidth) / 2;
  const usableLeft = Math.max(stageLeft, safe.x);
  const usableRight = Math.min(stageLeft + stageWidth, safe.x + safe.width);
  const scale = Math.min((usableRight - usableLeft) / board.width, safe.height / board.height);
  const page = node(parent, name, 0, 0, board.width, board.height);
  page.setScale(scale, scale, 1);
  const w = stageWidth / scale, h = height / scale;
  const edgeCount = Math.ceil((width - stageWidth) / (2 * stageWidth));
  for (let i = -edgeCount; i <= edgeCount; i++) {
    const bg = picture(page, field(board), i * w, 0, w, h);
    bg.getComponent(UITransform)!.setContentSize(w, h);
    if (i % 2) bg.setScale(-1, 1, 1);
  }
  return {
    board, page, w, h, uiLeft: (usableLeft - width / 2) / scale, uiWidth: (usableRight - usableLeft) / scale,
    uiTop: (safe.y + safe.height - height / 2) / scale, uiHeight: safe.height / scale,
  };
}

export function flowerMotion(flower: Node, sway: Sway) {
  const [ax, ay] = sway.anchor;
  const transform = flower.getComponent(UITransform)!;
  transform.setAnchorPoint(ax, 1 - ay);
  flower.setPosition(flower.position.x + (ax - 0.5) * transform.width, flower.position.y + (0.5 - ay) * transform.height);
  return (clock: number) => {
    const phase = ((clock + sway.delay) % sway.period) / (sway.period * 0.58);
    flower.angle = phase >= 1 ? 0 : -sway.amplitude * 180 / Math.PI *
      Math.pow(Math.sin(phase * Math.PI), 1.5) * Math.sin(3 * Math.PI * phase);
  };
}

export function equippedCat(cat: number) {
  const key = 'cat-' + cat;
  return cat === 4 ? ['home/cat-printed', 'home/cat-blink-printed'] : [key, key + '-blink'];
}
