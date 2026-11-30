const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('new installations do not silently assume USD as the account currency', () => {
  const activation = fs.readFileSync(path.join(root, 'activation.js'), 'utf8');
  const workforce = fs.readFileSync(path.join(root, 'workforce.js'), 'utf8');
  const voiceLedger = fs.readFileSync(path.join(root, 'voice-ledger.js'), 'utf8');
  const business = fs.readFileSync(path.join(root, 'business.js'), 'utf8');
  assert.doesNotMatch(activation, /theme:"dark",fs:15,currency:"USD"/);
  assert.match(activation, /\["","اختر العملة"\]/);
  assert.match(activation, /else delete D\.settings\.currency/);
  assert.doesNotMatch(workforce, /settings\.currency\s*\|\|\s*"USD"/);
  assert.doesNotMatch(voiceLedger, /currency\s*\|\|\s*"USD"/);
  assert.doesNotMatch(business, /proj\.currency\s*\|\|\s*RB\.data\.settings\.currency\s*\|\|\s*"USD"/);
  assert.match(business, /حدد عملة المشروع أو العملة العامة قبل إنشاء الفاتورة/);
});

test('existing explicitly saved currency is preserved during activation defaults merge', () => {
  const activation = fs.readFileSync(path.join(root, 'activation.js'), 'utf8');
  assert.match(activation, /D\.settings=Object\.assign\(\{theme:"dark",fs:15,managerPhone:"",enabled:\{\}\},D\.settings\|\|\{\}\)/);
});
