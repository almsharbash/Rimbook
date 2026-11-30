const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('install-share.js', 'utf8');
const shareSource = fs.readFileSync('share-center.js', 'utf8');
function makeEnv({ clipboard, execCopy = true } = {}) {
  const elements = [];
  const document = {
    body: { appendChild(el) { elements.push(el); el.parentNode = this; }, },
    createElement(tag) { return { tag, value: '', style: {}, setAttribute() {}, focus() {}, select() {}, setSelectionRange() {}, remove() { this.removed = true; } }; },
    execCommand(cmd) { assert.equal(cmd, 'copy'); return execCopy; }
  };
  const window = { addEventListener() {} };
  const navigator = { clipboard };
  const context = { window, document, navigator, location: { protocol: 'https:', origin: 'https://example.test', pathname: '/' }, VIEWS: {}, toast() {}, console };
  vm.runInNewContext(source, context);
  return window.RimbookInstallShare;
}
(async () => {
  let copied = '';
  const direct = makeEnv({ clipboard: { async writeText(text) { copied = text; } } });
  assert.equal(await direct.copyText('direct copy'), true);
  assert.equal(copied, 'direct copy');
  const fallback = makeEnv({ clipboard: { async writeText() { throw new Error('denied'); } } });
  assert.equal(await fallback.copyText('offline webview copy'), true, 'execCommand fallback must work when clipboard API rejects');
  const fail = makeEnv({ clipboard: { async writeText() { throw new Error('denied'); } }, execCopy: false });
  assert.equal(await fail.copyText('cannot copy'), false, 'copy failure should be reported, not falsely confirmed');
  assert.match(shareSource, /const copied = await window\.RimbookInstallShare\.copyText\(text\); toast\(copied \? \"تم النسخ\"/ , 'share-center must not report success when clipboard helper returns false');
  assert.match(shareSource, /copied \? \"المشاركة المباشرة غير متاحة؛ نُسخ النص لتلصقه حيث تريد\"/, 'share fallback must confirm clipboard success before reporting that text was copied');
  console.log('Clipboard helper tests passed.');
})().catch(e => { console.error(e); process.exitCode = 1; });
