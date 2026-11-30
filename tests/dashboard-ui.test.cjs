const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const start = app.indexOf('VIEWS.home = () => {');
const end = app.indexOf('\nVIEWS.projects = () => {', start);
assert.ok(start >= 0 && end > start, 'home dashboard definition must exist');
const homeSource = app.slice(start, end);
const today = new Date();
const date = [today.getFullYear(), String(today.getMonth()+1).padStart(2,'0'), String(today.getDate()).padStart(2,'0')].join('-');
const fixture = {
  data: { profile: { name: '<Test>' }, projects: [{ id: 'p1', name: 'Project A' }], activeProject: 'p1', items: [
    { id:'t1', type:'task', title:'Task open', done:false },
    { id:'t2', type:'task', title:'Task done', done:true },
    { id:'n1', type:'note', title:'Note' },
    { id:'e1', type:'event', title:'Today event', date }
  ] },
  all(type) { return this.data.items.filter(x => x.type === type); }
};
const context = { RB: fixture, VIEWS: {}, esc: value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), go(){} };
vm.runInNewContext(homeSource, context);
const html = context.VIEWS.home();
assert.match(html, /ملخص اليوم/);
assert.match(html, /مهام متبقية/);
assert.match(html, /مواعيد اليوم/);
assert.match(html, /المشروع النشط/);
assert.match(html, /وصول سريع/);
assert.match(html, /1 من 2 مهمة مكتملة/);
assert.match(html, /Project A/);
assert.doesNotMatch(html, /<Test>/);
console.log('Dashboard rendering and data-summary checks passed.');
