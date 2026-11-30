/* Rimbook full backup — includes local records and IndexedDB attachments.
   One backup format is shared by local export, encrypted export, Google Drive and device transfer. */
(function () {
  "use strict";
  const FORMAT = "rimbook-full-backup";
  const VERSION = 4;
  const SENSITIVE_SETTINGS = ["tgToken", "notionToken", "dropboxToken", "openaiKey", "fbApiKey"];
  const fileDate = () => iso(new Date());

  function preserveLocalIntegrationSecrets(appData) {
    if (!appData.settings || typeof appData.settings !== "object" || Array.isArray(appData.settings)) {
      appData.settings = {};
    }
    const localSettings = RB.data.settings || {};
    for (const key of SENSITIVE_SETTINGS) {
      delete appData.settings[key];
      if (typeof localSettings[key] === "string" && localSettings[key]) {
        appData.settings[key] = localSettings[key];
      }
    }
    return appData;
  }
  const toastError = message => toast("تعذر إكمال النسخ الاحتياطي: " + message);
  function snapshotTables(appData) {
    const tables = {};
    for (const key of Object.keys(appData || {})) {
      if (Array.isArray(appData[key])) tables[key] = JSON.parse(JSON.stringify(appData[key]));
    }
    return tables;
  }
  function checksumText(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }
  function checksumTables(tables) { return checksumText(JSON.stringify(tables)); }
  function tablesMatchAppData(tables, appData) {
    if (!tables || typeof tables !== "object" || Array.isArray(tables)) return false;
    for (const key of Object.keys(tables)) {
      if (!Array.isArray(tables[key]) || !Array.isArray(appData[key]) || JSON.stringify(tables[key]) !== JSON.stringify(appData[key])) return false;
    }
    for (const key of Object.keys(appData)) if (Array.isArray(appData[key]) && !(key in tables)) return false;
    return true;
  }

  const TABLE_LABELS = {items:"الملاحظات",projects:"المشاريع",workers:"العاملون",purchases:"المشتريات",habits:"العادات",goals:"الأهداف",contacts:"جهات الاتصال",invoices:"الفواتير",events:"المواعيد",tasks:"المهام",work:"حركات العمل",materials:"المواد",movements:"حركات المخزون",receipts:"المقبوضات",expenses:"المصروفات"};
  const FIELD_LABELS = {id:"رقم السجل",name:"الاسم",title:"العنوان",d:"التاريخ",date:"التاريخ",created:"تاريخ الإنشاء",project:"المشروع",projectId:"رقم المشروع",description:"البيان",ds:"البيان",k:"النوع",status:"الحالة",amount:"المبلغ",total:"الإجمالي",tax:"الضريبة",discount:"الخصم",currency:"العملة",due:"المستحق",rec:"الواصل",paid:"المدفوع",remaining:"المتبقي",quantity:"الكمية",qty:"الكمية",price:"السعر",cost:"التكلفة",unit:"الوحدة",notes:"ملاحظات",phone:"الهاتف",email:"البريد الإلكتروني",address:"العنوان",worker:"العامل",customer:"العميل",supplier:"المورد",type:"النوع",time:"الوقت",start:"تاريخ البداية",end:"تاريخ النهاية",budget:"الميزانية",progress:"نسبة الإنجاز",category:"التصنيف",priority:"الأولوية",completed:"مكتمل",paymentMethod:"طريقة الدفع",reference:"المرجع",workerDue:"الأجر المستحق",workerPaid:"المبلغ المدفوع",workerAdvance:"السلفة",ot:"العمل الإضافي",expense:"المصروف",isReversal:"قيد عكسي",reversalOf:"مرجع القيد الأصلي",reversedBy:"تم عكسه بواسطة",correctionReason:"سبب التصحيح",invoiceNumber:"رقم الفاتورة",projectName:"اسم المشروع",workerName:"اسم العامل",company:"الشركة",location:"الموقع",costCenter:"مركز التكلفة",itemName:"اسم المادة",materialId:"رقم المادة",movementType:"نوع الحركة",stock:"الرصيد المخزني",minStock:"حد المخزون",totalPaid:"إجمالي المدفوع",totalDue:"إجمالي المستحق",amountPaid:"المبلغ المدفوع",balance:"الرصيد"};
  const xEsc = v => Array.from(String(v == null ? "" : v)).filter(ch => { const cp=ch.codePointAt(0); return cp===9||cp===10||cp===13||cp>=0x20; }).join("").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\"/g,"&quot;").replace(/\'/g,"&apos;");
  function xCol(i){let s="";for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s;}
  const OMIT_EXCEL_FIELD = key => SENSITIVE_SETTINGS.includes(key) || /(token|api.?key|secret|password|credential|private.?key|photo|image.?data|base64)/i.test(String(key));
  function xVal(v){
    if(v==null)return "";
    if(typeof v==="boolean")return v?"نعم":"لا";
    if(typeof v!=="object")return v;
    const sanitize=value=>{
      if(Array.isArray(value))return value.map(sanitize);
      if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).filter(([k])=>!OMIT_EXCEL_FIELD(k)).map(([k,val])=>[k,sanitize(val)]));
      return value;
    };
    return JSON.stringify(sanitize(v),null,2);
  }
  function xRows(records){
    if(!Array.isArray(records)||!records.length)return [["لا توجد سجلات"]];
    const obj=records.map(r=>r&&typeof r==="object"&&!Array.isArray(r)?r:{value:r});
    const keys=[];
    obj.forEach(r=>Object.keys(r).filter(k=>!OMIT_EXCEL_FIELD(k)).forEach(k=>{if(!keys.includes(k))keys.push(k);}));
    return [[...keys.map(k=>FIELD_LABELS[k]||k)],...obj.map(r=>keys.map(k=>xVal(r[k])))];
  }
  function xCell(v,ref,header){
    if(v==null||v==="")return '<c r="'+ref+'"'+(header?' s="1"':'')+'/>';
    if(typeof v==="number"&&Number.isFinite(v))return '<c r="'+ref+'"'+(header?' s="1"':'')+'><v>'+v+'</v></c>';
    if(typeof v==="boolean")v=v?"نعم":"لا";
    if(typeof v==="object")v=JSON.stringify(v,null,2);
    v=String(v);
    return '<c r="'+ref+'" t="inlineStr"'+(header?' s="1"':'')+'><is><t'+(/^\s|\s$|\n/.test(v)?' xml:space="preserve"':'')+'>'+xEsc(v)+'</t></is></c>';
  }
  function xSheet(rows){
    const safe=rows.slice(0,1048576),cols=Math.max(1,...safe.map(r=>Math.min(16384,r.length))),lastCol=xCol(cols-1),lastRow=Math.max(1,safe.length);
    const filter=safe.length>1?'<autoFilter ref="A1:'+lastCol+lastRow+'"/>':'';
    return '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>'+safe.map((r,ri)=>'<row r="'+(ri+1)+'">'+r.slice(0,16384).map((v,ci)=>xCell(v,xCol(ci)+(ri+1),ri===0)).join("")+'</row>').join("")+'</sheetData>'+filter+'</worksheet>';
  }
  function xName(raw,used){
    let base=String(raw||"جدول").replace(/[\\/?*:[\]]/g,"-").slice(0,31)||"جدول",n=2,name=base;
    while(used.has(name)){let suffix=" ("+(n++)+")";name=base.slice(0,31-suffix.length)+suffix;}
    used.add(name);return name;
  }
  function xNested(value,path,sheets,used,depth=0){
    if(!value||typeof value!=="object"||depth>6)return;
    if(Array.isArray(value)){
      sheets.push({name:xName(path,used),rows:xRows(value)});
      value.forEach(row=>{
        if(!row||typeof row!=="object")return;
        Object.keys(row).filter(k=>!OMIT_EXCEL_FIELD(k)).forEach(k=>{
          if(row[k]&&typeof row[k]==="object")xNested(row[k],path+" – "+(FIELD_LABELS[k]||k),sheets,used,depth+1);
        });
      });
      return;
    }
    Object.keys(value).filter(k=>!OMIT_EXCEL_FIELD(k)).forEach(k=>{
      if(value[k]&&typeof value[k]==="object")xNested(value[k],path+" – "+(FIELD_LABELS[k]||k),sheets,used,depth+1);
    });
  }
  function xZip(sheets){const enc=new TextEncoder(),files=[],types=['<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'];sheets.forEach((_,i)=>types.push('<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'));const wb=sheets.map((s,i)=>'<sheet name="'+xEsc(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("");const rel=sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join("");files.push({name:"[Content_Types].xml",data:enc.encode('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+types.join("")+'</Types>')},{name:"_rels/.rels",data:enc.encode('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')},{name:"xl/workbook.xml",data:enc.encode('<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+wb+'</sheets></workbook>')},{name:"xl/_rels/workbook.xml.rels",data:enc.encode('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rel+'<Relationship Id="rId'+(sheets.length+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')},{name:"xl/styles.xml",data:enc.encode('<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')});sheets.forEach((s,i)=>files.push({name:"xl/worksheets/sheet"+(i+1)+".xml",data:enc.encode(xSheet(s.rows))}));return buildStoredZip(files);}
  window.backupTablesExcel=function(){
    try{
      const data=JSON.parse(JSON.stringify(RB.data||{})),sheets=[],used=new Set();
      const overview=[["معلومات النسخة"],["تاريخ الإنشاء",new Date().toLocaleString("ar")],["المحتوى","جداول بيانات المستخدم فقط؛ لا تتضمن ملفات التطبيق"],["الغرض","نسخة مقروءة في Excel. الاستعادة الكاملة داخل Rimbook عبر ملف النسخة الكاملة."]];
      Object.keys(data).forEach(k=>{
        if(!Array.isArray(data[k]))return;
        const label=TABLE_LABELS[k]||k;
        sheets.push({name:xName(label,used),rows:xRows(data[k])});
        overview.push([label,data[k].length+" سجل"]);
        data[k].forEach(row=>{if(row&&typeof row==="object")Object.keys(row).filter(key=>!OMIT_EXCEL_FIELD(key)).forEach(key=>{if(row[key]&&typeof row[key]==="object")xNested(row[key],label+" – "+(FIELD_LABELS[key]||key),sheets,used);} );      });
      });
      ["profile","settings"].forEach(k=>{
        if(!data[k]||typeof data[k]!=="object"||Array.isArray(data[k]))return;
        const entries=Object.entries(data[k]).filter(([key])=>!OMIT_EXCEL_FIELD(key)).map(([key,value])=>[FIELD_LABELS[key]||key,xVal(value)]);
        if(!entries.length)return;
        const label=k==="profile"?"الملف الشخصي":"الإعدادات";
        sheets.push({name:xName(label,used),rows:[["البيان","القيمة"],...entries]});
        overview.push([label,entries.length+" بيان"]);
      });
      if(window.RimbookBackupAll&&typeof window.RimbookBackupAll.build==="function"){
        const bundle=window.RimbookBackupAll.build();
        Object.keys(bundle.modules||{}).forEach(k=>{
          const envelope=bundle.modules[k],label=(window.RimbookData&&window.RimbookData[k]&&window.RimbookData[k].label)||k;
          if(envelope&&envelope.store&&typeof envelope.store==="object")xNested(envelope.store,label,sheets,used);
        });
      }
      sheets.unshift({name:xName("معلومات النسخة",used),rows:overview});
      const blob=new Blob([xZip(sheets)],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
      const name="Rimbook-Tables-Backup-"+fileDate()+".xlsx";
      const file=typeof File==="function"?new File([blob],name,{type:blob.type}):null;
      if(file&&navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){
        navigator.share({files:[file],title:"Rimbook — جداول Excel",text:"جداول Rimbook قابلة للقراءة والتعديل."}).catch(e=>{if(!e||e.name!=="AbortError")dl(name,blob,blob.type);});
      }else dl(name,blob,blob.type);
      toast("تم تجهيز جداول Excel. اختر Drive أو تطبيق تخزين من نافذة المشاركة، أو احفظ الملف محلياً.");
    }catch(e){toastError(e.message||"تعذر تصدير جداول Excel");}
  };

  function bytesToBase64(bytes) {
    let binary = "";
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
      binary += String.fromCharCode(...bytes.subarray(i, i + step));
    }
    return btoa(binary);
  }
  function walkAttachmentRefs(value, visit) {
    if (!value || typeof value !== "object") return;
    if (!Array.isArray(value) && typeof value.aid === "string") visit(value);
    if (Array.isArray(value)) value.forEach(child => walkAttachmentRefs(child, visit));
    else Object.values(value).forEach(child => walkAttachmentRefs(child, visit));
  }

  function base64ToBlob(base64, type) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: type || "application/octet-stream" });
  }

  window.collectRimbookBackup = async function (options = {}) {
    if (typeof ATT_DB === "undefined") throw new Error("قاعدة المرفقات غير متاحة");
    const appData = JSON.parse(JSON.stringify(RB.data));
    for (const key of SENSITIVE_SETTINGS) delete appData.settings[key];
    let modules = null;
    if (window.RimbookBackupAll && typeof window.RimbookBackupAll.build === "function") {
      modules = window.RimbookBackupAll.build();
      const moduleCheck = window.RimbookBackupAll.verify(modules);
      if (!moduleCheck || !moduleCheck.ok) throw new Error(moduleCheck && moduleCheck.error || "تعذر جمع دفاتر الوحدات");
    }
    const refs = new Map();
    walkAttachmentRefs(appData.items || [], att => {
      if (att && att.aid) refs.set(String(att.aid), att);
    });
    const attachments = [];
    const maxTotalAttachmentBytes = Number.isFinite(Number(options.maxTotalAttachmentBytes))
      ? Math.max(0, Number(options.maxTotalAttachmentBytes)) : 512 * 1024 * 1024;
    const maxAttachmentBytes = Number.isFinite(Number(options.maxAttachmentBytes))
      ? Math.max(0, Number(options.maxAttachmentBytes)) : 256 * 1024 * 1024;
    let totalAttachmentBytes = 0;
    for (const [aid, meta] of refs) {
      const stored = await ATT_DB.get(aid);
      if (!stored || !stored.blob) throw new Error("المرفق غير موجود: " + (meta.name || aid));
      const attachmentSize = Number(stored.blob.size) || 0;
      if (attachmentSize > maxAttachmentBytes) {
        throw new Error("المرفق أكبر من الحد الآمن للنسخ: " + (meta.name || aid));
      }
      totalAttachmentBytes += attachmentSize;
      if (totalAttachmentBytes > maxTotalAttachmentBytes) {
        throw new Error("حجم المرفقات يتجاوز الحد الآمن للنسخ");
      }
      const bytes = new Uint8Array(await stored.blob.arrayBuffer());
      const base64 = bytesToBase64(bytes);
      attachments.push({
        aid, name: stored.name || meta.name || aid,
        type: stored.type || meta.type || "application/octet-stream",
        size: bytes.byteLength, base64, checksum: checksumText(base64)
      });
    }
    const tables = snapshotTables(appData);
    return {
      format: FORMAT, version: VERSION, createdAt: new Date().toISOString(),
      appData, appDataChecksum: checksumTables(appData), tables, tableChecksum: checksumTables(tables), modules, attachments
    };
  };

  function validateFullBackupPayload(payload) {
    if (!payload || payload.format !== FORMAT || !Number.isInteger(payload.version) ||
        payload.version < 1 || payload.version > VERSION ||
        !payload.appData || typeof payload.appData !== "object" ||
        !Array.isArray(payload.appData.items) || !Array.isArray(payload.attachments)) {
      throw new Error("بنية ملف النسخة غير صالحة أو إصدارها غير مدعوم");
    }
    if (payload.version >= 2) {
      if (!payload.modules || !window.RimbookBackupAll) throw new Error("النسخة الشاملة تحتوي وحدات غير مدعومة في هذا الإصدار");
      const moduleCheck = window.RimbookBackupAll.verify(payload.modules);
      if (!moduleCheck || !moduleCheck.ok) throw new Error(moduleCheck && moduleCheck.error || "فشل التحقق من دفاتر النسخة");
    }
    if (payload.version >= 3) {
      if (!tablesMatchAppData(payload.tables, payload.appData) || checksumTables(payload.tables) !== payload.tableChecksum) {
        throw new Error("جدول بيانات النسخة لا يطابق بيانات التطبيق أو فشل فحص سلامته");
      }
    }
    if (payload.version >= 4 && checksumTables(payload.appData) !== payload.appDataChecksum) {
      throw new Error("فشل فحص سلامة بيانات التطبيق وإعداداته");
    }
    const referenced = new Set();
    for (const row of payload.appData.items) {
      if (!row || typeof row !== "object") throw new Error("سجل غير صالح داخل النسخة");
      if (row.attachments != null && !Array.isArray(row.attachments)) {
        throw new Error("قائمة مرفقات أحد السجلات غير صالحة");
      }
    }
    walkAttachmentRefs(payload.appData.items, ref => {
      if (typeof ref.aid !== "string" || !ref.aid.trim()) {
        throw new Error("مرجع مرفق غير صالح داخل بيانات التطبيق");
      }
      referenced.add(ref.aid);
    });
    for (const row of payload.appData.items) {
      for (const ref of row.attachments || []) {
        if (!ref || typeof ref.aid !== "string" || !ref.aid.trim()) {
          throw new Error("مرجع مرفق غير صالح داخل بيانات التطبيق");
        }
      }
    }
    if (payload.attachments.length > 10000) throw new Error("عدد المرفقات في النسخة يتجاوز الحد الآمن");
    const seen = new Set();
    const maxAttachmentSize = 256 * 1024 * 1024;
    const maxTotalAttachmentSize = 512 * 1024 * 1024;
    let totalAttachmentSize = 0;
    const prepared = payload.attachments.map(item => {
      if (!item || typeof item.aid !== "string" || !item.aid.trim() ||
          typeof item.base64 !== "string" ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(item.base64) ||
          !Number.isSafeInteger(item.size) || item.size < 0 ||
          item.size > maxAttachmentSize ||
          item.base64.length > Math.ceil(maxAttachmentSize / 3) * 4 + 4 ||
          seen.has(item.aid)) {
        throw new Error("بيانات مرفق غير صالحة أو مكررة أو أكبر من الحد المسموح");
      }
      totalAttachmentSize += item.size;
      if (totalAttachmentSize > maxTotalAttachmentSize) throw new Error("الحجم الإجمالي للمرفقات يتجاوز الحد الآمن");
      seen.add(item.aid);
      const blob = base64ToBlob(item.base64, item.type);
      if (payload.version >= 4 && (typeof item.checksum !== "string" || checksumText(item.base64) !== item.checksum)) {
        throw new Error("فشل فحص سلامة المرفق: " + (item.name || item.aid));
      }
      if (item.size !== blob.size) {
        throw new Error("حجم المرفق لا يطابق بيانات النسخة: " + (item.name || item.aid));
      }
      return { aid:item.aid, name:item.name || item.aid, type:item.type || blob.type, size:blob.size, blob };
    });
    if (seen.size !== referenced.size || [...referenced].some(aid => !seen.has(aid))) {
      throw new Error("النسخة لا تحتوي جميع المرفقات المشار إليها في السجلات");
    }
    return prepared;
  }

  async function restoreFullBackupPayload(payload) {
    if (typeof ATT_DB === "undefined" || !ATT_DB) throw new Error("قاعدة المرفقات غير متاحة");
    const prepared = validateFullBackupPayload(payload);
    if (!RB || typeof RB.beginRestore !== "function" || typeof RB.endRestore !== "function") {
      throw new Error("حماية الاستعادة غير متاحة في هذا الإصدار");
    }
    if (!RB.beginRestore()) throw new Error("توجد عملية استعادة أخرى قيد التنفيذ؛ انتظر حتى تنتهي");
    try {
      const previous = new Map();
      for (const item of prepared) previous.set(item.aid, await ATT_DB.get(item.aid));
      const previousApp = JSON.stringify(RB.data);
      const moduleSnapshots = {};
      const moduleNames = payload.version >= 2 ? Object.keys(payload.modules.modules || {}) : [];
      if (moduleNames.length) {
        for (const name of moduleNames) {
          const api = window.RimbookData && window.RimbookData[name];
          if (!api || typeof api.snapshot !== "function" || typeof api.restore !== "function") throw new Error("تعذر تجهيز التراجع عن قسم: " + name);
          moduleSnapshots[name] = api.snapshot();
        }
      }
      const written = [], imported = [];
      try {
        for (const item of prepared) {
          // Mark the item before attempting the write: an IndexedDB write may mutate
          // partially and then reject, so rollback must include the current item too.
          written.push(item.aid);
          await ATT_DB.put(item.aid, { name:item.name, type:item.type, size:item.size, blob:item.blob });
        }
        if (moduleNames.length) {
          for (const name of moduleNames) {
            const api = window.RimbookData[name];
            const result = RB.withRestoreWrite(() => api.import(payload.modules.modules[name], "replace"));
            if (!result || !result.ok) throw new Error((api.label || name) + ": " + (result && result.error || "تعذر استعادة القسم"));
            imported.push(name);
          }
        }
        const restoredData = preserveLocalIntegrationSecrets(JSON.parse(JSON.stringify(payload.appData)));
        if (payload.version >= 3) Object.keys(payload.tables).forEach(key => { restoredData[key] = JSON.parse(JSON.stringify(payload.tables[key])); });
        if (!RB.replace(restoredData)) throw new Error("تعذر استبدال بيانات التطبيق");
      } catch (error) {
        const rollbackErrors = [];
        if (imported.length || moduleNames.length) {
          for (const name of moduleNames.slice().reverse()) {
            try {
              const api = window.RimbookData[name];
              const result = RB.withRestoreWrite(() => api.restore(moduleSnapshots[name]));
              if (!result || !result.ok) rollbackErrors.push(name);
            } catch (_) { rollbackErrors.push(name); }
          }
        }
        try { if (!RB.replace(JSON.parse(previousApp))) rollbackErrors.push("بيانات التطبيق"); } catch (_) { rollbackErrors.push("بيانات التطبيق"); }
        for (const aid of written.reverse()) {
          try {
            const old = previous.get(aid);
            if (old) await ATT_DB.put(aid, old);
            else await ATT_DB.del(aid);
          } catch (_) { rollbackErrors.push("مرفق " + aid); }
        }
        if (rollbackErrors.length) throw new Error("فشلت الاستعادة وتمت محاولة التراجع، لكن تعذر إعادة بعض الأقسام: " + rollbackErrors.join("، "));
        throw error;
      }
      render();
      return { legacy:false, attachments:prepared.length, modules:moduleNames.length };
    } finally {
      RB.endRestore();
    }
  }

  window.restoreRimbookBackup = async function (payload) {
    if (payload && payload.format === FORMAT) return restoreFullBackupPayload(payload);
    // Backward compatibility: accept all previous JSON backups.
    if (payload && Array.isArray(payload.items)) {
      if (!RB || typeof RB.beginRestore !== "function" || typeof RB.endRestore !== "function") throw new Error("حماية الاستعادة غير متاحة في هذا الإصدار");
      if (!RB.beginRestore()) throw new Error("توجد عملية استعادة أخرى قيد التنفيذ؛ انتظر حتى تنتهي");
      try {
        const restoredData = preserveLocalIntegrationSecrets(JSON.parse(JSON.stringify(payload)));
        if (!RB.replace(restoredData)) throw new Error("تعذر استعادة النسخة القديمة");
        render();
        return { legacy: true, attachments: 0 };
      } finally { RB.endRestore(); }
    }
    throw new Error("ملف النسخة غير معروف أو تالف");
  };

  window.backupLocal = async function () {
    try {
      if (!confirm("سيُنشأ ملف نسخة كاملة غير مشفّر. يحتوي على بياناتك ومرفقاتك؛ لا ترسله إلى جهة غير موثوقة. يمكنك اختيار Drive أو أي تطبيق تخزين من نافذة المشاركة. متابعة؟")) return;
      const payload = await collectRimbookBackup();
      const content = JSON.stringify(payload);
      const name = "rimbook-full-backup-" + fileDate() + ".json";
      const blob = new Blob([content], { type: "application/json" });
      const file = typeof File === "function" ? new File([blob], name, { type: "application/json" }) : null;
      if (file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: "Rimbook — نسخة احتياطية كاملة", text: "احفظ هذه النسخة في مكان آمن." }); }
        catch (shareError) { if (shareError && shareError.name === "AbortError") return; dl(name, blob, "application/json"); }
      } else dl(name, blob, "application/json");
      toast("تم تجهيز النسخة الكاملة. اختر مكان حفظها في نافذة المشاركة، أو احفظ الملف الذي تم تنزيله.");
    } catch (e) { toastError(e.message || "خطأ غير معروف"); }
  };

  window.restoreLocal = async function (input) {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      if (!confirm("ستُستبدل بيانات المفكرة الحالية بمحتويات النسخة. هل تريد المتابعة؟")) return;
      const result = await restoreRimbookBackup(payload);
      toast(result.legacy ? "تمت استعادة النسخة القديمة؛ المرفقات غير مشمولة فيها." : "تمت استعادة البيانات و" + result.attachments + " مرفقاً.");
    } catch (e) { toastError(e.message || "ملف غير صالح"); }
    finally { input.value = ""; }
  };

  window.backupEncrypted = async function () {
    const pass = prompt("أنشئ عبارة مرور قوية من 12 محرفاً على الأقل. احتفظ بها؛ لا يمكن استعادتها.");
    if (!pass || pass.length < 12) return toast("عبارة المرور يجب أن تكون 12 محرفاً على الأقل");
    try {
      const payload = await collectRimbookBackup();
      const encrypted = await encryptData(payload, pass);
      const blob = new Blob([encrypted], { type: "application/octet-stream" });
      const file = new File([blob], "rimbook-encrypted-" + fileDate() + ".rbe", { type: "application/octet-stream" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: "Rimbook encrypted backup", text: "احفظ النسخة المشفرة في مكان آمن." }); }
        catch (shareError) { if (shareError && shareError.name === "AbortError") return; dl(file.name, blob, "application/octet-stream"); }
      } else dl(file.name, blob, "application/octet-stream");
      toast("تم إنشاء نسخة مشفرة تشمل المرفقات. اختر مكان حفظها أو احفظ الملف الذي تم تنزيله.");
    } catch (e) { toastError(e.message || "فشل التشفير"); }
  };

  window.restoreEncrypted = async function (input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const pass = prompt("كلمة سر فك التشفير:");
    if (!pass) return;
    try {
      const payload = await decryptData(new Uint8Array(await file.arrayBuffer()), pass);
      if (!confirm("ستُستبدل بيانات المفكرة الحالية بمحتويات النسخة المشفرة. هل تريد المتابعة؟")) return;
      const result = await restoreRimbookBackup(payload);
      toast(result.legacy ? "تمت استعادة النسخة المشفرة القديمة." : "تم فك التشفير واستعادة البيانات والمرفقات.");
    } catch (e) { toast("فشل فك التشفير أو استعادة النسخة: تحقق من كلمة السر وسلامة الملف."); }
    finally { input.value = ""; }
  };

  // Google Drive actions are provided by google-workspace.js; the legacy plaintext uploader was removed.

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc ^= bytes[i];
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  function concatBytes(parts) {
    const length = parts.reduce((sum, part) => sum + part.length, 0);
    const out = new Uint8Array(length);
    let offset = 0;
    for (const part of parts) { out.set(part, offset); offset += part.length; }
    return out;
  }
  function u16(value) { return new Uint8Array([value & 255, (value >>> 8) & 255]); }
  function u32(value) { return new Uint8Array([value & 255, (value >>> 8) & 255, (value >>> 16) & 255, (value >>> 24) & 255]); }
  function buildStoredZip(files) {
    const encoder = new TextEncoder(), local = [], central = [];
    let offset = 0;
    for (const file of files) {
      const name = encoder.encode(file.name), data = file.data;
      const crc = crc32(data), size = data.length, flags = 0x0800;
      const header = concatBytes([
        u32(0x04034b50),u16(20),u16(flags),u16(0),u16(0),u16(0),
        u32(crc),u32(size),u32(size),u16(name.length),u16(0),name
      ]);
      local.push(header, data);
      const directory = concatBytes([
        u32(0x02014b50),u16(20),u16(20),u16(flags),u16(0),u16(0),u16(0),
        u32(crc),u32(size),u32(size),u16(name.length),u16(0),u16(0),
        u16(0),u16(0),u32(0),u32(offset),name
      ]);
      central.push(directory);
      offset += header.length + data.length;
    }
    const centralBytes = concatBytes(central), localBytes = concatBytes(local);
    const end = concatBytes([
      u32(0x06054b50),u16(0),u16(0),u16(files.length),u16(files.length),
      u32(centralBytes.length),u32(localBytes.length),u16(0)
    ]);
    return concatBytes([localBytes, centralBytes, end]);
  }
  async function inflateRawZipEntry(bytes) {
    if (typeof DecompressionStream !== "function" || typeof Blob !== "function" || typeof Response !== "function") {
      throw new Error("هذا المتصفح لا يدعم فك ضغط ZIP من نوع DEFLATE؛ استخدم نسخة Rimbook غير المضغوطة أو حدّث المتصفح");
    }
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch (error) {
      throw new Error("تعذر فك ضغط أحد ملفات ZIP بطريقة DEFLATE: " + (error.message || "تنسيق غير مدعوم"));
    }
  }

  async function parseStoredZip(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length < 22) throw new Error("ملف ZIP قصير أو غير صالح");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const decoder = new TextDecoder();
    const files = new Map();
    const maxEntrySize = 256 * 1024 * 1024;
    const maxTotalSize = 512 * 1024 * 1024;
    const searchFrom = Math.max(0, bytes.length - 22 - 0xffff);
    let endOffset = -1;
    for (let i = bytes.length - 22; i >= searchFrom; i--) {
      if (view.getUint32(i, true) !== 0x06054b50) continue;
      const commentLength = view.getUint16(i + 20, true);
      if (i + 22 + commentLength === bytes.length) { endOffset = i; break; }
    }
    if (endOffset < 0) throw new Error("لم نعثر على نهاية ملف ZIP أو أن الملف تالف");
    const disk = view.getUint16(endOffset + 4, true);
    const centralDisk = view.getUint16(endOffset + 6, true);
    const diskEntries = view.getUint16(endOffset + 8, true);
    const entryCount = view.getUint16(endOffset + 10, true);
    const centralSize = view.getUint32(endOffset + 12, true);
    const centralOffset = view.getUint32(endOffset + 16, true);
    if (disk || centralDisk || diskEntries !== entryCount || entryCount === 0xffff ||
        centralSize === 0xffffffff || centralOffset === 0xffffffff) {
      throw new Error("ملفات ZIP متعددة الأجزاء أو ZIP64 أو المشفرة غير مدعومة حالياً");
    }
    if (centralOffset + centralSize > endOffset || centralOffset + centralSize > bytes.length) {
      throw new Error("فهرس ملفات ZIP خارج حدود الملف");
    }
    let offset = centralOffset, totalSize = 0;
    const localRanges = [];
    for (let index = 0; index < entryCount; index++) {
      if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) {
        throw new Error("فهرس ZIP الداخلي غير صالح");
      }
      const flags = view.getUint16(offset + 8, true);
      const method = view.getUint16(offset + 10, true);
      const expectedCrc = view.getUint32(offset + 16, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const size = view.getUint32(offset + 24, true);
      const nameLength = view.getUint16(offset + 28, true);
      const extraLength = view.getUint16(offset + 30, true);
      const commentLength = view.getUint16(offset + 32, true);
      const localOffset = view.getUint32(offset + 42, true);
      const entryEnd = offset + 46 + nameLength + extraLength + commentLength;
      if (entryEnd > bytes.length || compressedSize === 0xffffffff || size === 0xffffffff || localOffset === 0xffffffff) {
        throw new Error("أحد ملفات ZIP يستخدم حجماً أو إزاحة غير مدعومة");
      }
      if ((flags & 1) || ![0, 8].includes(method)) {
        throw new Error("ملف ZIP مشفر أو يستخدم طريقة ضغط غير مدعومة");
      }
      if (size > maxEntrySize || totalSize + size > maxTotalSize) {
        throw new Error("حجم محتويات ZIP يتجاوز الحد الآمن للاستعادة على هذا الجهاز");
      }
      const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
      if (!name || files.has(name)) throw new Error("اسم ملف مفقود أو مكرر داخل ZIP");
      if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
        throw new Error("رأس أحد الملفات داخل ZIP غير صالح");
      }
      const localFlags = view.getUint16(localOffset + 6, true);
      const localMethod = view.getUint16(localOffset + 8, true);
      const localNameLength = view.getUint16(localOffset + 26, true);
      const localExtraLength = view.getUint16(localOffset + 28, true);
      const localNameStart = localOffset + 30;
      const localNameEnd = localNameStart + localNameLength;
      const centralName = bytes.subarray(offset + 46, offset + 46 + nameLength);
      const localName = bytes.subarray(localNameStart, localNameEnd);
      if (localNameEnd > bytes.length || localNameLength !== nameLength ||
          localName.some((value, i) => value !== centralName[i])) {
        throw new Error("اسم الملف في رأس ZIP لا يطابق الفهرس الداخلي");
      }
      if (localMethod !== method || localFlags !== flags) {
        throw new Error("بيانات رأس ZIP لا تطابق فهرس الملف");
      }
      const dataStart = localNameEnd + localExtraLength;
      const dataEnd = dataStart + compressedSize;
      if (dataStart < localOffset + 30 || dataEnd > centralOffset || dataEnd > bytes.length) throw new Error("بيانات أحد ملفات ZIP خارج حدود الملف");
      localRanges.push({ start:localOffset, end:dataEnd, name });
      const compressed = bytes.subarray(dataStart, dataEnd);
      const data = method === 0 ? new Uint8Array(compressed) : await inflateRawZipEntry(compressed);
      if (data.length !== size || crc32(data) !== expectedCrc) throw new Error("تلف في أحد ملفات ZIP أو عدم تطابق الحجم");
      files.set(name, data);
      totalSize += size;
      offset = entryEnd;
    }
    if (offset !== centralOffset + centralSize) throw new Error("حجم فهرس ZIP لا يطابق عدد الملفات");
    localRanges.sort((a, b) => a.start - b.start);
    for (let i = 1; i < localRanges.length; i++) {
      if (localRanges[i].start < localRanges[i - 1].end) throw new Error("ملفات ZIP تتداخل في مواقع البيانات الداخلية");
    }
    if (!files.has("rimbook-backup.json")) throw new Error("ملف بيانات Rimbook غير موجود داخل ZIP");
    return files;
  }

  window.backupZip = async function () {
    try {
      const payload = await collectRimbookBackup();
      const encoder = new TextEncoder();
      const attachments = [];
      const files = [];
      for (const item of payload.attachments) {
        const path = "attachments/" + item.aid + ".bin";
        const binary = atob(item.base64);
        const data = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) data[i] = binary.charCodeAt(i);
        files.push({ name: path, data });
        attachments.push({ aid:item.aid, name:item.name, type:item.type, size:item.size, checksum:item.checksum, path });
      }
      const manifest = {
        format: FORMAT, version: VERSION, createdAt: payload.createdAt,
        appData: payload.appData, appDataChecksum: payload.appDataChecksum, tables: payload.tables, tableChecksum: payload.tableChecksum,
        modules: payload.modules, attachments
      };
      files.unshift({ name:"rimbook-backup.json", data:encoder.encode(JSON.stringify(manifest)) });
      const zip = buildStoredZip(files);
      const name = "rimbook-full-backup-" + fileDate() + ".zip";
      const blob = new Blob([zip], {type:"application/zip"});
      const file = typeof File === "function" ? new File([blob], name, {type:"application/zip"}) : null;
      if (file && navigator.share && navigator.canShare && navigator.canShare({files:[file]})) {
        try { await navigator.share({files:[file], title:"Rimbook — نسخة ZIP كاملة", text:"احفظ ملف Rimbook الكامل في مكان آمن."}); }
        catch (shareError) { if (shareError && shareError.name === "AbortError") return; dl(name, blob, "application/zip"); }
      } else dl(name, blob, "application/zip");
      toast("تم تجهيز نسخة ZIP كاملة. اختر مكان حفظها في نافذة المشاركة، أو احفظ الملف الذي تم تنزيله.");
    } catch (e) { toastError(e.message || "تعذر إنشاء ZIP"); }
  };

  window.restoreZip = async function (input) {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      const files = await parseStoredZip(new Uint8Array(await file.arrayBuffer()));
      const decoder = new TextDecoder();
      const manifest = JSON.parse(decoder.decode(files.get("rimbook-backup.json")));
      if (!manifest || manifest.format !== FORMAT || !manifest.appData || !Array.isArray(manifest.attachments)) {
        throw new Error("بنية نسخة ZIP غير صالحة");
      }
      const attachments = [];
      for (const item of manifest.attachments) {
        const bytes = files.get(item.path);
        if (!bytes) throw new Error("مرفق مفقود داخل ZIP: " + (item.name || item.aid));
        attachments.push({
          aid:item.aid, name:item.name, type:item.type, size:bytes.length,
          base64:bytesToBase64(bytes), checksum:item.checksum
        });
      }
      if (!confirm("ستُستبدل بيانات المفكرة الحالية بمحتويات ملف ZIP الكامل. هل تريد المتابعة؟")) return;
      const result = await restoreRimbookBackup({
        format:FORMAT, version:manifest.version, createdAt:manifest.createdAt,
        appData:manifest.appData, appDataChecksum:manifest.appDataChecksum, tables:manifest.tables, tableChecksum:manifest.tableChecksum,
        modules:manifest.modules, attachments
      });
      toast("تمت استعادة نسخة ZIP والبيانات و" + result.attachments + " مرفقاً");
    } catch (e) { toastError(e.message || "ملف ZIP غير صالح"); }
    finally { input.value = ""; }
  };

  async function shareFullBackup(target) {
    try {
      const payload = await collectRimbookBackup();
      const content = JSON.stringify(payload);
      const file = new File([content], "rimbook-full-backup-" + fileDate() + ".json", { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: "Rimbook full backup" }); return; }
        catch (e) { if (e.name === "AbortError") return; }
      }
      dl(file.name, content, "application/json");
      if (target === "whatsapp") {
        const phone = String(RB.data.settings.managerPhone || "").replace(/\D/g, "");
        setTimeout(() => window.open(phone ? "https://wa.me/" + phone : "https://wa.me/", "_blank"), 500);
      }
      toast("تم تجهيز نسخة كاملة للمشاركة");
    } catch (e) { toastError(e.message || "تعذر تجهيز النسخة"); }
  }
  window.shareFileWhatsApp = () => shareFullBackup("whatsapp");
  window.shareViaAny = () => shareFullBackup("any");
})();
