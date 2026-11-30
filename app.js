/* rimbook v6 - الكود الأساسي الشامل */
const RB = (() => {
  const KEY = "rimbook.v6";
  const def = () => ({
    profile: { name: "", role: "employee", phone: "", email: "", city: "", workplace: "", jobTitle: "", birth: "", emergency: "", skills: "", photo: "", about: "" },
    settings: { theme: "dark", fs: 15, overtimeEnabled: false, managerPhone: "", location: "موقع العمل", currency: "$", lang: "ar", enabled: {} },
    items: [], habits: [], goals: [], projects: [], workers: [], purchases: [], contacts: [], invoices: [], activeProject: null
  });
  const normalizeData = (source, strict = false) => {
    if (source == null || typeof source !== "object" || Array.isArray(source)) {
      if (strict) throw new Error("بيانات النسخة ليست كائناً صالحاً");
      source = {};
    }
    if (strict) {
      // IDs are embedded in legacy inline event-handler attributes throughout the UI.
      // Reject unsafe imported identifiers before they can be stored or rendered.
      const safeId = /^[A-Za-z0-9_-]{1,80}$/;
      const seen = new Set();
      const validateIds = value => {
        if (!value || typeof value !== "object" || seen.has(value)) return;
        seen.add(value);
        if (Array.isArray(value)) { value.forEach(validateIds); return; }
        for (const [key, child] of Object.entries(value)) {
          if ((key === "id" || key === "aid") && child != null && child !== "") {
            const valid = (typeof child === "string" && safeId.test(child)) || (typeof child === "number" && Number.isSafeInteger(child) && child >= 0);
            if (!valid) throw new Error("معرّف سجل أو مرفق غير آمن في ملف النسخة");
          }
          validateIds(child);
        }
      };
      validateIds(source);
    }
    const defaults = def();
    const normalized = Object.assign({}, defaults, source);
    for (const key of ["profile", "settings"]) {
      const value = source[key];
      if (value != null && (typeof value !== "object" || Array.isArray(value))) {
        if (strict) throw new Error("قسم " + key + " غير صالح");
        normalized[key] = Object.assign({}, defaults[key]);
      } else {
        normalized[key] = Object.assign({}, defaults[key], value || {});
      }
    }
    if (!normalized.settings.enabled || typeof normalized.settings.enabled !== "object" || Array.isArray(normalized.settings.enabled)) {
      normalized.settings.enabled = {};
    }
    for (const key of ["items", "habits", "goals", "projects", "workers", "purchases", "contacts", "invoices"]) {
      if (source[key] != null && !Array.isArray(source[key])) {
        if (strict) throw new Error("قائمة " + key + " غير صالحة");
        normalized[key] = [];
      } else if (!Array.isArray(source[key])) {
        normalized[key] = defaults[key];
      }
    }
    return normalized;
  };
  let data;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    data = normalizeData(saved);
  } catch (e) { data = def(); }
  let lastGoodSerialized = JSON.stringify(data);
  let storageErrorShown = false;
  let restoreLocked = false;
  let restoreWriteDepth = 0;
  const restoreLastGood = () => {
    try {
      const snapshot = JSON.parse(lastGoodSerialized);
      Object.keys(data).forEach(k => delete data[k]);
      Object.assign(data, snapshot);
    } catch (e) { /* keep the in-memory object intact if recovery itself fails */ }
  };
  const reportStorageFailure = () => {
    if (storageErrorShown) return;
    storageErrorShown = true;
    if (typeof toast === "function") toast("تنبيه مهم: لم تُحفظ العملية. بقيت البيانات السابقة كما هي؛ حرّر مساحة ثم أعد المحاولة.");
    if (typeof window !== "undefined" && typeof CustomEvent !== "undefined") {
      window.dispatchEvent(new CustomEvent("rimbook-storage-error"));
    }
  };
  const save = (options = {}) => {
    if (restoreLocked && !options.allowRestoreMutation) {
      if (typeof toast === "function") toast("هناك عملية استعادة جارية؛ انتظر حتى تنتهي قبل تعديل البيانات.");
      restoreLastGood();
      return false;
    }
    let serialized;
    try {
      serialized = JSON.stringify(data);
      localStorage.setItem(KEY, serialized);
      lastGoodSerialized = serialized;
      storageErrorShown = false;
      return true;
    } catch (e) {
      restoreLastGood();
      reportStorageFailure();
      return false;
    }
  };
  const transact = (mutator, options = {}) => {
    if (restoreLocked && !options.allowRestoreMutation) {
      if (typeof toast === "function") toast("هناك عملية استعادة جارية؛ انتظر حتى تنتهي قبل تعديل البيانات.");
      return false;
    }
    try {
      const protectedTypes = new Set(["work", "voice_log", "ledger_note"]);
      const before = options.allowReplace ? null : new Map(
        data.items.filter(row => protectedTypes.has(row.type)).map(row => [String(row.id), JSON.stringify(row)])
      );
      mutator(data);
      if (before) {
        const after = new Map(data.items.filter(row => protectedTypes.has(row.type)).map(row => [String(row.id), JSON.stringify(row)]));
        const allowedDeletes = new Set((options.allowDeleteIds || []).map(String));
        for (const [id, snapshot] of before) {
          if (!after.has(id)) {
            const prior = JSON.parse(snapshot);
            const archived = data.items.some(row => row.type === "voice_archive" && String(row.sourceId) === id);
            if (!(allowedDeletes.has(id) && prior.type === "voice_log" && archived)) {
              restoreLastGood();
              if (typeof toast === "function") toast("حماية السجل: لا يمكن تعديل أو حذف حركة أو ملاحظة أصلية. أضف توضيحاً مستقلاً أو رحّل نسخة أولاً.");
              return false;
            }
          } else if (after.get(id) !== snapshot) {
            restoreLastGood();
            if (typeof toast === "function") toast("حماية السجل: الحركة الأصلية والملاحظة المحفوظة لا تقبلان التعديل.");
            return false;
          }
        }
      }
      return save(options);
    } catch (e) {
      restoreLastGood();
      reportStorageFailure();
      return false;
    }
  };
  return {
    get data() { return data; },
    all: t => data.items.filter(i => i.type === t),
    transact,
    add(o) {
      const row = Object.assign({}, o, { id: o.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)), created: o.created || Date.now() });
      const ok = transact(d => { d.items.push(row); });
      return ok ? row : null;
    },
    patch(id, p) {
      const target = data.items.find(x => String(x.id) === String(id));
      if (target && ["work", "voice_log", "ledger_note"].includes(target.type)) {
        toast("هذا سجل محفوظ لا يقبل التعديل. أضف ملاحظة مستقلة لتوضيح أي خطأ.");
        return false;
      }
      let found = false;
      const ok = transact(d => { const i = d.items.find(x => String(x.id) === String(id)); if (i) { Object.assign(i, p); found = true; } });
      return ok && found;
    },
    remove(id) {
      const target = data.items.find(x => String(x.id) === String(id));
      if (target && ["work", "voice_log", "ledger_note"].includes(target.type)) {
        toast(target.type === "work" ? "لا يمكن حذف حركة مالية من دفتر الحسابات." : "لا يُحذف هذا السجل من المسار العام؛ استخدم إجراء الحذف المؤكد بعد الاحتفاظ بنسخة.");
        return false;
      }
      const before = data.items.length;
      const ok = transact(d => { d.items = d.items.filter(x => String(x.id) !== String(id)); });
      const removed = ok && data.items.length < before;
      if (removed && target && typeof window !== "undefined" && typeof window.cleanupDeletedRecordAttachments === "function") {
        Promise.resolve(window.cleanupDeletedRecordAttachments(target)).then(result => {
          if (result && Array.isArray(result.failed) && result.failed.length && typeof toast === "function")
            toast("حُذف السجل، لكن تعذر تنظيف بعض المرفقات المخزنة. راجع فحص سلامة المرفقات.");
        }).catch(() => {
          if (typeof toast === "function") toast("حُذف السجل، لكن تعذر تنظيف المرفقات. راجع فحص سلامة المرفقات.");
        });
      }
      return removed;
    },
    removeVoiceLog(id, confirmation) {
      const target = data.items.find(x => String(x.id) === String(id) && x.type === "voice_log");
      const archived = data.items.some(x => x.type === "voice_archive" && String(x.sourceId) === String(id));
      if (!target || confirmation !== true || !archived) return false;
      const before = data.items.length;
      const ok = transact(d => { d.items = d.items.filter(x => !(String(x.id) === String(id) && x.type === "voice_log")); }, { allowDeleteIds: [id] });
      const removed = ok && data.items.length < before;
      if (removed && target && typeof window !== "undefined" && typeof window.cleanupDeletedRecordAttachments === "function") {
        Promise.resolve(window.cleanupDeletedRecordAttachments(target)).then(result => {
          if (result && Array.isArray(result.failed) && result.failed.length && typeof toast === "function")
            toast("حُذف السجل، لكن تعذر تنظيف بعض المرفقات المخزنة. راجع فحص سلامة المرفقات.");
        }).catch(() => {
          if (typeof toast === "function") toast("حُذف السجل، لكن تعذر تنظيف المرفقات. راجع فحص سلامة المرفقات.");
        });
      }
      return removed;
    },
    save,
    beginRestore() {
      if (restoreLocked) return false;
      restoreLocked = true;
      return true;
    },
    endRestore() { restoreWriteDepth = 0; restoreLocked = false; },
    isRestoreLocked() { return restoreLocked; },
    isRestoreWriteAllowed() { return restoreLocked && restoreWriteDepth > 0; },
    withRestoreWrite(fn) {
      if (!restoreLocked || typeof fn !== "function") return false;
      restoreWriteDepth++;
      try { return fn(); } finally { restoreWriteDepth--; }
    },
    replace(obj) {
      let replacement;
      try { replacement = normalizeData(obj, true); }
      catch (error) {
        if (typeof toast === "function") toast("تعذر استيراد النسخة: " + (error.message || "بيانات غير صالحة"));
        return false;
      }
      return transact(d => {
        Object.keys(d).forEach(k => delete d[k]);
        Object.assign(d, replacement);
      }, { allowReplace: true, allowRestoreMutation: true });
    },
    async storageStatus() {
      try {
        if (typeof navigator === "undefined" || !navigator.storage || !navigator.storage.estimate) return { supported: false };
        const estimate = await navigator.storage.estimate();
        const usage = Number(estimate.usage) || 0, quota = Number(estimate.quota) || 0;
        const ratio = quota > 0 ? usage / quota : null;
        return { supported: true, usage, quota, ratio, warning: ratio !== null && ratio >= 0.8, persistent: navigator.storage.persisted ? await navigator.storage.persisted() : null };
      } catch (e) { return { supported: false, error: true }; }
    },
    async requestPersistentStorage() {
      try {
        if (typeof navigator === "undefined" || !navigator.storage || !navigator.storage.persist) return false;
        return await navigator.storage.persist();
      } catch (e) { return false; }
    }
  };
})();

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
window.rimbookHandlerArg = value => esc(JSON.stringify(String(value ?? "")));
const iso = d => new Date(d - d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
const fmt = s => String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");

const ROLES = {
  employee: { label: "مدير / إدارة", tip: "أدر أعمالك", tabs: ["home","projects","agenda","tasks","ledger","profile","settings","stats","sync","integrations"] },
  worker: { label: "عامل", tip: "سجّل عملك", tabs: ["home","projects","ledger","tasks","profile","settings","stats","sync","integrations"] }
};
const TABS = { home:["🏠","الرئيسية"], projects:["📁","المشاريع"], agenda:["📅","المفكرة"], tasks:["✅","المهام"], ledger:["💼","العمل"], profile:["👤","الملف"], settings:["⚙️","الإعدادات"], stats:["📊","الإحصاء"], sync:["🔄","نسخ ونقل"], integrations:["🧩","الإضافات"] };

let view = "home", selDay = iso(new Date()), taskFilter = "all", mr = null, chunks = [], recT = 0;

function toast(m){const t=document.createElement("div");t.className="toast";t.textContent=m;document.body.append(t);setTimeout(()=>t.remove(),2600);}
async function checkRimbookStorage() {
  const status = await RB.storageStatus();
  if (!status.supported) return toast("هذا المتصفح لا يتيح فحص مساحة التخزين بالتفصيل.");
  const used = (status.usage / 1048576).toFixed(1), total = (status.quota / 1048576).toFixed(1);
  if (status.warning) toast("تحذير: مساحة التخزين المستخدمة مرتفعة ("+used+" من "+total+" ميغابايت). صدّر نسخة احتياطية وحرّر مساحة.");
  else toast("مساحة التخزين المستخدمة تقريباً "+used+" من "+total+" ميغابايت.");
}
async function requestRimbookPersistence() {
  const ok = await RB.requestPersistentStorage();
  toast(ok ? "وافق المتصفح على طلب حماية بيانات المفكرة من الإزالة التلقائية." : "لم يمنح المتصفح التخزين الدائم. هذا لا يمنع الاستخدام، لكنه لا يضمن بقاء البيانات عند تنظيف مساحة المتصفح.");
}
function workerCanOpenView(target) {
  if (RB.data.profile.role !== "worker") return true;
  if (target === "projectEngineering") return false;
  return ["home","projects","agenda","tasks","ledger","voice","notebook","profile","settings","more","about","stats","sync","integrations","contacts","purchases","invoices","share","ledgers","calculator","calendar","employment","myprojects","diary","business","projectFinance","projectEngineering","materials"].includes(target);
}
/* Ownership scopes. A worker account never needs a worker record:
   - admin: manager records (everything that is not personal)
   - worker: account optionally linked, by the worker's own choice, to a worker record
   - personal: worker account with no link; their records carry scope:"personal" and never mix with admin data */
window.rimbookOwner = (function () {
  const prof = () => (RB.data && RB.data.profile) || {};
  const linked = () => prof().role !== "worker" ? null :
    ((RB.data.workers || []).find(w => String(w.id) === String(prof().workerId || "") && w.active !== false) || null);
  const kind = () => prof().role !== "worker" ? "admin" : (linked() ? "worker" : "personal");
  return {
    kind, linked,
    owns(row) {
      if (!row) return false;
      const k = kind();
      if (k === "admin") return row.scope !== "personal";
      if (k === "worker") return row.scope !== "personal" && String(row.workerId || "") === String(linked().id);
      return row.scope === "personal";
    },
    fields() {
      const k = kind();
      if (k === "worker") return { workerId: linked().id };
      if (k === "personal") return { workerId: null, scope: "personal" };
      return { workerId: null };
    },
    stamp(row) {
      const k = kind();
      if (k === "worker") { row.workerId = linked().id; row.person = linked().name; }
      else if (k === "personal") { row.scope = "personal"; row.workerId = null; }
      return row;
    }
  };
})();
function go(t){
  if (!workerCanOpenView(t)) { toast("هذه الشاشة مخصصة للإدارة وليست متاحة في واجهة العامل."); return; }
  view = t; render(); window.scrollTo(0,0);
}
function normalizeSearchText(value) {
  return String(value ?? "").toLocaleLowerCase("ar")
    .normalize("NFD").replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/\u0640/g, "").replace(/\s+/g, " ").trim();
}
function searchRecordText(value, depth=0) {
  if (depth > 2 || value == null) return "";
  if (["string","number","boolean"].includes(typeof value)) return String(value);
  if (Array.isArray(value)) return value.map(v=>searchRecordText(v,depth+1)).join(" ");
  if (typeof value !== "object") return "";
  return Object.entries(value)
    .filter(([key])=>!/(^id$|created|photo|emergency|password|secret|token)/i.test(key))
    .map(([key,v])=>searchRecordText(v,depth+1)).join(" ");
}
function searchRimbook(raw) {
  const box=$("#searchResults");
  if(!box)return;
  const query=normalizeSearchText(raw);
  if(query.length<2){box.innerHTML="";box.hidden=true;return;}
  const results=[];
  const add=(kind,id,title,subtitle,record,route)=>{
    const hay=normalizeSearchText(searchRecordText(record));
    if(hay.includes(query))results.push({kind,id,title,subtitle,route});
  };
  (RB.data.projects||[]).forEach(p=>add("project",p.id,p.name||"مشروع","مشروع",p,"projects"));
  (RB.data.items||[]).forEach(x=>{
    const type=x.type||"سجل";
    const labels={task:"مهمة",event:"موعد",appointment:"موعد",note:"ملاحظة",work:"سجل عمل",voice_log:"تسجيل صوتي",reminder:"تذكير"};
    const routes={task:"tasks",event:"agenda",appointment:"agenda",reminder:"agenda",note:"notebook",work:"voice",voice_log:"voice"};
    const route=routes[type]||"home";
    const title=x.title||x.name||x.ds||x.body||labels[type]||"سجل";
    const subtitle=[labels[type]||type,x.d||x.date||""].filter(Boolean).join(" · ");
    add(type,x.id,title,subtitle,x,route);
  });
  (RB.data.contacts||[]).forEach(c=>add("contact",c.id,c.name||"جهة اتصال",[c.company,c.phone].filter(Boolean).join(" · "),c,"contacts"));
  (RB.data.invoices||[]).forEach(inv=>add("invoice",inv.id,"فاتورة #"+(inv.number||""),[inv.client,inv.date].filter(Boolean).join(" · "),inv,"invoices"));
  const shown=results.slice(0,20);
  box.innerHTML=shown.length
    ? '<div class="search-heading">نتائج البحث ('+results.length+')</div>'+shown.map(r=>'<button type="button" class="search-hit" onclick="openSearchResult(\''+r.kind+'\',\''+r.route+'\',\''+encodeURIComponent(String(r.id||""))+'\')"><b>'+esc(r.title)+'</b><small>'+esc(r.subtitle||r.kind)+'</small></button>').join("")+(results.length>20?'<p class="muted">أظهرنا أول 20 نتيجة. أضف كلمات أدق لتضييق البحث.</p>':"")
    : '<p class="search-empty">لا توجد نتائج مطابقة. جرّب اسماً أو كلمة أخرى.</p>';
  box.hidden=false;
}
function openSearchResult(kind,route,encodedId) {
  const id=decodeURIComponent(encodedId||"");
  const box=$("#searchResults"),input=$("#quickSearch");
  if(box){box.innerHTML="";box.hidden=true;}
  if(input)input.value="";
  let record=null;
  if(kind==="project")record=(RB.data.projects||[]).find(x=>String(x.id)===id);
  else if(kind==="contact")record=(RB.data.contacts||[]).find(x=>String(x.id)===id);
  else if(kind==="invoice")record=(RB.data.invoices||[]).find(x=>String(x.id)===id);
  else if(kind==="goal")record=(RB.data.goals||[]).find(x=>String(x.id)===id);
  else if(kind==="habit")record=(RB.data.habits||[]).find(x=>String(x.id)===id);
  else record=(RB.data.items||[]).find(x=>String(x.id)===id);
  if(!record)return toast("لم نعثر على السجل؛ ربما تم تغييره أو حذفه.");
  const labels={name:"الاسم",title:"العنوان",body:"التفاصيل",d:"التاريخ",date:"التاريخ",ds:"البيان",k:"نوع الحركة",due:"المستحق",rec:"الدفعة",advance:"السلفة",expense:"المصروف",otHours:"الساعات الإضافية",normalHours:"الساعات العادية",phone:"الهاتف",email:"البريد الإلكتروني",company:"الشركة",address:"العنوان",notes:"ملاحظات",number:"رقم الفاتورة",client:"العميل",paid:"حالة الدفع",budget:"الميزانية"};
  const rows=Object.entries(record).filter(([key,value])=>!/(^id$|created|photo|emergency|password|secret|token)/i.test(key)&&value!==""&&value!=null&&["string","number","boolean"].includes(typeof value)).map(([key,value])=>'<div class="item"><span>'+esc(labels[key]||key)+'</span><b>'+esc(typeof value==="boolean"?(value?"نعم":"لا"):value)+'</b></div>').join("");
  const title=record.name||record.title||record.ds||(kind==="invoice"?"فاتورة":"تفاصيل السجل");
  const dialog=document.createElement("div");
  dialog.id="searchRecordDialog";
  dialog.setAttribute("role","dialog");dialog.setAttribute("aria-modal","true");dialog.setAttribute("aria-label","تفاصيل نتيجة البحث");
  dialog.style.cssText="position:fixed;inset:0;z-index:120;background:#000a;display:flex;align-items:center;justify-content:center;padding:16px";
  dialog.innerHTML='<div class="card" style="width:min(100%,420px);max-height:80vh;overflow:auto;margin:0;background:var(--card)"><div class="row" style="justify-content:space-between"><b>'+esc(title)+'</b><button type="button" onclick="document.getElementById(\'searchRecordDialog\')?.remove()">إغلاق ✕</button></div>'+rows+'<div class="row" style="margin-top:12px"><button class="p" type="button" onclick="document.getElementById(\'searchRecordDialog\')?.remove();openSearchSection(\''+route+'\')">فتح القسم</button></div></div>';
  document.body.append(dialog);
}
function openSearchSection(route) {
  if(route==="contacts"&&typeof contactsScreen==="function")VIEWS.contacts=contactsScreen;
  if(VIEWS[route])go(route);
  else go("home");
}
function searchRimbookKey(event) {
  if(event.key==="Escape"){const box=$("#searchResults");if(box){box.hidden=true;box.innerHTML="";}event.target.value="";}
  if(event.key==="Enter"){const first=$("#searchResults .search-hit");if(first)first.click();}
}
function toggleRimbookTheme() {
  const next = RB.data.settings.theme === "dark" ? "light" : "dark";
  if (!RB.transact(data => { data.settings.theme = next; })) return;
  render();
  toast(next === "dark" ? "تم تفعيل المظهر الداكن" : "تم تفعيل المظهر الفاتح");
}
function render(){
  const d = RB.data;
  if (!workerCanOpenView(view)) view = "home";
  document.body.dataset.theme = d.settings.theme;
  document.body.style.fontSize = d.settings.fs + "px";
  $("#tabs").innerHTML = ROLES[d.profile.role].tabs.map(t=>`<button class="${t===view?"on":""}" onclick="go('${t}')"><span>${TABS[t][0]}</span>${TABS[t][1]}</button>`).join("");
  $("#view").innerHTML = VIEWS[view] ? VIEWS[view]() : "";
  const footer = $("#appFooter");
  if (footer) {
    const hideFooter = view === "about";
    footer.hidden = hideFooter;
    if (hideFooter) footer.style.setProperty("display", "none", "important");
    else footer.style.removeProperty("display");
  }
}

/* ===== المشاريع ===== */
function addProject(){
  const n = $("#pr-n").value.trim(); if(!n) return;
  const ok = RB.transact(d => { d.projects.push({ id: Date.now().toString(36), name: n, color: "#22d3ee", budget: 0 }); });
  if (!ok) return;
  render(); toast("✅ أضيف المشروع");
}
function setActiveProject(pid){ if (!RB.transact(d => { d.activeProject = pid || null; })) return; render(); }
function delProject(pid){
  const project=RB.data.projects.find(p=>String(p.id)===String(pid));
  if(!project)return;
  if(!confirm("أرشفة المشروع؟ ستبقى جميع المهام واليوميات والحسابات والفواتير والمرفقات محفوظة دون حذف.")) return;
  if (!RB.transact(d => {
    const row=d.projects.find(p=>String(p.id)===String(pid));
    if(row){row.status="archived";row.archivedAt=Date.now();}
  })) return;
  render();toast("تمت أرشفة المشروع مع الاحتفاظ بجميع سجلاته");
}

/* ===== الحوسبة الصوتية ===== */
function voiceCapture(){
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast("استخدم Chrome أو Safari.");
  const r = new SR();
  r.lang = "ar-SA"; toast("🎤 تحدث الآن...");
  r.onresult = e => {
    const text = e.results[0][0].transcript;
    if (!RB.add({ type:"note", d:iso(new Date()), title: "", body: text })) return;
    render(); toast("✅ تم الحفظ: " + text);
  };
  r.start();
}

/* ===== الشاشات ===== */
const VIEWS = {};

VIEWS.home = () => {
  const tasks = RB.all("task"), open = tasks.filter(x=>!x.done), done = tasks.length-open.length;
  const projects = Array.isArray(RB.data.projects) ? RB.data.projects : [];
  const notes = RB.all("note");
  const p=RB.data.profile||{};
  const avatar=p.photo?'<img src="'+esc(p.photo)+'" alt="الصورة الشخصية">':'<span aria-hidden="true">👤</span>';
  const name=p.name?esc(p.name):"ملفي الشخصي";
  const today = new Date(); today.setHours(0,0,0,0);
  const dateKey = d => { if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d; const x=new Date(d); return Number.isFinite(x.getTime()) ? [x.getFullYear(),String(x.getMonth()+1).padStart(2,"0"),String(x.getDate()).padStart(2,"0")].join("-") : ""; };
  const todayKey = dateKey(today);
  const events = RB.all("event").concat(RB.all("appointment")).filter(x=>dateKey(x.date||x.d||x.due)===todayKey);
  const active = projects.find(x=>x.id===RB.data.activeProject) || null;
  const progress = tasks.length ? Math.round(done/tasks.length*100) : 0;
  const recent = (RB.data.items||[]).filter(x=>x && !x.done).slice().sort((a,b)=>String(b.updatedAt||b.createdAt||b.date||b.d||"").localeCompare(String(a.updatedAt||a.createdAt||a.date||a.d||""))).slice(0,4);
  const recentHtml = recent.map(x=>`<div class="item"><span>${esc(x.title||x.name||x.body||x.ds||"سجل")}</span><small class="muted">${esc(x.date||x.d||"")}</small></div>`).join("") || '<p class="muted">لا توجد عناصر متابعة مفتوحة.</p>';
  const activeProjectAction = active ? '<button type="button" onclick="go(\'projects\')">عرض المشروع</button>' : '<button type="button" onclick="go(\'projects\')">اختيار مشروع</button>';
  return `<div class="card home-welcome"><button type="button" class="home-profile" onclick="go('profile')" aria-label="فتح الملف الشخصي">${avatar}<span><b>${name}</b><small>${p.name?"الملف الشخصي والإعدادات الشخصية":"أضف اسمك وصورتك وبياناتك"}</small></span><strong>›</strong></button><h2>أهلاً بك ${p.name?esc(p.name):""} 👋</h2><p class=muted>${new Date().toLocaleDateString("ar")}</p><div class="row"><button type="button" onclick="go('profile')">👤 ملفي الشخصي</button><button type="button" onclick="go('settings')">⚙️ إعدادات المفكرة</button></div></div>
  <section class="card home-dashboard" aria-label="ملخص المفكرة الذكي"><b>📊 ملخص اليوم</b><div class="grid3 home-metrics">
    <div class="card"><small class="muted">مهام متبقية</small><h3>${open.length}</h3></div>
    <div class="card"><small class="muted">مواعيد اليوم</small><h3>${events.length}</h3></div>
    <div class="card"><small class="muted">الملاحظات</small><h3>${notes.length}</h3></div>
    <div class="card"><small class="muted">المشاريع</small><h3>${projects.length}</h3></div>
    <div class="card"><small class="muted">مهام مكتملة</small><h3>${done}</h3></div>
    <div class="card"><small class="muted">إنجاز المهام</small><h3>${progress}%</h3></div>
  </div><div class="home-progress"><div class="progress" role="progressbar" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100"><div style="width:${progress}%"></div></div><small class="muted">${done} من ${tasks.length} مهمة مكتملة</small></div>
  <div class="home-active-project"><small class="muted">المشروع النشط</small><b>${active?esc(active.name):"لا يوجد مشروع نشط"}</b>${activeProjectAction}</div></section>
  <section class="card home-quick"><b>⚡ وصول سريع</b><div class="grid2"><button type="button" onclick="go('tasks')">✅ المهام</button><button type="button" onclick="go('notebook')">📝 المفكرة</button><button type="button" onclick="go('calendar')">📅 التقويم</button><button type="button" onclick="go('projects')">📁 المشاريع</button><button type="button" onclick="go('ledger')">💰 الحسابات</button><button type="button" onclick="go('business')">🏢 منصة الأعمال</button><button type="button" onclick="go('more')">☰ باقي الأقسام</button></div></section>
  <section class="card home-followup"><b>🔎 متابعة سريعة</b>${recentHtml}</section>`;
};


/* Phase 3 — Business suite hub. Inspired by global ERP workflows, implemented as original Rimbook UI. */
function rimbookBusinessMetrics(){
  const data=RB.data||{}, items=Array.isArray(data.items)?data.items:[];
  const tasks=items.filter(x=>x&&x.type==="task"), openTasks=tasks.filter(x=>!x.done);
  const projects=(data.projects||[]).filter(x=>!x.archived&&x.status!=="archived");
  const workers=(data.workers||[]).filter(x=>x.active!==false);
  const invoices=Array.isArray(data.invoices)?data.invoices:[];
  const invoiceSummary=invoices.reduce((a,inv)=>{
    try{const v=typeof window.rimbookInvoiceSummary==="function"?window.rimbookInvoiceSummary(inv):null;
      if(v){a.total+=Number(v.total)||0;a.paid+=Number(v.paid)||0;a.remaining+=Number(v.remaining)||0;
        if(v.status!=="paid")a.open++;}
      else if(!inv.paid)a.open++;
    }catch(_){if(!inv.paid)a.open++;}
    return a;
  },{total:0,paid:0,remaining:0,open:0});
  const purchases=Array.isArray(data.purchases)?data.purchases:[];
  const purchaseSummary=purchases.reduce((a,p)=>{
    try{const v=typeof window.rimbookPurchaseAccounting==="function"?window.rimbookPurchaseAccounting(p):null;
      if(v){a.netCost+=Number(v.netCost)||0;a.outstanding+=Number(v.remaining)||0;}
    }catch(_){}
    return a;
  },{netCost:0,outstanding:0});
  const dueTasks=openTasks.filter(t=>t.due&&t.due<=iso(Date.now())).length;
  const ledgers=window.RimbookLedgers;
  const books=ledgers&&typeof ledgers.books==="function"?ledgers.books():[];
  const ledgerGroups={};
  books.forEach(b=>{try{const v=ledgers.summary(b.id);if(!v)return;const cur=String(b.currency||v.currency||data.settings?.currency||"—");ledgerGroups[cur]=(ledgerGroups[cur]||{cash:0,income:0,expense:0,count:0});ledgerGroups[cur].cash+=Number(v.cash)||0;ledgerGroups[cur].income+=Number(v.income)||0;ledgerGroups[cur].expense+=Number(v.expense)||0;ledgerGroups[cur].count+=Number(v.count)||0;}catch(_){}});
  const currency=String(data.settings?.currency||"—");
  return {tasks:tasks.length,openTasks:openTasks.length,doneTasks:tasks.length-openTasks.length,dueTasks,
    projects:projects.length,workers:workers.length,contacts:(data.contacts||[]).length,invoices:invoices.length,
    invoiceSummary,purchases:purchases.length,purchaseSummary,books:books.length,ledgerGroups,currency};
}
function rimbookModuleCard(icon,title,desc,route,tag){
  return `<button type="button" class="business-module" onclick="go('${route}')"><span class="business-module-icon">${icon}</span><span class="business-module-copy"><b>${esc(title)}</b><small>${esc(desc)}</small></span><span class="business-module-arrow">›</span>${tag?`<span class="business-module-tag">${esc(tag)}</span>`:""}</button>`;
}
VIEWS.business=function(){
  const m=rimbookBusinessMetrics();
  const currency=esc(m.currency);
  const ledgerGroups=Object.entries(m.ledgerGroups).map(([cur,v])=>`<div class="business-finance-row"><b>${esc(cur)}</b><span>الرصيد ${v.cash.toLocaleString("ar",{minimumFractionDigits:2,maximumFractionDigits:2})}</span><small>دخل ${v.income.toLocaleString("ar",{minimumFractionDigits:2,maximumFractionDigits:2})} · مصروف ${v.expense.toLocaleString("ar",{minimumFractionDigits:2,maximumFractionDigits:2})}</small></div>`).join("")||`<p class="muted">لا توجد دفاتر مالية بعد. لا تُعرض أرقام افتراضية.</p>`;
  return `<div class="card business-hero"><div class="business-hero-top"><span class="business-kicker">RIMBOOK · BUSINESS SUITE</span><button type="button" onclick="go('home')">الرئيسية</button></div><h2>مركز إدارة الأعمال</h2><p>مساحة موحدة للعمل، الحسابات، المشاريع، العملاء والعمليات. كل مؤشر يعرض البيانات المحفوظة فقط.</p></div>
  <section class="business-kpi-grid" aria-label="مؤشرات الأعمال"><div class="business-kpi"><small>مشاريع نشطة</small><strong>${m.projects}</strong></div><div class="business-kpi"><small>مهام مفتوحة</small><strong>${m.openTasks}</strong></div><div class="business-kpi"><small>عمال نشطون</small><strong>${m.workers}</strong></div><div class="business-kpi"><small>فواتير غير مسددة</small><strong>${m.invoiceSummary.open}</strong></div><div class="business-kpi"><small>جهات اتصال</small><strong>${m.contacts}</strong></div><div class="business-kpi"><small>عمليات شراء</small><strong>${m.purchases}</strong></div></section>
  <section class="card business-alerts"><b>مركز الانتباه</b><div class="business-alert-line ${m.dueTasks?'attention':''}"><span>مهام تجاوزت موعدها أو مستحقة اليوم</span><b>${m.dueTasks}</b><button onclick="go('tasks')">مراجعة</button></div><div class="business-alert-line"><span>فواتير تحتاج متابعة</span><b>${m.invoiceSummary.open}</b><button onclick="go('invoices')">فتح الفواتير</button></div><div class="business-alert-line"><span>مشاريع نشطة</span><b>${m.projects}</b><button onclick="go('projects')">عرض المشاريع</button></div></section>
  <section class="card business-finance"><b>الملخص المالي من الدفاتر</b><p class="muted">الأرصدة مفصولة حسب العملة؛ لا نجمع العملات المختلفة في رقم واحد.</p>${ledgerGroups}<button class="p" type="button" onclick="go('ledgers')">فتح الدفاتر والحسابات</button></section>
  <section class="card"><b>مسارات العمل</b><p class="muted">نُظمت الوظائف في مجموعات، وتُفتح كل وظيفة من مدخل واحد.</p><div class="business-modules">
  <h3>إدارة وتشغيل</h3>${rimbookModuleCard("📁","المشاريع","مراحل، ميزانية، ملفات، ومتابعة","projects")}${rimbookModuleCard("📐","ضبط تكلفة المشاريع","مقارنة الفواتير والمشتريات والميزانية","projectFinance","جديد")}${rimbookModuleCard("🏗️","المتابعة الهندسية","مراحل التنفيذ، الإنجاز، الميزانية والتكلفة الفعلية","projectEngineering","مرحلة 5")}${rimbookModuleCard("📦","المواد والمخزون","استلام وصرف المواد، الأرصدة وحد التنبيه","materials","مرحلة 6")}${rimbookModuleCard("☑️","المهام","توزيع ومتابعة الإنجاز والمواعيد","tasks")}${rimbookModuleCard("👷","الموارد البشرية","العمال، الحضور، الأجور والسلف","employment")}${rimbookModuleCard("🗓️","المفكرة والتقويم","ملاحظات، أحداث، تذكيرات ومواعيد","notebook")}
  <h3>المال والمبيعات</h3>${rimbookModuleCard("🧾","الفواتير","فواتير المشاريع ودفعات العملاء","invoices")}${rimbookModuleCard("🛒","المشتريات","مواد، موردون، دفعات ومبالغ مستحقة","purchases")}${rimbookModuleCard("📚","الدفاتر المالية","حركة نقدية، دخل، مصروف، ذمم وتقارير","ledgers")}${rimbookModuleCard("🧮","الحاسبة","حسابات دقيقة قبل ترحيل أي رقم","calculator")}
  <h3>العلاقات والبيانات</h3>${rimbookModuleCard("👥","جهات الاتصال","عملاء، موردون، بيانات التواصل","contacts")}${rimbookModuleCard("📊","الإحصاءات","مؤشرات وملخصات موجودة","stats")}${rimbookModuleCard("💾","النسخ والاستعادة","نسخ محلي، استيراد وتصدير وحماية البيانات","sync")}${rimbookModuleCard("⚙️","الإعدادات","العملة، المظهر، سياسات العمل، التخزين","settings")}
  </div></section>`;
};
VIEWS.more=VIEWS.business;

VIEWS.projects = () => {
  return `<div class=card><b>➕ مشروع جديد</b><div class=row style="margin-top:6px"><input id=pr-n placeholder="اسم المشروع" style="flex:1"><button class=p onclick="addProject()">إضافة</button></div><div class="row" style="flex-wrap:wrap;margin-top:8px"><button type="button" onclick="go('projectFinance')">📐 ضبط تكلفة المشاريع</button><button type="button" onclick="go('projectEngineering')">🏗️ المتابعة الهندسية</button></div></div>
  <div class=card><b>📁 المشاريع (${RB.data.projects.length})</b>
  ${RB.data.projects.map(p=>`<div class="item" style="border:1px solid var(--bd);border-radius:8px;padding:8px;margin-top:8px">
    <b style="flex:1">${esc(p.name)}</b>
    <button class=p onclick="setActiveProject(${window.rimbookHandlerArg(p.id)})">تفعيل</button>
    <button class=danger onclick="delProject(${window.rimbookHandlerArg(p.id)})">🗑</button>
  </div>`).join("") || '<p class=muted>لا مشاريع بعد</p>'}
  </div>`;
};

VIEWS.tasks = () => {
  const all = RB.all("task");
  return `<div class=card><b>✅ المهام</b>
  <div class=row style="margin-top:8px"><input id=tk-t placeholder="مهمة جديدة" style="flex:1"><button class=p onclick="addTask()">+</button></div>
  ${all.map(x=>`<div class="item ${x.done?"done":""}"><input type=checkbox ${x.done?"checked":""} onchange="RB.patch(${window.rimbookHandlerArg(x.id)},{done:${!x.done}});render()"><span>${esc(x.title)}</span><button onclick="delItem(${window.rimbookHandlerArg(x.id)})">🗑</button></div>`).join("") || '<p class=muted>لا مهام</p>'}
  </div>`;
};
function addTask(){ const v = $("#tk-t").value; if(v && RB.add({type:"task", title:v, done:false})) render(); }
function delItem(id){ RB.remove(id); render(); }

function normalizeProfileDigits(value) {
  return String(value || "").replace(/[٠-٩۰-۹]/g, ch => {
    const a = "٠١٢٣٤٥٦٧٨٩", p = "۰۱۲۳۴۵۶۷۸۹";
    const i = a.indexOf(ch);
    return String(i >= 0 ? i : p.indexOf(ch));
  });
}
function saveProfileField(key, value) {
  const allowed = ["name","role","workerId","phone","email","city","workplace","jobTitle","birth","emergency","skills","about"];
  if (!allowed.includes(key)) return;
  const v = String(value ?? "").trim();
  if (key === "email" && v && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) {
    toast("صيغة البريد الإلكتروني غير صحيحة"); render(); return;
  }
  if (key === "phone" && v) {
    const digits = normalizeProfileDigits(v).replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) {
      toast("تحقق من رقم الهاتف (7 إلى 15 رقماً)"); render(); return;
    }
  }
  if (key === "role" && !["employee","worker"].includes(v)) return;
  if (key === "workerId" && v && !(RB.data.workers || []).some(worker => String(worker.id) === v && worker.active !== false)) {
    toast("ملف العامل المحدد غير موجود أو غير نشط"); render(); return;
  }
  RB.data.profile[key] = key === "phone" ? normalizeProfileDigits(v) : v;
  if (key === "role" && v === "employee") RB.data.profile.workerId = "";
  if (!RB.save()) { toast("تعذر الحفظ: مساحة التخزين في الجهاز ممتلئة"); return; }
  if (key === "role" || key === "workerId") render();
  if (key === "name") { const heading = $("#profile-display-name"); if (heading) heading.textContent = RB.data.profile.name || "الملف الشخصي"; }
  toast("تم حفظ بيانات الملف الشخصي");
}
window.saveProfileForm = function () { if (!RB.save()) return toast("تعذر حفظ الملف الشخصي: تحقق من مساحة التخزين"); render(); toast("تم حفظ جميع بيانات الملف الشخصي"); };
window.clearProfileData = function () {
  if (!confirm("سيتم حذف بيانات الملف الشخصي والصورة وربط العامل فقط. لن تُحذف المشاريع أو سجلات العمل أو الدفعات. هل تريد المتابعة؟")) return;
  const previous = JSON.parse(JSON.stringify(RB.data.profile || {}));
  RB.data.profile = { name:"", role:"employee", phone:"", email:"", city:"", workplace:"", jobTitle:"", birth:"", emergency:"", skills:"", photo:"", about:"", workerId:"" };
  if (!RB.save()) { RB.data.profile = previous; toast("تعذر حذف بيانات الملف الشخصي؛ لم يتغير شيء."); return; }
  render();
  toast("تم حذف بيانات الملف الشخصي وربط العامل فقط.");
};
function removeProfilePhoto() {
  if (!RB.data.profile.photo) return;
  if (!confirm("هل تريد حذف الصورة الشخصية؟")) return;
  const previous = RB.data.profile.photo;
  RB.data.profile.photo = "";
  if (!RB.save()) { RB.data.profile.photo = previous; toast("تعذر حفظ التغيير"); return; }
  render(); toast("تم حذف الصورة الشخصية");
}
function saveProfilePhoto(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    toast("اختر صورة JPG أو PNG أو WebP فقط"); input.value = ""; return;
  }
  if (file.size > 5 * 1024 * 1024) {
    toast("حجم الصورة الأصلية يجب ألا يتجاوز 5 ميغابايت"); input.value = ""; return;
  }
  const reader = new FileReader();
  reader.onerror = () => toast("تعذر قراءة الصورة");
  reader.onload = () => {
    const image = new Image();
    image.onerror = () => toast("الصورة غير صالحة");
    image.onload = () => {
      const max = 512, scale = Math.min(1, max / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return toast("تعذر تجهيز الصورة على هذا الجهاز");
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
      if (dataUrl.length > 420000) return toast("الصورة الناتجة كبيرة؛ اختر صورة أبسط");
      const previous = RB.data.profile.photo;
      RB.data.profile.photo = dataUrl;
      if (!RB.save()) {
        RB.data.profile.photo = previous;
        toast("تعذر حفظ الصورة: مساحة التخزين غير كافية");
        return;
      }
      render(); toast("تم حفظ الصورة الشخصية على هذا الجهاز");
    };
    image.src = reader.result;
  };
  reader.readAsDataURL(file);
}
VIEWS.profile = () => {
  const p = RB.data.profile || {};
  const avatar = p.photo
    ? '<img class="avatar" src="' + esc(p.photo) + '" alt="الصورة الشخصية" style="object-fit:cover">'
    : '<div class="avatar" aria-label="لا توجد صورة">👤</div>';
  const field = (label, key, type, placeholder) =>
    '<label class="muted" for="profile-' + key + '">' + label + '</label>' +
    '<input id="profile-' + key + '" type="' + (type || "text") + '" value="' + esc(p[key] || "") + '" placeholder="' + (placeholder || "") +
    '" onchange="saveProfileField(&quot;' + key + '&quot;,this.value)" style="width:100%;margin:4px 0 12px">';
  return '<div class="card" style="text-align:center">' + avatar +
    '<h2 id="profile-display-name" style="margin:8px 0">' + esc(p.name || "الملف الشخصي") + '</h2>' +
    '<p class="muted">بياناتك محفوظة على هذا الجهاز، ولا تُرسل إلى أي خدمة تلقائياً.</p>' +
    '<label class="p" for="profile-photo" style="display:inline-block;padding:8px 14px;border-radius:10px;cursor:pointer;color:#fff;background:var(--p)">📷 اختيار صورة</label>' +
    '<input id="profile-photo" type="file" accept="image/jpeg,image/png,image/webp" onchange="saveProfilePhoto(this)" style="display:none">' +
    (p.photo ? '<button type="button" class="danger" onclick="removeProfilePhoto()">حذف الصورة</button>' : '') +
    '</div><div class="card"><b>👤 المعلومات الأساسية</b>' +
    field("الاسم الكامل","name","text","اكتب اسمك الكامل") +
    '<label class="muted" for="profile-role">الصفة</label><select id="profile-role" onchange="saveProfileField(\'role\',this.value)" style="width:100%;margin:4px 0 12px">' +
    '<option value="employee" ' + (p.role==="employee"?"selected":"") + '>مدير / إدارة</option>' +
    '<option value="worker" ' + (p.role==="worker"?"selected":"") + '>عامل</option></select>' +
    field("رقم الهاتف","phone","tel","مع رمز الدولة إن أمكن") +
    field("البريد الإلكتروني","email","email","example@email.com") +
    '<p class="muted">إضافة البريد هنا للتواصل والتعريف فقط؛ لا تعني توثيق ملكيته أو ربط حساب Drive.</p>' +
    '</div><div class="card"><b>🏢 العمل والعنوان</b>' +
    field("المدينة أو العنوان","city","text","المدينة / المنطقة") +
    field("جهة العمل أو الشركة","workplace","text","اسم الشركة أو مكان العمل") +
    field("المسمى الوظيفي","jobTitle","text","مثلاً: محاسب، فني، عامل") +
    field("تاريخ الميلاد (اختياري)","birth","date","") +
    '<label class="muted" for="profile-skills">المهارات</label><textarea id="profile-skills" rows="2" style="width:100%;margin:4px 0 12px" onchange="saveProfileField(\'skills\',this.value)">' + esc(p.skills || "") + '</textarea>' +
    '</div><div class="card"><b>📝 نبذة شخصية</b><textarea rows="3" placeholder="اكتب نبذة مختصرة عنك" style="width:100%;margin-top:6px" onchange="saveProfileField(\'about\',this.value)">' + esc(p.about || "") + '</textarea></div>' +
    '<div class="card"><b>🔒 معلومات طوارئ (اختيارية وخاصة)</b><p class="muted">لا تظهر هذه المعلومات في التقارير العامة أو المشاركات.</p><textarea rows="2" placeholder="اسم شخص للتواصل ورقم هاتفه عند الضرورة" style="width:100%;margin-top:6px" onchange="saveProfileField(\'emergency\',this.value)">' + esc(p.emergency || "") + '</textarea></div>' +
    '<div class="card"><b>إدارة بيانات الملف</b><p class="muted">تُحفظ التعديلات على هذا الجهاز. يمكنك حفظها يدوياً أو حذف بيانات الملف الشخصي فقط؛ لن يحذف ذلك سجلات العمل أو الحسابات.</p><div class="row"><button class="p" type="button" onclick="saveProfileForm()">حفظ التغييرات</button><button class="danger" type="button" onclick="clearProfileData()">حذف بيانات الملف الشخصي</button></div></div>';
};

function savePayrollSetting(key, value) {
  if (["dailyRate","otRate","normalHoursPerDay","holidayPayPercent"].includes(key)) {
    if (String(value ?? "").trim() === "") {
      delete RB.data.settings[key];
      if (!RB.save()) return;
      render();
      toast("تم مسح القيمة؛ لن تُستخدم قيمة افتراضية");
      return;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || (key === "holidayPayPercent" && n > 100) || (key === "normalHoursPerDay" && (n === 0 || n > 24))) {
      toast("أدخل قيمة صحيحة");
      render();
      return;
    }
    RB.data.settings[key] = n;
    RB.data.settings.payrollPolicyConfigured = true;
  } else if (key === "overtimeEnabled") {
    RB.data.settings[key] = !!value;
  }
  if (!RB.save()) return;
  toast("تم حفظ إعدادات الأجور");
}
VIEWS.settings = () => {
  const s = RB.data.settings || {};
  const holidayPay = s.holidayPayPercent == null || s.holidayPayPercent === "" ? null : Number(s.holidayPayPercent);
  return `<div class=card><b>⚙️ الإعدادات العامة</b>
  <div class=row><button type="button" onclick="toggleRimbookTheme()">تبديل المظهر</button></div>
  </div>
  <div class=card><b>🛡️ حماية بيانات المفكرة</b>
  <p class=muted>الحفظ محلي على هذا الجهاز. افحص المساحة دورياً، واحتفظ بنسخة احتياطية خارج الجهاز. طلب التخزين الدائم يعتمد على موافقة المتصفح ولا يغني عن النسخ الاحتياطي.</p>
  <div class=row><button onclick="checkRimbookStorage()">فحص مساحة التخزين</button><button onclick="requestRimbookPersistence()">طلب حماية التخزين</button><button onclick="runAttachmentAudit()">فحص سلامة المرفقات</button></div>
  </div>
  <div class=card><b>💼 سياسة الأجور والحسابات</b>
  <p class=muted>يختار صاحب العمل القواعد المناسبة. تُحفظ الإعدادات على هذا الجهاز وتُستخدم في تسجيلات العمل الجديدة.</p>
  <label class=muted>الأجر اليومي</label>
  <input type=number min=0 step=0.01 inputmode=decimal value="${s.dailyRate==null?"":Number(s.dailyRate)||""}" placeholder="أدخل الأجر اليومي" onchange="savePayrollSetting('dailyRate',this.value)" style="width:100%;margin:4px 0 12px">
  <label class=muted>احتساب العطلة</label>
  <select style="width:100%;margin:4px 0 12px" value="${holidayPay??""}" onchange="savePayrollSetting('holidayPayPercent',this.value)">
    <option value="" ${holidayPay===null?"selected":""} disabled>اختر سياسة العطلة</option>
    <option value=0 ${holidayPay===0?"selected":""}>غير مدفوعة</option>
    <option value=50 ${holidayPay===50?"selected":""}>نصف أجر يوم (50%)</option>
    <option value=100 ${holidayPay===100?"selected":""}>أجر يوم كامل (100%)</option>
  </select>
  <label class=muted style="display:flex;align-items:center;gap:8px;margin:4px 0 12px"><input type=checkbox ${s.overtimeEnabled?"checked":""} onchange="savePayrollSetting('overtimeEnabled',this.checked)"> تفعيل سياسة العمل الإضافي</label>
  <label class=muted>عدد ساعات العمل العادية في اليوم</label>
  <input type=number min=1 max=24 step=0.5 value="${s.normalHoursPerDay==null?"":Number(s.normalHoursPerDay)||""}" placeholder="حدد ساعات الدوام" onchange="savePayrollSetting('normalHoursPerDay',this.value)" style="width:100%;margin:4px 0 12px">
  <label class=muted>أجر ساعة العمل الإضافي</label>
  <input type=number min=0 step=0.01 value="${s.otRate==null?"":Number(s.otRate)||""}" placeholder="أدخل أجر الساعة" onchange="savePayrollSetting('otRate',this.value)" style="width:100%;margin:4px 0 12px">
  <p class=muted>ملاحظة: سياسة الساعات الإضافية تُحفظ الآن، ويُفعّل احتسابها تلقائياً عندما يُسجّل عدد ساعات إضافية للحركة. لا تُضاف ساعات أو مبالغ إضافية من تلقاء نفسها.</p>
  <p class=muted>الدفعات تخصم من المستحق، والسلف تخصم من رصيد العامل، أما مصروفات الشركة فتظل منفصلة ولا تخصم من أجر العامل تلقائياً.</p>
  </div>`;
};

VIEWS.stats = () => `<div class=card><b>📊 الإحصاء</b><p class=muted>رسوم بيانية قريباً...</p></div>`;
VIEWS.sync = () => `<div class=card><b>🔄 المزامنة</b><p class=muted>مزامنة قريباً...</p></div>`;
VIEWS.integrations = () => `<div class=card><b>🧩 الإضافات</b><p class=muted>إضافات قريباً...</p></div>`;
VIEWS.agenda = () => `<div class=card><b>📅 المفكرة</b><p class=muted>مواعيد قريباً...</p></div>`;
VIEWS.ledger = () => `<div class=card><b>💼 العمل</b><p class=muted>حسابات قريباً...</p></div>`;

// ==================== التشغيل التلقائي ====================
window.addEventListener('DOMContentLoaded', () => {
  render();
});
