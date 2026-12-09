import { levels } from './levels';

export const cats = ['戴了个耳机', 'Lori', '戴了个眼镜', 'Poly', '拿了个放大镜', '当当当'];
export const mice = ['围巾鼠', '奶酪鼠', '叶子鼠', '花花鼠', '读书鼠'];
/** A perfect clear pays 30 + 5 × 3 hearts. One cat costs about fifteen of those. */
export const catPrice = 15 * 45;
export const prices = [catPrice, catPrice, catPrice, catPrice, 0, catPrice];
export type Tool = 'find' | 'hint';
export type Mode = 'campaign' | 'contest';
export interface Round {
  i: number;
  life: number;
  elapsed: number;
  marks: number[];
  found: number[];
  wrong: number[];
  history: number[][];
  mode: Mode;
}
export interface Progress {
  coins: number;
  level: number;
  cat: number;
  unlocked: number[];
  ownedMice: number[];
  tools: Record<Tool, number>;
  settings: { pattern: boolean; timer: boolean; sound: boolean; locale: string };
  records: { i: number; t: number; life: number }[];
  daily: string;
  streak: number;
  session: Round | null;
  held: Round | null;
  onlineAt: number;
  contestDay: string;
  contestBest: number;
}
export const onlineWait = 5 * 60 * 1000;
export const onlineReward = 10;
export const contestReward = 25;
export function fresh(): Progress {
  return {
    coins: 50, level: 0, cat: 4, unlocked: [4], ownedMice: [],
    tools: { find: 2, hint: 3 },
    settings: { pattern: false, timer: true, sound: true, locale: 'zh-CN' },
    records: [], daily: '', streak: 0, session: null, held: null,
    onlineAt: 0, contestDay: '', contestBest: -1
  };
}
export function start(p: Progress, index: number, restart = false, mode: Mode = 'campaign') {
  if (!levels[index] || (mode === 'campaign' && index > p.level)) return;
  const playing = p.session ? (p.session.mode ?? 'campaign') : null;
  if (!restart && p.session?.i === index && playing === mode) return;
  if (mode === 'contest') {
    if (playing === 'campaign' && p.session) p.held = p.session;
  } else if (!restart && p.held && p.held.i === index) {
    p.session = p.held;
    p.held = null;
    return;
  } else p.held = null;
  p.session = { i: index, life: 3, elapsed: 0, marks: [], found: [], wrong: [], history: [], mode };
}
function playable(r: Round, cell: number) {
  return Number.isInteger(cell) && cell >= 0 && cell < levels[r.i].regions.length
    && !r.found.includes(cell) && !r.wrong.includes(cell);
}
export function mark(r: Round, cell: number) {
  if (!playable(r, cell)) return;
  r.history.push(r.marks.slice());
  r.marks = r.marks.includes(cell) ? r.marks.filter(n => n !== cell) : [...r.marks, cell];
}
/** Paint one cell with a chosen mark state. A stroke records history only on its first change. */
export function strokeMark(r: Round, cell: number, on: boolean, remember: boolean) {
  if (!playable(r, cell) || r.marks.includes(cell) === on) return false;
  if (remember) r.history.push(r.marks.slice());
  r.marks = on ? [...r.marks, cell] : r.marks.filter(n => n !== cell);
  return true;
}
export function undo(r: Round) {
  const previous = r.history.pop();
  if (previous) r.marks = previous.filter(n => playable(r, n));
}
export type Outcome = 'ignored' | 'found' | 'miss' | 'won' | 'lost';
export function reveal(p: Progress, cell: number): Outcome {
  const r = p.session;
  if (!r || !playable(r, cell)) return 'ignored';
  r.marks = r.marks.filter(n => n !== cell);
  const solution = levels[r.i].mice;
  const place = solution.indexOf(cell);
  if (place < 0) {
    r.wrong.push(cell);
    if (--r.life > 0) return 'miss';
    p.session = null;
    return 'lost';
  }
  r.found.push(cell);
  const species = place % mice.length;
  if (!p.ownedMice.includes(species)) p.ownedMice.push(species);
  if (r.found.length < solution.length) return 'found';
  if ((r.mode ?? 'campaign') === 'contest') {
    const day = localDay(new Date());
    if (p.contestDay !== day) {
      p.coins += contestReward;
      p.contestDay = day;
      p.contestBest = r.elapsed;
    } else if (p.contestBest < 0 || r.elapsed < p.contestBest) p.contestBest = r.elapsed;
    p.session = null;
    return 'won';
  }
  if (p.level === r.i) {
    p.level++;
    p.coins += 30 + 5 * r.life;
  }
  p.records.push({ i: r.i, t: r.elapsed, life: r.life });
  p.session = null;
  return 'won';
}
export function useTool(p: Progress, tool: Tool): { cell: number; outcome: Outcome } | null {
  const r = p.session;
  if (!r || p.tools[tool] <= 0) return null;
  const board = levels[r.i];
  const cell = tool === 'find'
    ? board.mice.find(n => !r.found.includes(n))
    : board.regions.findIndex((_, n) => playable(r, n) && !r.marks.includes(n) && !board.mice.includes(n));
  if (cell == null || cell < 0) return null;
  p.tools[tool]--;
  if (tool === 'find') return { cell, outcome: reveal(p, cell) };
  mark(r, cell);
  return { cell, outcome: 'ignored' };
}
export function buy(p: Progress, tool: Tool) {
  const price = tool === 'find' ? 30 : 15;
  if (p.coins < price) return false;
  p.coins -= price;
  p.tools[tool]++;
  return true;
}
export function buyCat(p: Progress, cat: number) {
  if (!cats[cat] || p.unlocked.includes(cat) || prices[cat] <= 0) return false;
  if (p.coins < prices[cat]) return false;
  p.coins -= prices[cat];
  p.unlocked.push(cat);
  return true;
}
export function equip(p: Progress, cat: number) {
  if (!cats[cat] || !p.unlocked.includes(cat)) return false;
  p.cat = cat;
  return true;
}
function localDay(d: Date) { return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-'); }
export function contestIndex(now = new Date()) {
  const start = new Date(now.getFullYear(), 0, 0).getTime();
  const day = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - start) / 86400000);
  return ((day % levels.length) + levels.length) % levels.length;
}
export function onlineReady(p: Progress, now = Date.now()) { return now - p.onlineAt >= onlineWait; }
export function claimOnline(p: Progress, now = Date.now()) {
  if (!onlineReady(p, now)) return false;
  p.onlineAt = now;
  p.coins += onlineReward;
  return true;
}
export function checkedIn(p: Progress, now = new Date()) { return p.daily === localDay(now); }
export function checkIn(p: Progress, now = new Date()) {
  if (checkedIn(p, now)) return false;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  p.streak = p.daily === localDay(yesterday) ? p.streak + 1 : 1;
  p.daily = localDay(now);
  p.coins += 20;
  return true;
}
