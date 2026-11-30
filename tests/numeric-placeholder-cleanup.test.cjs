const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('user-facing inputs contain no numeric examples or preset work/reminder times', () => {
  const files = fs.readdirSync(root).filter(name => name.endsWith('.js'));
  const numericPlaceholder = /placeholder\s*=\s*["'](?:\s*\d+(?:[.:,]\d+)?\s*|\s*\d+\s*[:]\s*\d+\s*|\s*\d+[^"']*["'])/i;
  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    assert.equal(numericPlaceholder.test(source), false, `${file} contains a numeric example placeholder`);
  }
  const notebook = fs.readFileSync(path.join(root, 'notebook.js'), 'utf8');
  const reminders = fs.readFileSync(path.join(root, 'reminders.js'), 'utf8');
  for (const presetTime of ['08:00','16:00','09:00']) {
    assert.equal(notebook.includes(presetTime), false, `notebook.js contains preset time ${presetTime}`);
    assert.equal(reminders.includes(presetTime), false, `reminders.js contains preset time ${presetTime}`);
  }
  assert.equal(notebook.includes('reminderLead: 15'), false, 'notebook must not silently preset reminder lead');
  assert.equal(reminders.includes('reminderLead:15'), false, 'reminders must not silently preset reminder lead');
  const push = fs.readFileSync(path.join(root, 'push.js'), 'utf8');
  assert.equal(push.includes('reminderLead??15'), false, 'legacy reminder fallback must not silently use 15 minutes');
});
