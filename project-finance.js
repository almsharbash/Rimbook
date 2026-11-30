/* Rimbook Phase 4 — Project cost control and financial snapshots. */
(function(){
  "use strict";
  const escText=v=>typeof esc==="function"?esc(String(v??"")):String(v??"");
  const money=v=>Number(v||0).toLocaleString("ar",{minimumFractionDigits:2,maximumFractionDigits:2});
  function snapshots(){
    const data=RB.data||{};
    return window.RimbookProjectFinanceCore.summarize(data.projects||[],data.purchases||[],data.invoices||[],{
      currency:data.settings?.currency||"—",
      purchaseAccounting:window.rimbookPurchaseAccounting,
      invoiceAccounting:window.rimbookInvoiceSummary
    });
  }
  VIEWS.projectFinance=function(){
    const rows=snapshots();
    if(!rows.length)return `<section class="card"><div class="phase4-head"><span>RIMBOOK · PHASE 4</span><button onclick="go('business')">رجوع</button></div><h2>ضبط تكلفة المشاريع</h2><p class="muted">لا توجد مشاريع نشطة لعرضها. أنشئ مشروعاً أولاً ثم اربط به المشتريات والفواتير.</p><button class="p" onclick="go('projects')">إنشاء مشروع</button></section>`;
    const currencies=[...new Set(rows.map(r=>r.currency))];
    const grouped=currencies.map(cur=>{
      const set=rows.filter(r=>r.currency===cur);
      const sum=key=>set.reduce((n,r)=>n+Math.round(Number(r[key]||0)*100),0)/100;
      return `<section class="card phase4-currency"><h3>${escText(cur)} · ${set.length} مشروع</h3><div class="phase4-total-grid"><div><small>قيمة الفواتير</small><b>${money(sum("billed"))}</b></div><div><small>المشتريات المسجلة</small><b>${money(sum("purchaseCost"))}</b></div><div><small>المقبوض</small><b>${money(sum("received"))}</b></div><div><small>المستحق</small><b>${money(sum("receivable"))}</b></div></div></section>`;
    }).join("");
    const cards=rows.map(r=>{
      const variance=r.budgetKnown?r.budgetVariance:null;
      const marginTone=r.preliminaryMargin>=0?"phase4-positive":"phase4-negative";
      const varianceTone=variance===null?"":variance>=0?"phase4-positive":"phase4-negative";
      return `<article class="card phase4-project"><header><h3>${escText(r.name)}</h3><span class="phase4-currency">${escText(r.currency)}</span></header><div class="phase4-project-grid"><div><small>قيمة الفواتير</small><b>${money(r.billed)}</b></div><div><small>المقبوض</small><b>${money(r.received)}</b></div><div><small>المستحق من العملاء</small><b>${money(r.receivable)}</b></div><div><small>تكلفة المشتريات</small><b>${money(r.purchaseCost)}</b></div></div><div class="phase4-detail ${marginTone}"><span>هامش أولي (فواتير − مشتريات فقط)</span><b>${money(r.preliminaryMargin)}</b></div><div class="phase4-detail ${varianceTone}"><span>${r.budgetKnown?"المتبقي من ميزانية المشتريات":"الميزانية غير محددة"}</span><b>${r.budgetKnown?money(variance):"—"}</b></div><footer><small>${r.purchaseCount} مشتريات · ${r.invoiceCount} فواتير${r.cancelledPurchases?` · ${r.cancelledPurchases} ملغاة`:""}</small><button type="button" onclick="go('purchases')">المشتريات</button><button type="button" onclick="go('invoices')">الفواتير</button></footer></article>`;
    }).join("");
    return `<section class="card phase4-head"><div><span>RIMBOOK · PHASE 4</span><h2>ضبط تكلفة المشاريع</h2><p>مقارنة المشتريات والفواتير والتحصيل والميزانية على مستوى المشروع. لا تُجمع العملات المختلفة معاً.</p></div><button type="button" onclick="go('business')">رجوع</button></section>${grouped}<h3 class="phase4-section-title">تحليل كل مشروع</h3>${cards}<p class="muted phase4-note">تنبيه: الهامش الظاهر تقديري ومحدود بالفواتير والمشتريات المسجلة فقط؛ لا يشمل الأجور أو المواد غير المسجلة أو المصاريف الأخرى، ولا يمثل ربحاً نهائياً.</p>`;
  };
  window.rimbookProjectFinanceSnapshots=snapshots;
})();
