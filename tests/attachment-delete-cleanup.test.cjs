const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'attachments.js'), 'utf8');
function harness(initialRefs = [], initialFiles = [], failDelete = false) {
  const files = new Map(initialFiles.map(([id, value]) => [id, value]));
  const fakeStore = {
    getAllKeys() { return { result: [...files.keys()] }; },
    get(id) { return { result: files.get(id) || null }; },
    put(value, id) { files.set(id, value); return { result: id }; },
    delete(id) { if (failDelete) throw new Error('simulated storage delete failure'); files.delete(id); return { result: undefined }; }
  };
  const fakeDB = { transaction() { const tx = { objectStore() { return fakeStore; } }; queueMicrotask(() => tx.oncomplete && tx.oncomplete()); return tx; } };
  const sandbox = { window: {}, RB: { data: { items: initialRefs } }, indexedDB: { open() { const req = {}; queueMicrotask(() => { req.result = fakeDB; req.onsuccess && req.onsuccess(); }); return req; } }, toast() {}, alert() {}, render() {}, URL, Blob, console };
  vm.runInNewContext(source, sandbox);
  return { sandbox, files };
}
(async () => {
  {
    const { sandbox, files } = harness([{ id: 'other', attachments: [{ aid: 'shared' }] }], [['shared', { name: 'shared.pdf', size: 1, blob: new Blob(['x']) }]]);
    const result = await sandbox.window.cleanupUnreferencedAttachmentIds(['shared']);
    assert.deepEqual(Array.from(result.retained), ['shared']);
    assert.equal(files.has('shared'), true, 'shared attachment is retained while another row references it');
  }
  {
    const { sandbox, files } = harness([], [['orphan', { name: 'orphan.pdf', size: 1, blob: new Blob(['x']) }]]);
    const result = await sandbox.window.cleanupUnreferencedAttachmentIds(['orphan']);
    assert.deepEqual(Array.from(result.deleted), ['orphan']);
    assert.equal(files.has('orphan'), false, 'unreferenced attachment blob is removed');
  }
  {
    const { sandbox, files } = harness([], [['broken', { name: 'broken.pdf', size: 1, blob: new Blob(['x']) }]], true);
    const result = await sandbox.window.cleanupUnreferencedAttachmentIds(['broken']);
    assert.equal(result.failed.length, 1, 'cleanup failure is reported');
    assert.equal(files.has('broken'), true, 'failed deletion leaves file intact for audit');
  }
  console.log('Attachment deletion cleanup tests passed.');
})().catch(error => { setTimeout(() => { throw error; }, 0); });
