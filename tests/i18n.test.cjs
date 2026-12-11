const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-tests-'));
test.after(() => fs.rmSync(out, { recursive: true, force: true }));
const program = ts.createProgram(['assets/scripts/core/i18n.ts'], {
  strict: true, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, outDir: out
});
assert.deepEqual(ts.getPreEmitDiagnostics(program).map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n')), []);
program.emit();
const { t, setLocale, getLocale, translationGaps } = require(path.join(out, 'i18n.js'));

test('both locales cover the same keys and unknown keys stay visible', () => {
  assert.deepEqual(translationGaps(), []);
  assert.equal(t('home.level', { n: 169 }), '第169关');
  assert.equal(t('missing.key'), 'missing.key');
  assert.equal(setLocale('en-US'), 'en-US');
  assert.equal(getLocale(), 'en-US');
  assert.equal(t('home.level', { n: 169 }), 'Level 169');
  assert.equal(t('board.rule.color'), 'One mouse\nper colour');
  assert.equal(setLocale('nope'), 'zh-CN');
});
