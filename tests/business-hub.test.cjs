const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
const start = source.indexOf('/* Phase 3 — Business suite hub.');
const end = source.indexOf('\nVIEWS.projects = () => {', start);
assert.ok(start >= 0 && end > start, 'Phase 3 business hub source should be present');
const fixture = {
  data: {
    settings: { currency: 'USD' }, profile: { role: 'employee' },
    items: [{ type: 'task', done: false, due: '2020-01-01' }, { type: 'task', done: true }],
    projects: [{ id: 'p1', name: 'Project' }], workers: [{ id: 'w1', active: true }, { id: 'w2', active: false }],
    contacts: [{ id: 'c1' }], invoices: [{ id: 'i1', paid: false }, { id: 'i2', paid: true }],
    purchases: [{ id: 'b1' }]
  }
};
const context = { RB: fixture, VIEWS: {}, window: {}, iso: d => new Date(d - new Date(d).getTimezoneOffset()*60000).toISOString().slice(0,10), esc: value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])) };
context.window = context;
context.window.rimbookInvoiceSummary = inv => inv.id === 'i1' ? { total: 100, paid: 25, remaining: 75, status: 'partial' } : { total: 50, paid: 50, remaining: 0, status: 'paid' };
context.window.rimbookPurchaseAccounting = () => ({ netCost: 80, remaining: 30 });
context.window.RimbookLedgers = { books: () => [{ id: 'bk1', currency: 'USD' }], summary: () => ({ cash: 300, income: 400, expense: 100, count: 4 }) };
vm.runInNewContext(source.slice(start, end), context);
const html = context.VIEWS.business();
assert.match(html, /مركز إدارة الأعمال/);
assert.match(html, /مشاريع نشطة/);
assert.match(html, /2/);
assert.match(html, /فواتير تحتاج متابعة/);
assert.match(html, /300/);
assert.match(html, /الدفاتر المالية/);
assert.match(html, /الموارد البشرية/);
assert.match(html, /المشتريات/);
assert.equal(context.VIEWS.more, context.VIEWS.business, 'the old More route now opens the business hub instead of an empty route');
console.log('Phase 3 business hub KPI and navigation checks passed.');
