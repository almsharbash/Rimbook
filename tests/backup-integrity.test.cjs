const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const backup = fs.readFileSync(path.join(root, 'backup.js'), 'utf8');
const backupAll = fs.readFileSync(path.join(root, 'backup-all.js'), 'utf8');
const numberFiles = ['activation.js', 'invoices.js', 'business.js', 'voice-ledger.js'];

assert.ok(backup.includes('const VERSION = 4'), 'full backup schema should identify the data-integrity version');
assert.ok(backup.includes('navigator.share') && backup.includes('navigator.canShare({ files: [file] })') && backup.includes('احفظ هذه النسخة في مكان آمن'), 'full backup should offer the Android system share sheet for user-selected cloud storage with a plaintext warning');
assert.ok(backup.includes('Rimbook — نسخة ZIP كاملة') && backup.includes('application/zip') && backup.includes('اختر مكان حفظها في نافذة المشاركة'), 'ZIP backup should offer Android sharing with local download fallback');
assert.ok(backup.includes('احفظ النسخة المشفرة في مكان آمن') && backup.includes('Rimbook encrypted backup'), 'encrypted backup should offer user-selected share destinations');
assert.ok(backup.includes('Rimbook — جداول Excel') && backup.includes('اختر Drive أو تطبيق تخزين من نافذة المشاركة'), 'readable Excel export should offer user-controlled share/save destinations');
assert.ok(backup.includes('snapshotTables(appData)') && backup.includes('tableChecksum: checksumTables(tables)'), 'full backup must contain actual array-backed tables and a checksum');
assert.ok(backup.includes('appDataChecksum: checksumTables(appData)') && backup.includes('checksumText(item.base64) !== item.checksum'), 'v4 backup must verify whole app data and each attachment');
assert.ok(backup.includes('tablesMatchAppData(payload.tables, payload.appData)') && backup.includes('checksumTables(payload.tables) !== payload.tableChecksum'), 'restore must validate table consistency and checksum before writes');
assert.ok(backup.includes('modules: payload.modules') && backup.includes('tables: payload.tables') && backup.includes('tableChecksum: payload.tableChecksum'), 'ZIP manifests must retain all real tables and modules');
assert.ok(backup.includes('moduleSnapshots[name] = api.snapshot()') && backup.includes('api.restore(moduleSnapshots[name])'), 'module restore must snapshot and rollback modules if restore fails');
assert.ok(backup.includes('512 * 1024 * 1024') && backup.includes('256 * 1024 * 1024') && backup.includes('maxAttachmentBytes'), 'backup export must apply safe total and per-attachment size limits before reading blobs');
assert.ok(backup.includes('const base64 = bytesToBase64(bytes)') && backup.includes('checksumText(base64)'), 'attachment base64 should be encoded once and reused for integrity checks');
assert.ok(backup.includes('localNameLength !== nameLength') && backup.includes('localNameEnd') && backup.includes('localFlags !== flags'), 'ZIP restore must validate local and central filename/header agreement and bound data before the central directory');
assert.ok(backup.includes('localRanges.push') && backup.includes('localRanges.sort') && backup.includes('ملفات ZIP تتداخل في مواقع البيانات الداخلية'), 'ZIP restore must reject overlapping local-file records to prevent ambiguous archive layouts');
assert.ok(!backupAll.includes('نسخة احتياطية شاملة</b>') && !backupAll.includes('backup-all-file'), 'backup should not add a duplicate card or orphan file picker to More');
assert.ok(backupAll.includes('if (typeof window.backupLocal === "function") { window.backupLocal(); return; }'), 'unified export button must use full backup collector');
assert.ok(backupAll.includes('[...done, k].reverse()'), 'rollback must include the module whose import failed, because it may have partially mutated data');

// Exercise rollback when a module mutates its store and then reports an import failure.
let moduleState = 'original';
let rollbackCalled = false;
const sandbox = {
  window: {
    RimbookLedgerCore: { checksum: value => JSON.stringify(value) },
    RimbookData: {
      failing: {
        label: 'Failing test module', export: () => ({}), verify: () => ({ ok: true }),
        snapshot: () => moduleState,
        import: () => { moduleState = 'partially-imported'; return { ok: false, error: 'simulated failure' }; },
        restore: snapshot => { rollbackCalled = true; moduleState = snapshot; return { ok: true }; }
      }
    }
  },
  VIEWS: { more: () => '' }, TABS: {}, localStorage: { setItem() {}, getItem() { return null; }, removeItem() {} },
  toast() {}, render() {}, iso() { return 'test'; }, confirm() { return true; }, document: { getElementById() { return null; } },
};
vm.runInNewContext(backupAll, sandbox);
const testBundle = { format: 'rimbook-all', version: 1, modules: { failing: {} }, checksum: JSON.stringify({ failing: {} }) };
const applyResult = sandbox.window.RimbookBackupAll.apply(testBundle);
assert.equal(applyResult.ok, false, 'failed module import should return failure');
assert.equal(rollbackCalled, true, 'rollback should run for the failing module itself');
assert.equal(moduleState, 'original', 'failing module partial mutation must be reverted');

// Verify the restore failure is reported honestly when rollback itself fails.
let partialState = 'original';
const rollbackFailSandbox = {
  window: {
    RimbookLedgerCore: { checksum: value => JSON.stringify(value) },
    RimbookData: {
      failing: {
        label: 'قسم الاختبار', export: () => ({}), verify: () => ({ ok: true }),
        snapshot: () => partialState,
        import: () => { partialState = 'partially-imported'; return { ok: false, error: 'simulated import failure' }; },
        restore: () => ({ ok: false, error: 'simulated rollback failure' })
      }
    }
  },
  VIEWS: { more: () => '' }, TABS: {}, localStorage: { setItem() {}, getItem() { return null; }, removeItem() {} },
  toast() {}, render() {}, iso() { return 'test'; }, confirm() { return true; }, document: { getElementById() { return null; } },
};
vm.runInNewContext(backupAll, rollbackFailSandbox);
const rollbackFailResult = rollbackFailSandbox.window.RimbookBackupAll.apply(testBundle);
assert.equal(rollbackFailResult.ok, false, 'import failure must be reported');
assert.equal(rollbackFailResult.rollbackOk, false, 'failed rollback must be flagged explicitly');
assert.match(rollbackFailResult.error, /تعذر التراجع الكامل/, 'user-facing error must warn rollback was incomplete');
assert.match(rollbackFailResult.error, /يرجى التحقق منها/, 'user-facing error must recommend verifying possibly changed data');

for (const file of numberFiles) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  assert.ok(!source.includes('placeholder="0.00"'), `${file}: no zero-decimal amount placeholder`);
  if (source.includes('toFixed(2)')) assert.ok(source.includes('replace(/\\.?0+$/'), `${file}: display numbers should trim trailing zeroes`);
}
console.log('Backup integrity and numeric-display checks passed.');

// Fault-injection: IndexedDB may partially write the current attachment and then reject.
// The restore rollback must include that in-flight attachment, not only completed writes.
const restoreData = { items: [{ id: 'old-row', attachments: [] }], settings: {} };
const restoreStore = new Map([['attach-1', { name: 'old-file', type: 'text/plain', size: 1, blob: new Blob(['O']) }]]);
let failFirstPut = true;
let restoreLockReleased = false;
const restoreSandbox = {
  window: {},
  RB: {
    data: restoreData,
    replace(next) { this.data = JSON.parse(JSON.stringify(next)); return true; },
    beginRestore() { return true; }, endRestore() { restoreLockReleased = true; },
    withRestoreWrite(fn) { return fn(); }
  },
  ATT_DB: {
    async get(id) { return restoreStore.get(id) || null; },
    async put(id, item) {
      restoreStore.set(id, item); // simulate partial persistence before rejection
      if (failFirstPut) { failFirstPut = false; throw new Error('simulated IndexedDB failure'); }
    },
    async del(id) { restoreStore.delete(id); }
  },
  Blob, atob, btoa, toast() {}, render() {}, confirm() { return true; }, iso() { return 'test'; },
  document: { createElement() { return {}; } }, navigator: {}, URL, File: class File {}, setTimeout() {}
};
vm.runInNewContext(backup, restoreSandbox);
const restorePayload = {
  format: 'rimbook-full-backup', version: 1,
  appData: { items: [{ id: 'new-row', attachments: [{ aid: 'attach-1' }] }], settings: {} },
  attachments: [{ aid: 'attach-1', name: 'new-file', type: 'text/plain', size: 1, base64: 'Tg==' }]
};
(async () => {
  await assert.rejects(restoreSandbox.window.restoreRimbookBackup(restorePayload), /simulated IndexedDB failure/);
  assert.equal(restoreStore.get('attach-1').name, 'old-file', 'rollback must restore the old attachment even if the current write mutated before rejecting');
  assert.equal(restoreSandbox.RB.data.items[0].id, 'old-row', 'failed restore must preserve the previous app records');
  assert.equal(restoreLockReleased, true, 'restore lock must release even after a failure');
})().catch(error => { setTimeout(() => { throw error; }, 0); });
assert.ok(/written\.push\(item\.aid\);\s*await ATT_DB\.put/.test(backup), 'restore must record the current attachment before writing so rollback catches partial write failures');
assert.ok(backup.includes('RB.withRestoreWrite(() => api.import(payload.modules.modules[name], \"replace\"))'), 'module imports during restore must use the scoped restore permit');
assert.ok(backup.includes('RB.withRestoreWrite(() => api.restore(moduleSnapshots[name]))'), 'module rollback during restore must use the scoped restore permit');
