const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const art = require('../assets/resources/art/album/layout.json');

// Exercise the actual album bindings with lightweight stand-ins for Cocos UI nodes.
function script(name, imports = {}) {
  const source = fs.readFileSync('assets/scripts/' + name + '.ts', 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  });
  const exports = {};
  new Function('require', 'exports', outputText)(id => imports[id], exports);
  return exports;
}
const garden = script('core/garden', { './levels': script('core/levels') });
const locale = script('core/i18n');
function node(page, name, x, y) {
  const child = { name, x, y, addComponent: () => ({}), setScale() {},
    getComponent: () => ({ setContentSize() {} }) };
  page.push(child);
  return child;
}
const widgets = {
  node, picture: node, onTap: (target, fn) => { target.tap = fn; },
  label: (page, _, x, y) => {
    const child = node(page, 'Text', x, y);
    return child.text = { node: child };
  },
  swapPicture: (child, key) => { child.frame = key; },
  loadPictures(keys) {
    for (const key of keys) {
      const file = 'assets/resources/art/' + key + '.png';
      assert.ok(fs.existsSync(file), file);
      assert.equal(JSON.parse(fs.readFileSync(file + '.meta')).userData.type, 'raw');
    }
  }
};
for (const device of ['phone', 'pad']) {
  for (const language of ['zh-CN', 'en-US']) {
    test('album selection, blink and redemption ' + device + ' ' + language, async () => {
      const board = art[device];
      const cc = {
        Color: class {}, Label: { HorizontalAlign: { LEFT: 0 } },
        resources: { load: (key, type, ready) => ready(null, { json: art }) },
        view: { getVisibleSize: () => board }
      };
      const portraitStage = page => ({ board, page, uiLeft: 0, uiTop: 0,
        uiWidth: board.width, uiHeight: board.height, h: board.height });
      const album = script('album', { cc, './widgets': widgets, './artwork': { portraitStage },
        './core/garden': garden, './core/i18n': locale });
      await album.loadAlbumArt();
      locale.setLocale(language);
      const p = garden.fresh(), selection = { index: p.cat, confirming: false }, page = [];
      let saves = 0, insufficient = 0;
      const animate = album.createAlbum(page, p, selection, {
        save: () => saves++, insufficient: () => insufficient++
      });
      const active = name => page.filter(child => child.active && child.name === name);
      const texts = () => active('Text').map(child => child.text.string);
      const tap = (name, n = 0) => active(name)[n].tap();
      assert.ok(texts().includes(locale.t('album.gift')));
      for (let i = 5; i >= 0; --i) {
        tap('select', i);
        assert.equal(active('album/cat-' + i).length, 2);
        assert.ok(texts().includes(locale.t('album.bio.' + i)));
        const names = active('Text').filter(child => child.text.string === locale.t('cat.' + i));
        assert.equal(names.length, 2);
        assert.equal(names[1].x, board.hits.find(hit => hit.action === 'cta').x);
      }
      tap('cta');
      assert.equal(active('select').length, 0);
      assert.equal(active('album/cat-0').length, 3);
      animate(4.3);
      assert.ok(active('album/cat-0').every(child => child.frame === 'album/cat-0-blink'));
      animate(0.2);
      assert.ok(active('album/cat-0').every(child => child.frame === 'album/cat-0'));
      const initial = p.coins;
      tap('confirm');
      assert.equal(insufficient, 1);
      tap('close');
      assert.equal(p.coins, initial);
      assert.equal(saves, 0);
      p.coins = garden.prices[0] + 100;
      tap('cta');
      const confirm = active('confirm')[0].tap;
      confirm();
      confirm();
      assert.equal(p.coins, 100);
      assert.equal(saves, 1);
      assert.equal(p.cat, 4);
      assert.ok(texts().includes(locale.t('album.redeemed')));
      tap('cta');
      assert.equal(p.cat, 0);
      assert.equal(saves, 2);
      assert.ok(texts().includes(locale.t('skins.using')));
    });
  }
}
