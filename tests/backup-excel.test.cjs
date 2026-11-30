const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const root = require('path').join(__dirname, '..');
const source = fs.readFileSync(root + '/backup.js', 'utf8');
let exported = null;
const window = { RimbookBackupAll: { build: () => ({ modules: { accounts: { store: { accounts: [{ id: 'a1', name: 'Cash', balance: 75 }] } } } }) }, RimbookData: { accounts: { label: 'دفتر الحسابات' } } };
const data = { projects: [{ id: 'p1', name: 'مشروع ألف\u0001 🧱', budget: 1200 }], items: [{ id: 'n1', title: 'ملاحظة', body: 'نص واضح' }], settings: { currency: 'USD', openaiKey: 'SECRET_DO_NOT_EXPORT' }, profile: { name: 'مستخدم', photo: 'data:image/png;base64,SECRET_IMAGE' } };
const sandbox = { window, RB: { data }, dl: (name, blob, type) => exported = { name, blob, type }, toast() {}, iso: d => d.toISOString(), Blob, TextEncoder, TextDecoder, URL, atob, btoa, File, navigator: {}, fetch() {}, setTimeout, clearTimeout };
vm.runInNewContext(source, sandbox);
window.backupTablesExcel();
assert.ok(exported && exported.name.endsWith('.xlsx'), 'export should create an XLSX file');
const activation = fs.readFileSync(root + '/activation.js', 'utf8');
assert.ok(activation.includes('backupTablesExcel()') && activation.includes('إنشاء نسخة احتياطية من جداول Excel'), 'settings should expose readable spreadsheet backup as the main table backup');
assert.ok(activation.includes('نسخة استعادة كاملة'), 'full restore backup must remain clearly separate');

(async () => {
  const bytes = new Uint8Array(await exported.blob.arrayBuffer());
  // XLSX is a stored ZIP: inspect local file entries and contents.
  const decoder = new TextDecoder(); let offset = 0; const parts = new Map();
  while (offset + 30 < bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(offset, true) !== 0x04034b50) break;
    const nameLength = view.getUint16(offset + 26, true), extraLength = view.getUint16(offset + 28, true), size = view.getUint32(offset + 18, true);
    const name = decoder.decode(bytes.slice(offset + 30, offset + 30 + nameLength));
    const start = offset + 30 + nameLength + extraLength;
    parts.set(name, decoder.decode(bytes.slice(start, start + size)));
    offset = start + size;
  }
  assert.ok(parts.has('xl/workbook.xml') && parts.has('xl/worksheets/sheet2.xml'), 'workbook parts should exist');
  const sheets = [...parts.values()].join('\n');
  assert.ok(sheets.includes('مشروع ألف 🧱') && sheets.includes('1200') && sheets.includes('Cash') && sheets.includes('75'), 'real user table values should be exported and invalid XML control characters removed');
  assert.ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(sheets), 'XML output must not contain forbidden control characters');
  assert.ok(!sheets.includes('SECRET_DO_NOT_EXPORT') && !sheets.includes('SECRET_IMAGE') && !sheets.includes('data:image/png'), 'credentials and encoded profile images must not be exported');
  assert.ok(parts.get('xl/workbook.xml').includes('المشاريع'), 'Arabic table names should be included');
  console.log('Readable Excel backup export tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
