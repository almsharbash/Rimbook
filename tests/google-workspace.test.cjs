const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'google-workspace.js'), 'utf8');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const sync = fs.readFileSync(path.join(root, 'sync.js'), 'utf8');
const integrations = fs.readFileSync(path.join(root, 'integrations.js'), 'utf8');
assert.ok(index.includes('<script src="./google-workspace.js"></script>'), 'Google Workspace bridge must load after backup.js');
assert.ok(sw.includes('"./google-workspace.js"') && sw.includes('rimbook-pwa-v48'), 'Google Workspace bridge must be included in the new offline app shell');
assert.ok(source.includes('https://www.googleapis.com/auth/spreadsheets'), 'Google OAuth must request the Sheets API scope');
assert.ok(index.indexOf('<script src="./backup.js"></script>') < index.indexOf('<script src="./google-workspace.js"></script>'), 'Google bridge must load after backup and crypto services');
assert.ok(source.includes('encryptData(payload, pass)'), 'Drive backup must encrypt the full backup before upload');
assert.ok(source.includes('decryptData(bytes, pass)'), 'Drive restore must decrypt locally before restoring');
assert.ok(source.includes('application/octet-stream') && source.includes('Rimbook-backup-encrypted.rbe'), 'Drive backup must be stored as an encrypted binary file');
assert.ok(!source.includes('JSON.stringify(RB.data)'), 'Google Drive backup must not upload raw app data');
assert.ok(source.includes('valueInputOption: "RAW"'), 'Sheets export must write values as raw values, not executable formulas');
assert.ok(source.includes('drive.file') && source.includes('spreadsheets'), 'OAuth access must use file-scoped Drive access and Sheets API');
assert.ok(source.includes('role: role === "editor" ? "writer" : "reader"'), 'share permission must map UI roles to valid Google Drive API roles');
assert.ok(integrations.includes('googleSheetsExport()') && integrations.includes('googleSheetsTest()'), 'Google Sheets integration must expose export and connection test actions');
const sandbox = {
  window: {
    RB: { data: { settings: {}, projects: [{ id: 'p1', name: 'مشروع', budget: 1250 }], workers: [{ id: 'w1', name: 'عامل', secretToken: 'do-not-export' }] } },
    RimbookData: {
      projects: { label: 'المشاريع', export: () => ({ format: 'x', data: { projects: [{ id: 'p2', name: 'مشروع فرعي' }], audit: [{ action: 'create' }] } }) }
    }
  },
  RB: null,
  document: {},
  setTimeout, clearTimeout,
  prompt() {}, confirm() {}, toast() {}, fetch() {}, crypto: { randomUUID: () => 'id' }
};
sandbox.RB = sandbox.window.RB;
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(source, sandbox);
const tables = sandbox.window.RimbookGoogleWorkspace.collectSheets();
assert.ok(tables.some(t => t.title === 'المشاريع' && t.values.length === 2), 'main app project rows must be exported as a real sheet');
assert.ok(tables.some(t => t.title === 'المشاريع - المشاريع' && t.values.length === 2), 'nested project module records must be exported');
assert.ok(tables.some(t => t.title === 'المشاريع - audit' && t.values.length === 2), 'module audit rows must also be exported');
assert.ok(!JSON.stringify(tables).includes('do-not-export'), 'sensitive keys must never be exported');
console.log('Google Drive encryption and Google Sheets export checks passed.');
