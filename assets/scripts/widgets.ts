import { Color, EventTouch, Graphics, ImageAsset, Label, Layers, Node, resources, Sprite, SpriteFrame, UITransform, Vec2 } from 'cc';

const frames = new Map<string, SpriteFrame>();

export async function loadArt(): Promise<void> {
  const keys = ['garden-bg', 'paw'];
  const uiArt = [
    'badge', 'lives-other', 'portrait-0', 'portrait-1', 'portrait-2', 'portrait-3', 'portrait-5',
    'board-cat', 'board-cat-blink', 'board-field', 'board-rim', 'find', 'gear', 'heart',
    'hint', 'level-counter', 'lives', 'mouse-counter', 'mouse-peek', 'rules',
    'tile-apricot', 'tile-apricot-wave', 'tile-blue', 'tile-check', 'tile-flower', 'tile-honey', 'tile-honey-dot', 'tile-leaf',
    'tile-lilac', 'tile-lilac-lattice', 'tile-mint', 'tile-mint-seed', 'tile-rose', 'tile-stripe', 'timer',
    'undo',
  ];
  keys.push(...uiArt.map(name => 'ui/' + name));
  for (let i = 0; i < 6; i++) keys.push('cat-' + i, 'cat-' + i + '-blink');
  for (let i = 0; i < 5; i++) keys.push('mouse-' + i);
  await loadPictures(keys);
}
export async function loadPictures(keys: string[]) {
  await Promise.all(keys.map(key => new Promise<void>((resolve, reject) => {
    resources.load('art/' + key, ImageAsset, (error, image) => {
      if (error) { reject(error); return; }
      frames.set(key, SpriteFrame.createWithImage(image));
      resolve();
    });
  })));
}
export function node(parent: Node, name: string, x: number, y: number, w: number, h: number) {
  const child = new Node(name);
  child.layer = Layers.Enum.UI_2D;
  child.addComponent(UITransform).setContentSize(w, h);
  child.setPosition(x, y);
  parent.addChild(child);
  return child;
}
export function clear(parent: Node) {
  for (const child of parent.children.slice()) {
    child.removeFromParent();
    child.destroy();
  }
}
export function panel(parent: Node, x: number, y: number, w: number, h: number, fill = '#FFF8EE', radius = 18, shadow = true) {
  const n = node(parent, 'Panel', x, y, w, h);
  const g = n.addComponent(Graphics);
  if (shadow) {
    g.fillColor = new Color('#E6CBA6');
    g.roundRect(-w/2, -h/2-3, w, h, radius);
    g.fill();
  }
  g.fillColor = new Color(fill);
  g.strokeColor = new Color('#C4956A');
  g.lineWidth = 2;
  g.roundRect(-w/2, -h/2, w, h, radius);
  g.fill();
  g.stroke();
  return n;
}
export function label(parent: Node, value: string, x: number, y: number, size = 20, width = 440, color = '#6B4226', wrap = false, outline = false) {
  const n = node(parent, 'Text', x, y, width, wrap ? size * 2.7 : size * 1.6);
  const text = n.addComponent(Label);
  text.useSystemFont = true;
  text.horizontalAlign = Label.HorizontalAlign.CENTER;
  text.verticalAlign = Label.VerticalAlign.CENTER;
  text.fontSize = size;
  text.lineHeight = Math.ceil(size * 1.25);
  text.overflow = Label.Overflow.SHRINK;
  text.enableWrapText = wrap;
  text.color = new Color(color);
  if (outline) {
    text.enableOutline = true;
    text.outlineColor = new Color('#FFF8EE');
    text.outlineWidth = Math.max(2, Math.round(size / 9));
  }
  text.string = value;
  return text;
}
export function onTap(n: Node, action: () => void) {
  n.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
    if (Vec2.distance(event.getUIStartLocation(), event.getUILocation()) <= 18) action();
  });
}
export function button(parent: Node, value: string, x: number, y: number, w: number, h: number,
                       action: () => void, fill = '#FFF4DC', size = 19) {
  const n = panel(parent, x, y, w, h, fill, Math.min(18, h / 3));
  n.name = value;
  label(n, value, 0, 0, size, w-12);
  onTap(n, action);
  return n;
}
export function artFrame(key: string) {
  const frame = frames.get(key);
  if (!frame) throw new Error('缺少图片 ' + key);
  return frame;
}
export function picture(parent: Node, key: string, x: number, y: number, w: number, h: number, cover = false) {
  const frame = artFrame(key);
  const scale = (cover ? Math.max : Math.min)(w / frame.originalSize.width, h / frame.originalSize.height);
  const n = node(parent, key, x, y, frame.originalSize.width * scale, frame.originalSize.height * scale);
  const sprite = n.addComponent(Sprite);
  sprite.sizeMode = Sprite.SizeMode.CUSTOM;
  sprite.spriteFrame = frame;
  return n;
}
export function swapPicture(n: Node, key: string) {
  const frame = frames.get(key);
  if (frame) n.getComponent(Sprite)!.spriteFrame = frame;
}
export type Icon = 'gear' | 'coin' | 'blocks' | 'book' | 'palette' | 'trophy' | 'gift' | 'undo' | 'find' | 'bulb' | 'grid';
export function icon(parent: Node, kind: Icon, x = 0, y = 0, size = 36) {
  const n = node(parent, kind, x, y, size, size);
  const g = n.addComponent(Graphics);
  const ink = new Color('#8A5A32');
  g.strokeColor = ink;
  g.fillColor = ink;
  g.lineWidth = Math.max(2, size * 0.08);
  const s = size / 36;
  if (kind === 'gear') {
    g.circle(0, 0, 8 * s);
    g.fill();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      g.moveTo(Math.cos(a) * 8 * s, Math.sin(a) * 8 * s);
      g.lineTo(Math.cos(a) * 15 * s, Math.sin(a) * 15 * s);
    }
    g.stroke();
    g.fillColor = new Color('#F6E2C4');
    g.circle(0, 0, 3.5 * s);
    g.fill();
  } else if (kind === 'coin') {
    g.fillColor = new Color('#F6C445');
    g.circle(0, 0, 14 * s);
    g.fill();
    g.strokeColor = new Color('#E0A020');
    g.circle(0, 0, 8 * s);
    g.stroke();
  } else if (kind === 'blocks') {
    const colors = ['#F4B7C4', '#F6D56A', '#B7D98A', '#8EC8E6'];
    colors.forEach((hex, i) => {
      g.fillColor = new Color(hex);
      g.roundRect((i % 2) * 14 * s - 14 * s, (1 - Math.floor(i / 2)) * 14 * s - 14 * s, 12 * s, 12 * s, 3 * s);
      g.fill();
    });
  } else if (kind === 'book') {
    g.fillColor = new Color('#F7E2B0');
    g.roundRect(-13 * s, -12 * s, 26 * s, 24 * s, 3 * s);
    g.fill();
    g.moveTo(0, -10 * s);
    g.lineTo(0, 10 * s);
    g.stroke();
  } else if (kind === 'palette') {
    g.fillColor = new Color('#F4D7B0');
    g.circle(0, 0, 13 * s);
    g.fill();
    ['#E15B6A', '#F6D56A', '#7EBE6A', '#6AAFCF'].forEach((hex, i) => {
      g.fillColor = new Color(hex);
      g.circle(Math.cos(i) * 6 * s, Math.sin(i) * 6 * s + 2 * s, 3 * s);
      g.fill();
    });
  } else if (kind === 'trophy') {
    g.fillColor = new Color('#F6C445');
    g.roundRect(-8 * s, -2 * s, 16 * s, 14 * s, 3 * s);
    g.fill();
    g.roundRect(-3 * s, -12 * s, 6 * s, 10 * s, 1);
    g.fill();
    g.roundRect(-8 * s, -14 * s, 16 * s, 4 * s, 1);
    g.fill();
  } else if (kind === 'gift') {
    g.fillColor = new Color('#F08AA4');
    g.roundRect(-12 * s, -12 * s, 24 * s, 16 * s, 3 * s);
    g.fill();
    g.fillColor = new Color('#F6D56A');
    g.rect(-2 * s, -12 * s, 4 * s, 16 * s);
    g.fill();
    g.roundRect(-12 * s, 4 * s, 24 * s, 7 * s, 2 * s);
    g.fill();
  } else if (kind === 'undo') {
    g.arc(0, 0, 10 * s, 0.5, Math.PI * 1.7, true);
    g.stroke();
    g.moveTo(-8 * s, 6 * s);
    g.lineTo(-2 * s, 12 * s);
    g.lineTo(-1 * s, 4 * s);
    g.stroke();
  } else if (kind === 'find') {
    g.circle(-2 * s, 2 * s, 8 * s);
    g.stroke();
    g.moveTo(4 * s, -4 * s);
    g.lineTo(12 * s, -12 * s);
    g.stroke();
  } else if (kind === 'bulb') {
    g.circle(0, 4 * s, 8 * s);
    g.stroke();
    g.moveTo(-4 * s, -8 * s);
    g.lineTo(4 * s, -8 * s);
    g.stroke();
  } else {
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
      g.rect((col - 1.5) * 8 * s, (1.5 - row) * 8 * s, 7 * s, 7 * s);
    }
    g.stroke();
  }
  return n;
}
