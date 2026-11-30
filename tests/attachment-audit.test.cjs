const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'attachments.js'), 'utf8');
const files = new Map([
  ['good-a', { name: 'linked.pdf', size: 5, blob: new Blob(['file']) }],
  ['orphan-b', { name: 'orphan.bin', size: 3, blob: new Blob(['old']) }]
]);
const fakeStore = {
  getAllKeys() { return { result: [...files.keys()] }; },
  get(id) { return { result: files.get(id) || null }; },
  put(value, id) { files.set(id, value); return { result: id }; },
  delete(id) { files.delete(id); return { result: undefined }; }
};
const fakeDB = { transaction() {
  const tx = { objectStore() { return fakeStore; } };
  queueMicrotask(() => tx.oncomplete && tx.oncomplete());
  return tx;
} };
const sandbox = {
  window: {}, RB: { data: { items: [
    { id: 'row1', attachments: [{ aid: 'good-a', name: 'linked.pdf' }, { aid: 'missing-c', name: 'lost.pdf' }] },
    { id: 'row2', attachments: [{ aid: 'good-a', name: 'linked.pdf' }] }
  ] } },
  indexedDB: { open() { const req = {}; queueMicrotask(() => { req.result = fakeDB; req.onsuccess && req.onsuccess(); }); return req; } },
  toast() {}, alert() {}, render() {}, URL, Blob, console
};
vm.runInNewContext(source, sandbox);
(async () => {
  const report = await sandbox.window.auditAttachmentIntegrity();
  assert.equal(report.referenced, 2, 'unique referenced attachment IDs are counted');
  assert.equal(report.stored, 2, 'stored attachment keys are counted');
  assert.deepEqual(Array.from(report.missing), ['missing-c'], 'missing referenced file is detected');
  assert.deepEqual(Array.from(report.orphan, x => x.aid), ['orphan-b'], 'unreferenced stored file is detected');
  assert.deepEqual(Array.from(report.duplicateRefs), ['good-a'], 'duplicate reference across records is detected');
  assert.equal(files.has('orphan-b'), true, 'audit must not delete orphan files');
  console.log('Attachment integrity audit tests passed.');
})().catch(error => { setTimeout(() => { throw error; }, 0); });
