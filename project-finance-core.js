/* Rimbook Phase 4: project financial snapshot calculations (integer minor units). */
(function(root){
  "use strict";
  const cents = value => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n * 100) : 0;
  };
  const safeArray = value => Array.isArray(value) ? value : [];
  function summarize(projects, purchases, invoices, options){
    options = options || {};
    const purchaseAccounting = options.purchaseAccounting;
    const invoiceAccounting = options.invoiceAccounting;
    return safeArray(projects).filter(p=>p && p.id && p.status !== "archived" && !p.archived).map(project=>{
      const projectId=String(project.id);
      const linkedPurchases=safeArray(purchases).filter(p=>String(p.projectId||"")===projectId);
      const purchaseCents=linkedPurchases.reduce((sum,p)=>{
        const summary=typeof purchaseAccounting === "function" ? purchaseAccounting(p) : null;
        const fallbackCost=p.status === "cancelled" ? 0 : cents(p.total);
        const cost=summary && Number.isFinite(Number(summary.netCost)) ? cents(summary.netCost) : fallbackCost;
        return sum+Math.max(0,cost);
      },0);
      const linkedInvoices=safeArray(invoices).filter(inv=>String(inv.project||inv.projectId||"")===projectId);
      const invoiceTotals=linkedInvoices.reduce((sum,inv)=>{
        const summary=typeof invoiceAccounting === "function" ? invoiceAccounting(inv) : null;
        const total=Math.max(0,summary && Number.isFinite(Number(summary.total)) ? cents(summary.total) :
          safeArray(inv.items).reduce((s,it)=>s+cents((Number(it.qty)||0)*(Number(it.price)||0)),0));
        const paidRaw=summary && Number.isFinite(Number(summary.paid)) ? cents(summary.paid) : 0;
        // Cap each invoice's received amount individually. Capping only the project aggregate
        // lets an overpaid invoice hide an unpaid balance on another invoice.
        const paid=Math.min(total,Math.max(0,paidRaw));
        sum.total+=total; sum.paid+=paid; return sum;
      },{total:0,paid:0});
      const budgetKnown=project.budget!==undefined && project.budget!==null && project.budget!=="" && Number.isFinite(Number(project.budget)) && Number(project.budget)>=0;
      const budgetCents=budgetKnown?cents(project.budget):null;
      return {
        id:projectId,name:String(project.name||"مشروع بدون اسم"),currency:String(project.currency||options.currency||"—"),
        budgetKnown,budget:budgetKnown?budgetCents/100:null,
        purchaseCost:purchaseCents/100,billed:invoiceTotals.total/100,received:Math.min(invoiceTotals.paid,invoiceTotals.total)/100,
        receivable:Math.max(0,invoiceTotals.total-invoiceTotals.paid)/100,
        preliminaryMargin:(invoiceTotals.total-purchaseCents)/100,
        budgetVariance:budgetKnown?(budgetCents-purchaseCents)/100:null,
        purchaseCount:linkedPurchases.length,invoiceCount:linkedInvoices.length,
        cancelledPurchases:linkedPurchases.filter(p=>p.status==="cancelled").length
      };
    });
  }
  const api={summarize,cents};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  root.RimbookProjectFinanceCore=api;
})(typeof window!=="undefined"?window:globalThis);
