const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'invoices.js'), 'utf8');
function harness(rows = []) {
  const sandbox = { window: {}, RB: { all: type => rows.filter(row => row.type === type), data: { invoices: [], projects: [], settings: { currency: 'USD' }, items: [] } },
    document: {}, toast() {}, render() {}, confirm() { return true; }, alert() {}, prompt() { return null; }, iso() { return '2026-01-01'; },
    setTimeout() {}, Date, Math, Number, String, Array, Object, JSON, RegExp, NaN };
  vm.runInNewContext(source, sandbox);
  return sandbox.window.rimbookInvoiceSummary;
}
{
  const summary = harness([{ type: 'work', invoiceId: 'i1', rec: 2 }])({ id: 'i1', items: [{ qty: 2, price: 3 }] });
  assert.equal(summary.total, 6);
  assert.equal(summary.paid, 2);
  assert.equal(summary.remaining, 4);
  assert.equal(summary.status, 'partial');
}
{
  const summary = harness([{ type: 'work', invoiceId: 'reversal', rec: 100 }, { type: 'work', invoiceId: 'reversal', rec: -100 }])({ id: 'reversal', items: [{ qty: 1, price: 100 }] });
  assert.equal(summary.paid, 0, 'valid signed reversal entries must net back to zero');
  assert.equal(summary.remaining, 100);
  assert.equal(summary.status, 'unpaid');
}
{
  const summary = harness([])({ id: 'huge', items: [{ qty: 1, price: 90071992547410 }] });
  assert.equal(summary.status, 'invalid', 'unsafe line totals should not be treated as a zero-valued or payable invoice');
  assert.equal(Number.isNaN(summary.total), true);
  assert.equal(Number.isNaN(summary.remaining), true);
}
{
  const bigLine = 45035996273704.96;
  const summary = harness([])({ id: 'sum-overflow', items: [{ qty: 1, price: bigLine }, { qty: 1, price: bigLine }] });
  assert.equal(summary.status, 'invalid', 'two individually safe lines that overflow a safe aggregate must be flagged');
}
{
  const bigPayment = 45035996273704.96;
  const summary = harness([
    { type: 'work', invoiceId: 'paid-overflow', rec: bigPayment },
    { type: 'work', invoiceId: 'paid-overflow', rec: bigPayment }
  ])({ id: 'paid-overflow', items: [{ qty: 1, price: 90071992547409.9 }] });
  assert.equal(summary.status, 'invalid', 'unsafe payment aggregates must not yield misleading balances');
}
assert.ok(source.includes('invoiceSafeCents(amount)') && source.includes('تعذر حساب رصيد الفاتورة بأمان'), 'payment entry must reject unsafe amounts and unsafe existing balances');
assert.ok(source.includes('status==="invalid" ? \'<span class=tag>تعذر حساب الرصيد</span>\''), 'invalid invoices must not display a completed-payment label');
console.log('Invoice numeric safety tests passed.');
