/* rimbook attachments.js - مرفقات لكل عنصر */
const ATT_DB = (() => {
  let db;
  const open = () => db || (db = new Promise((res, rej) => {
    const q = indexedDB.open("rimbook-att", 1);
    q.onupgradeneeded = () => {
      if (!q.result.objectStoreNames.contains("files")) q.result.createObjectStore("files");
    };
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error || new Error("تعذر فتح قاعدة المرفقات"));
    q.onblocked = () => rej(new Error("قاعدة المرفقات مشغولة في نافذة أخرى"));
  }));
  const tx = async (mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      let request;
      let settled = false;
      const finishError = error => {
        if (settled) return;
        settled = true;
        rej(error || new Error("فشلت معاملة المرفقات"));
      };
      let t;
      try {
        t = d.transaction("files", mode);
        request = fn(t.objectStore("files"));
      } catch (error) {
        finishError(error);
        return;
      }
      t.oncomplete = () => {
        if (settled) return;
        settled = true;
        res(request && request.result);
      };
      t.onerror = () => finishError(t.error);
      t.onabort = () => finishError(t.error);
    });
  };
  return {
    put: (k, v) => tx("readwrite", s => s.put(v, k)),
    get: k => tx("readonly", s => s.get(k)),
    del: k => tx("readwrite", s => s.delete(k)),
    keys: () => tx("readonly", s => s.getAllKeys())
  };
})();

// Read-only attachment integrity report. Never deletes or modifies user files.
window.auditAttachmentIntegrity = async function(){
  const referenced = new Map(), duplicateRefs = new Set();
  for(const row of (RB.data.items || [])){
    for(const att of (row && Array.isArray(row.attachments) ? row.attachments : [])){
      if(!att || typeof att.aid !== "string" || !att.aid.trim()) continue;
      const aid=att.aid;
      if(referenced.has(aid)) duplicateRefs.add(aid);
      else referenced.set(aid,att);
    }
  }
  const keys=await ATT_DB.keys();
  const stored=new Set((keys||[]).map(String));
  const missing=[...referenced.keys()].filter(aid=>!stored.has(aid));
  const orphan=[...stored].filter(aid=>!referenced.has(aid));
  const orphanDetails=[];
  for(const aid of orphan){
    const record=await ATT_DB.get(aid);
    orphanDetails.push({aid,name:record?.name||aid,size:Number(record?.size||record?.blob?.size)||0});
  }
  return {referenced:referenced.size,stored:stored.size,missing,orphan:orphanDetails,duplicateRefs:[...duplicateRefs]};
};
// Delete attachment blobs only when no remaining record references them.
window.cleanupUnreferencedAttachmentIds = async function(ids){
  const unique=[...new Set((ids||[]).map(String).filter(Boolean))];
  const result={deleted:[],retained:[],failed:[]};
  for(const aid of unique){
    const stillReferenced=(RB.data.items||[]).some(row=>(row.attachments||[]).some(att=>String(att?.aid||"")===aid));
    if(stillReferenced){result.retained.push(aid);continue;}
    try{await ATT_DB.del(aid);result.deleted.push(aid);}
    catch(error){result.failed.push({aid,error:String(error?.message||error)});}
  }
  return result;
};
window.cleanupDeletedRecordAttachments = async function(row){
  return window.cleanupUnreferencedAttachmentIds((row?.attachments||[]).map(att=>att?.aid));
};


window.runAttachmentAudit = async function(){
  try{
    const report=await window.auditAttachmentIntegrity();
    const details=[];
    if(report.missing.length) details.push("مرفقات مفقودة:\n"+report.missing.join("\n"));
    if(report.orphan.length) details.push("ملفات غير مرتبطة بسجلات (لن تُحذف):\n"+report.orphan.map(x=>x.name+" — "+x.aid).join("\n"));
    if(report.duplicateRefs.length) details.push("مراجع مكررة:\n"+report.duplicateRefs.join("\n"));
    const status=details.length?details.join("\n\n"):"لم يُعثر على مرفقات مفقودة أو يتيمة أو مراجع مكررة.";
    alert("تقرير سلامة المرفقات\n\nمراجع السجلات: "+report.referenced+"\nملفات التخزين: "+report.stored+"\n\n"+status);
    return report;
  }catch(error){toast("تعذر فحص المرفقات: "+(error.message||"خطأ"));return null;}
};

async function attachFile(itemId, input){
  const f = input.files && input.files[0];
  if(!f) return;
  const item = RB.data.items.find(x => String(x.id) === String(itemId));
  if(!item){ toast("لم نعثر على السجل المراد إرفاق الملف به"); input.value=""; return; }
  const aid = "att-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2,8);
  try {
    await ATT_DB.put(aid, { name: f.name, type: f.type, size: f.size, blob: f });
    const saved = RB.transact(data => {
      const target = data.items.find(x => String(x.id) === String(itemId));
      if(!target) throw new Error("السجل لم يعد موجوداً");
      if(!Array.isArray(target.attachments)) target.attachments = [];
      target.attachments.push({ aid, name: f.name, type: f.type, size: f.size });
    });
    if(!saved){
      try { await ATT_DB.del(aid); }
      catch(error){ toast("لم يُربط الملف بالسجل، وتعذر تنظيف الملف المؤقت؛ أعد النسخ الاحتياطي بعد مراجعة المرفقات."); }
      return;
    }
    render();
    toast("✅ أُرفق: " + f.name);
  } catch(error) {
    toast("تعذر إرفاق الملف: " + (error.message || "خطأ في التخزين"));
  } finally {
    input.value = "";
  }
}

async function openAttachment(aid){
  try {
    const a = await ATT_DB.get(aid);
    if(!a || !a.blob) return toast("الملف غير موجود");
    const url = URL.createObjectURL(a.blob);
    const opened = window.open(url, "_blank");
    if(!opened) toast("اسمح بفتح النوافذ لعرض المرفق");
  } catch(error) {
    toast("تعذر فتح المرفق: " + (error.message || "خطأ في التخزين"));
  }
}

async function delAttachment(itemId, aid){
  const item = RB.data.items.find(x => String(x.id) === String(itemId));
  if(!item || !(item.attachments || []).some(att => String(att.aid) === String(aid))) {
    return toast("لم نعثر على المرفق المرتبط بهذا السجل");
  }
  const saved = RB.transact(data => {
    const target = data.items.find(x => String(x.id) === String(itemId));
    if(!target || !Array.isArray(target.attachments)) throw new Error("السجل أو المرفق لم يعد موجوداً");
    const before = target.attachments.length;
    target.attachments = target.attachments.filter(att => String(att.aid) !== String(aid));
    if(target.attachments.length === before) throw new Error("لم يتم العثور على المرفق");
  });
  if(!saved) return;
  render();
  try {
    const result=await window.cleanupUnreferencedAttachmentIds([aid]);
    if(result.retained.length) toast("تم حذف ارتباط المرفق؛ الملف محفوظ لأنه ما زال مستخدماً في سجل آخر");
    else if(result.failed.length) toast("تم حذف ارتباط المرفق، لكن تعذر حذف الملف المخزن؛ راجع فحص سلامة المرفقات");
    else toast("تم حذف المرفق");
  } catch(error) {
    toast("تم حذف ارتباط المرفق؛ تعذر تنظيف الملف المخزن. راجع فحص سلامة المرفقات");
  }
}

function attachmentsSection(item){
  const atts = item.attachments || [];
  return `<div style="margin-top:8px;border-top:1px dashed var(--bd);padding-top:6px">
    <small class=muted>📎 المرفقات (${atts.length})</small>
    <div class=row style="margin-top:4px">
      <label class="tag" style="cursor:pointer;padding:6px 10px">+ صورة/ملف
        <input type="file" hidden accept="image/*,application/pdf,audio/*" onchange="attachFile('${item.id}', this)">
      </label>
    </div>
    ${atts.map(a => `<div class=item style="border:none;padding:4px 0">
      <span>${a.type.startsWith("image") ? "🖼️" : a.type === "application/pdf" ? "📄" : a.type.startsWith("audio") ? "🎵" : "📎"} ${esc(a.name)} <small class=muted>(${Math.round(a.size/1024)} KB)</small></span>
      <button onclick="openAttachment('${a.aid}')">👁️</button>
      <button onclick="delAttachment('${item.id}','${a.aid}')">🗑</button>
    </div>`).join("")}
  </div>`;
}
