const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'purchases.js'), 'utf8');
function extract(name, helpers={}) {
  const match = source.match(new RegExp('function '+name+'\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'));
  assert.ok(match, `${name} should exist`);
  return vm.runInNewContext('('+match[0]+')', helpers);
}
const signedSafeCents=value=>{const n=Number(value);if(!Number.isFinite(n))return null;const c=Math.round(n*100);return Number.isSafeInteger(c)?c:null;};
const safeCents=value=>{const n=Number(value);if(!Number.isFinite(n)||n<0)return null;const c=Math.round(n*100);return Number.isSafeInteger(c)?c:null;};
const sumNonnegativeSafeCents=rows=>{let total=0;for(const row of rows||[]){const v=signedSafeCents(row?.amount);if(v===null||!Number.isSafeInteger(total+Math.max(0,v)))return null;total+=Math.max(0,v);}return total;};
const purchaseAccounting=extract('purchaseAccounting',{signedSafeCents,sumNonnegativeSafeCents});
const supplierSummary=extract('supplierSummary',{purchaseAccounting,signedSafeCents});
const appendPurchaseRefund=extract('appendPurchaseRefund',{safeCents,sumNonnegativeSafeCents});
{
  const normal=purchaseAccounting({total:100,payments:[{amount:25},{amount:25}],refunds:[],status:'active'});
  assert.deepEqual({...normal},{paid:50,refunded:0,remaining:50,netCost:100,supplierBalance:50});
}
{
  const overflow=purchaseAccounting({total:100,payments:[{amount:45035996273704.96},{amount:45035996273704.96}],refunds:[],status:'active'});
  assert.equal(overflow.invalid,true,'payment aggregate overflow should be flagged rather than silently miscalculated');
  assert.equal(Number.isNaN(overflow.remaining),true);
}
{
  const bad=supplierSummary('s1',[{contactId:'s1',total:100,payments:[{amount:1e17}],refunds:[],status:'active'}]);
  assert.equal(bad.invalid,true,'supplier summary should surface unsafe source records');
  assert.equal(Number.isNaN(bad.outstanding),true);
}
{
  const row={payments:[{amount:100}],refunds:[{amount:10}]};
  assert.equal(appendPurchaseRefund(row,20,'2026-11-30','r1'),true);
  assert.equal(appendPurchaseRefund(row,1e17,'2026-11-30','r2'),false,'unsafe refund amount should be rejected');
  assert.equal(row.refunds.length,2,'rejected unsafe refunds must not alter the history');
}
assert.ok(source.includes('accounting.invalid||!Number.isFinite(left)'), 'payment form should reject records with unsafe balances');
console.log('Purchase numeric safety tests passed.');
