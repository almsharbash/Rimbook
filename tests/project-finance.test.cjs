const test=require('node:test');
const assert=require('node:assert/strict');
const Core=require('../project-finance-core.js');

test('project finance ties purchases and invoices to project IDs',()=>{
 const rows=Core.summarize([{id:'p1',name:'Site A',currency:'USD',budget:1000}],
 [{projectId:'p1',total:300},{projectId:'other',total:500}],
 [{project:'p1',items:[{qty:2,price:250}]}]);
 assert.equal(rows.length,1);assert.equal(rows[0].purchaseCost,300);assert.equal(rows[0].billed,500);
});
test('payment summary calculates received and receivable, never negative receivable',()=>{
 const rows=Core.summarize([{id:'p1',name:'A'}],[],[{project:'p1',items:[{qty:1,price:100}]}],{invoiceAccounting:()=>({total:100,paid:140})});
 assert.equal(rows[0].received,100);assert.equal(rows[0].receivable,0);
});
test('overpayment on one invoice cannot hide another invoice receivable',()=>{
 const invoices=[{project:'p1',id:'i1'},{project:'p1',id:'i2'}];
 const paidByInvoice={i1:150,i2:0};
 const rows=Core.summarize([{id:'p1',name:'A'}],[],invoices,{invoiceAccounting:inv=>({total:100,paid:paidByInvoice[inv.id]})});
 assert.equal(rows[0].billed,200);
 assert.equal(rows[0].received,100);
 assert.equal(rows[0].receivable,100);
});
test('cancelled purchase uses accounting helper net cost or zero fallback',()=>{
 const project=[{id:'p1',name:'A'}], cancelled=[{projectId:'p1',status:'cancelled',total:200,payments:[{amount:70}]}];
 assert.equal(Core.summarize(project,cancelled,[])[0].purchaseCost,0);
 assert.equal(Core.summarize(project,cancelled,[],{purchaseAccounting:()=>({netCost:25})})[0].purchaseCost,25);
});
test('unknown budgets stay unknown and missing project links do not contaminate totals',()=>{
 const rows=Core.summarize([{id:'p1',name:'A',budget:''}], [{projectId:'',total:900}], []);
 assert.equal(rows[0].budgetKnown,false);assert.equal(rows[0].purchaseCost,0);assert.equal(rows[0].budgetVariance,null);
});
test('separate project currencies remain separated in snapshots',()=>{
 const rows=Core.summarize([{id:'a',name:'A',currency:'USD'},{id:'b',name:'B',currency:'EUR'}],[],[]);
 assert.deepEqual(rows.map(r=>r.currency),['USD','EUR']);
});
test('project finance screen renders project-specific breakdown and warns about preliminary margin',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const context={window:{RimbookProjectFinanceCore:Core,rimbookPurchaseAccounting:p=>({netCost:p.total}),rimbookInvoiceSummary:i=>({total:200,paid:50})},
   VIEWS:{},RB:{data:{projects:[{id:'p1',name:'Demo Project',currency:'USD'}],purchases:[{projectId:'p1',total:80}],invoices:[{project:'p1'}],settings:{currency:'USD'}}},
   esc:v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
   go:()=>{},toLocaleString:()=>{},console};
 context.window.window=context.window;
 vm.runInNewContext(fs.readFileSync('project-finance.js','utf8'),context);
 const html=context.VIEWS.projectFinance();
 assert.match(html,/Demo Project/);assert.match(html,/هامش أولي/);assert.match(html,/لا يشمل الأجور/);assert.match(html,/80/);
});
