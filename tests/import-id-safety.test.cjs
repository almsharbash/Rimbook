const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const stored = new Map();
const messages = [];
const listeners = {};
const context = {
  window: null,
  localStorage: {
    getItem(key) { return stored.get(key) || null; },
    setItem(key, value) { stored.set(key, String(value)); },
    removeItem(key) { stored.delete(key); }
  },
  document: { querySelector() { return null; }, createElement() { return { textContent: "", className: "", remove() {} }; }, body: { append(el) { messages.push(String(el.textContent || "")); } } },
  toast(message) { messages.push(String(message)); },
  setTimeout() { return 0; },
  clearTimeout() {},
  Date, Math, JSON, Number, String, Object, Array, Set, Map, Promise, Error, RegExp,
  CustomEvent: class CustomEvent { constructor(type) { this.type = type; } },
  navigator: {},
};
context.window = context;
context.window.addEventListener = (type, callback) => { listeners[type] = callback; };
context.window.dispatchEvent = () => {};
vm.createContext(context);
vm.runInContext(source + "\nwindow.__testRB = RB; window.__testVIEWS = VIEWS;", context);


const baseline = { items: [{ id: 'task_123-safe', type: 'task', title: 'اختبار' }], projects: [{ id: 'p123', name: 'مشروع' }] };
assert.equal(context.__testRB.replace(baseline), true, 'normal safe IDs must continue to restore');
const savedBeforeAttack = JSON.stringify(context.__testRB.data);
const hostile = { items: [{ id: "bad' ); alert(1);//", type: 'task', title: 'محاولة' }] };
assert.equal(context.__testRB.replace(hostile), false, 'import with JS-breaking ID must be rejected');
assert.equal(JSON.stringify(context.__testRB.data), savedBeforeAttack, 'rejected restore must preserve prior data');
assert.ok(messages.some(m => m.includes('معرّف') || m.includes('استيراد')), 'rejection should be explained without calling it a storage failure');
const hostileNested = { items: [{ id: 'task_safe', attachments: [{ aid: 'att" onclick=alert(1)' }] }] };
assert.equal(context.__testRB.replace(hostileNested), false, 'unsafe nested attachment ID must be rejected');
assert.equal(JSON.stringify(context.__testRB.data), savedBeforeAttack, 'nested unsafe ID must not change stored data');
const safeNumeric = { items: [{ id: 123, type: 'task' }] };
assert.equal(context.__testRB.replace(safeNumeric), true, 'safe integer IDs remain compatible');
// Render a legacy/local record with an unsafe ID to verify handler arguments are escaped too.
const legacyUnsafeId = "x');alert(1);//";
context.__testRB.data.items = [{ id: legacyUnsafeId, type: 'task', title: 'legacy' }];
const taskHtml = context.__testVIEWS.tasks();
assert.ok(taskHtml.includes('delItem(&quot;'), 'inline task ID must be safely JSON-encoded and HTML-escaped');
assert.ok(!taskHtml.includes("delItem('x');alert(1;//"), 'legacy unsafe ID must not break out of the inline JS argument');
console.log('Imported record and attachment ID safety checks passed.');
