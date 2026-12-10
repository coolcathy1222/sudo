const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'garden-tests-'));
test.after(() => fs.rmSync(out, { recursive: true, force: true }));
const program = ts.createProgram(['assets/scripts/core/garden.ts'], {
  strict: true, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, outDir: out
});
const diagnostics = ts.getPreEmitDiagnostics(program);
assert.deepEqual(diagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n')), []);
program.emit();
const { levels } = require(path.join(out, 'levels.js'));
const { fresh, start, reveal, mark, strokeMark, undo, buy, useTool, buyCat, equip, prices, checkIn, claimOnline, onlineWait, contestIndex } = require(path.join(out, 'garden.js'));

test('all 34 boards have exactly the authored solution and progress from 4×4 to 7×7', () => {
  assert.equal(levels.length, 34);
  let size = 4;
  for (const board of levels) {
    const n = board.size;
    assert.ok(n >= size && n <= size + 1);
    size = n;
    assert.equal(board.regions.length, n*n);
    assert.equal(new Set(board.regions).size, n);
    const solutions = [];
    function solve(cells, columns, colors) {
      const row = cells.length;
      if (row === n) { solutions.push(cells); return; }
      for (let col=0; col<n; col++) {
        const cell = row*n+col, color = board.regions[cell];
        if (columns.has(col) || colors.has(color)) continue;
        if (row && Math.abs(cells[row-1]%n-col)<=1) continue;
        solve([...cells,cell], new Set([...columns,col]), new Set([...colors,color]));
      }
    }
    solve([], new Set(), new Set());
    assert.deepEqual(solutions, [board.mice]);
  }
  assert.equal(size, 7);
});

test('campaign, first-win rewards, replay and mouse collection', () => {
  const p = fresh();
  for (let i=0; i<levels.length; i++) {
    start(p,i);
    for (const cell of levels[i].mice) reveal(p,cell);
    assert.equal(p.session, null);
    assert.equal(p.level, i+1);
  }
  assert.equal(p.ownedMice.length,5);
  const coins = p.coins;
  assert.equal(coins,50+34*45);
  start(p,0);
  for (const cell of levels[0].mice) reveal(p,cell);
  assert.equal(p.coins,coins);
  assert.equal(p.records.length,35);
});

test('marks, undo, duplicate reveals, failure and restored rounds', () => {
  let p = fresh();
  start(p,1);
  assert.equal(p.session,null);
  start(p,0);
  mark(p.session,0);
  mark(p.session,1);
  undo(p.session);
  assert.deepEqual(p.session.marks,[0]);
  assert.equal(reveal(p,0),'miss');
  assert.equal(reveal(p,0),'ignored');
  p = JSON.parse(JSON.stringify(p));
  start(p,0);
  assert.equal(p.session.life,2);
  undo(p.session);
  assert.deepEqual(p.session.marks,[]);
  assert.equal(reveal(p,1),'miss');
  assert.equal(reveal(p,3),'lost');
  assert.equal(p.session,null);
  assert.equal(p.level,0);
});

test('a stroke paints later cells with the first cell state and undoes as one step', () => {
  const p = fresh();
  start(p, 0);
  assert.equal(strokeMark(p.session, 0, true, true), true);
  assert.equal(strokeMark(p.session, 1, true, false), true);
  assert.equal(strokeMark(p.session, 1, true, false), false);
  assert.equal(strokeMark(p.session, 3, false, false), false);
  assert.deepEqual(p.session.marks, [0, 1]);
  undo(p.session);
  assert.deepEqual(p.session.marks, []);
  strokeMark(p.session, 5, true, true);
  assert.equal(strokeMark(p.session, 5, false, true), true);
  assert.deepEqual(p.session.marks, []);
  undo(p.session);
  assert.deepEqual(p.session.marks, [5]);
});

test('tool shop, hints and finds, cat ownership and daily streak', () => {
  const p = fresh();
  start(p,0);
  assert.ok(buy(p,'find'));
  assert.ok(!buy(p,'find'));
  assert.equal(p.tools.find,3);
  assert.equal(useTool(p,'find').outcome,'found');
  const hint = useTool(p,'hint').cell;
  assert.ok(p.session.marks.includes(hint));
  assert.ok(!levels[0].mice.includes(hint));
  assert.equal(p.tools.hint,2);
  assert.ok(!buyCat(p,0));
  p.coins = prices[0];
  assert.ok(buyCat(p,0));
  assert.equal(p.cat, 4);
  assert.ok(equip(p,0));
  assert.equal(p.cat, 0);
  assert.equal(p.coins, 0);
  assert.ok(equip(p,0));
  const day = new Date(2026,11,1);
  assert.ok(checkIn(p,day));
  assert.ok(!checkIn(p,day));
  checkIn(p,new Date(2026,11,2));
  assert.equal(p.streak,2);
  checkIn(p,new Date(2026,11,4));
  assert.equal(p.streak,1);
  assert.equal(p.coins,60);
});

test('daily contest keeps the campaign round and pays once', () => {
  const p = fresh();
  start(p, 0);
  mark(p.session, 0);
  const index = contestIndex(new Date(2026, 11, 2));
  start(p, index, true, 'contest');
  assert.equal(p.held.i, 0);
  assert.deepEqual(p.held.marks, [0]);
  assert.equal(p.session.mode, 'contest');
  p.session.elapsed = 12;
  for (const cell of levels[index].mice) reveal(p, cell);
  assert.equal(p.level, 0);
  assert.equal(p.coins, 75);
  assert.equal(p.contestBest, 12);
  assert.equal(p.session, null);
  start(p, index, true, 'contest');
  p.session.elapsed = 4;
  for (const cell of levels[index].mice) reveal(p, cell);
  assert.equal(p.coins, 75);
  assert.equal(p.contestBest, 4);
  start(p, 0);
  assert.equal(p.session.i, 0);
  assert.deepEqual(p.session.marks, [0]);
  assert.equal(p.held, null);
});

test('online reward has a cooldown', () => {
  const p = fresh();
  const now = 1_000_000;
  assert.equal(claimOnline(p, now), true);
  assert.equal(p.coins, 60);
  assert.equal(claimOnline(p, now + onlineWait - 1), false);
  assert.equal(claimOnline(p, now + onlineWait), true);
  assert.equal(p.coins, 70);
});

test('the launch scene binds its UI camera and the Garden component from this project', () => {
  const scene = JSON.parse(fs.readFileSync('assets/scenes/Garden.scene','utf8'));
  const canvas = scene.find(x => x.__type__ === 'cc.Canvas');
  assert.equal(scene[canvas._cameraComponent.__id__].__type__, 'cc.Camera');
  const uuid = JSON.parse(fs.readFileSync('assets/scripts/Garden.ts.meta','utf8')).uuid.replaceAll('-','');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let id = uuid.slice(0,5);
  for (let i=5; i<uuid.length; i+=3) {
    const n = Number.parseInt(uuid.slice(i,i+3),16);
    id += alphabet[n>>6] + alphabet[n&63];
  }
  const canvasNode = scene[canvas.node.__id__];
  assert.ok(canvasNode._components.some(ref => scene[ref.__id__].__type__ === id));
  for (const name of ['garden-bg','paw',...Array.from({length:6},(_,i)=>['cat-'+i,'cat-'+i+'-blink']).flat(),
    ...Array.from({length:5},(_,i)=>'mouse-'+i)]) {
    assert.ok(fs.statSync('assets/resources/art/'+name+'.png').size > 0);
  }
});

test('both home layouts ship their artwork, localized labels and six hit areas', () => {
  const dir = 'assets/resources/art/home';
  const art = JSON.parse(fs.readFileSync(path.join(dir, 'layout.json'), 'utf8'));
  const files = new Set(fs.readdirSync(dir).filter(name => /\.(jpg|png)$/.test(name))
    .map(name => path.parse(name).name));
  const expected = ['album', 'daily', 'play', 'records', 'settings', 'shop'];
  for (const board of [art.phone, art.pad]) {
    assert.deepEqual(board.hits.map(hit => hit.action).sort(), expected);
    for (const layer of board.layers) {
      if (layer.image && layer.image !== 'mouse') assert.ok(files.has(layer.image), layer.image);
    }
    for (const language of ['zh', 'en']) {
      const labels = board.layers.filter(layer => layer.label && (!layer.language || layer.language === language));
      assert.deepEqual(labels.map(layer => layer.label).sort(), ['album', 'check-in', 'coins', 'continue', 'level', 'ranking']);
      assert.ok(board.layers.some(layer => layer.language === language && layer.image === 'logo-up-' + language));
    }
  }
  assert.ok(files.has('cat-blink-printed'));
  assert.ok(files.has(art.mouseAtlas.image));
});
