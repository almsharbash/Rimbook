/* Rimbook Google Workspace bridge.
   User-owned Google Drive storage; encrypted backups; explicit Sheets export/sharing.
   No application server, client secret, or persistent OAuth token is stored by Rimbook. */
(function () {
  "use strict";
  const BACKUP_NAME = "Rimbook-backup-encrypted.rbe";
  const DRIVE_API = "https://www.googleapis.com/drive/v3";
  const SHEETS_API = "https://sheets.googleapis.com/v4";
  const SENSITIVE = /(token|api.?key|secret|password|credential|private.?key|photo|image.?data|base64)/i;
  let scriptPromise = null;
  let cachedToken = "";
  let tokenExpiresAt = 0;

  function clientId() {
    // App owners may configure this once at build/deployment time. The settings field
    // remains as a setup fallback for private previews; this is a public OAuth ID, not a secret.
    const configured = window.RIMBOOK_GOOGLE_CLIENT_ID || (window.RB && RB.data && RB.data.settings && RB.data.settings.gdriveClientId);
    const value = typeof configured === "string" ? configured : "";
    if (!value || !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(value.trim())) {
      throw new Error("أدخل Google Client ID صحيحاً في إعدادات الإضافات أولاً");
    }
    return value.trim();
  }
  function loadGoogleIdentity() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    if (scriptPromise) return scriptPromise;
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true; script.defer = true;
      script.onload = () => window.google && google.accounts && google.accounts.oauth2
        ? resolve() : reject(new Error("تعذر تحميل خدمة تسجيل الدخول من Google"));
      script.onerror = () => reject(new Error("تعذر الاتصال بخدمة Google Identity"));
      document.head.appendChild(script);
    }).catch(error => { scriptPromise = null; throw error; });
    return scriptPromise;
  }
  async function token() {
    const id = clientId();
    if (cachedToken && Date.now() < tokenExpiresAt - 60000) return cachedToken;
    await loadGoogleIdentity();
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => { if (!settled) { settled = true; reject(new Error("انتهت مهلة تسجيل الدخول إلى Google")); } }, 120000);
      const client = google.accounts.oauth2.initTokenClient({
        client_id: id,
        scope: "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/spreadsheets",
        callback: response => {
          if (settled) return;
          settled = true; clearTimeout(timer);
          if (!response || response.error || !response.access_token) return reject(new Error("لم يمنح Google صلاحية الوصول المطلوبة"));
          cachedToken = response.access_token;
          tokenExpiresAt = Date.now() + Math.max(60, Number(response.expires_in) || 3600) * 1000;
          resolve(cachedToken);
        },
        error_callback: error => {
          if (settled) return;
          settled = true; clearTimeout(timer);
          reject(new Error(error && error.message || "أُغلق تسجيل الدخول أو تعذر إكماله"));
        }
      });
      client.requestAccessToken({ prompt: cachedToken ? "" : "consent" });
    });
  }
  async function api(url, accessToken, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: { Authorization: "Bearer " + accessToken, ...(options.headers || {}) }
    });
    if (!response.ok) {
      let detail = "";
      try { const body = await response.json(); detail = body.error && body.error.message || ""; } catch (_) {}
      throw new Error("خطأ Google " + response.status + (detail ? ": " + detail : ""));
    }
    if (response.status === 204) return null;
    return response.json();
  }
  function askPassphrase(label) {
    return new Promise(resolve => {
      const overlay = document.createElement("div");
      overlay.setAttribute("role", "presentation");
      overlay.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.72);display:grid;place-items:center;padding:18px";
      const panel = document.createElement("form");
      panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true");
      panel.style.cssText = "width:min(100%,420px);background:var(--card,#fff);color:var(--tx,#111);border:1px solid var(--bd,#ccc);border-radius:16px;padding:18px;box-shadow:0 12px 45px rgba(0,0,0,.35);display:grid;gap:12px";
      const heading = document.createElement("strong"); heading.textContent = label;
      const note = document.createElement("p"); note.textContent = "أدخل عبارة مرور لا تقل عن 12 محرفاً. لا تُرسل هذه العبارة إلى Google ولا يمكن استعادتها إذا فُقدت."; note.style.cssText = "margin:0;font-size:13px;line-height:1.7";
      const field = document.createElement("input"); field.type = "password"; field.required = true; field.minLength = 12; field.autocomplete = "new-password"; field.placeholder = "عبارة المرور"; field.style.cssText = "width:100%;box-sizing:border-box;padding:12px;border:1px solid var(--bd,#ccc);border-radius:9px;background:var(--in,#f5f5f5);color:inherit";
      const actions = document.createElement("div"); actions.style.cssText = "display:flex;gap:8px;justify-content:flex-end";
      const cancel = document.createElement("button"); cancel.type = "button"; cancel.textContent = "إلغاء";
      const submit = document.createElement("button"); submit.type = "submit"; submit.textContent = "متابعة"; submit.className = "p";
      actions.append(cancel, submit); panel.append(heading, note, field, actions); overlay.append(panel); document.body.append(overlay);
      const finish = value => { overlay.remove(); resolve(value); };
      cancel.addEventListener("click", () => finish(null));
      overlay.addEventListener("click", event => { if (event.target === overlay) finish(null); });
      panel.addEventListener("submit", event => { event.preventDefault(); if (field.value.length < 12) { field.setCustomValidity("12 محرفاً على الأقل"); field.reportValidity(); return; } finish(field.value); });
      field.addEventListener("input", () => field.setCustomValidity(""));
      field.focus();
    });
  }
  function multipartBody(metadata, bytes, boundary) {
    const head = "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + JSON.stringify(metadata) +
      "\r\n--" + boundary + "\r\nContent-Type: application/octet-stream\r\n\r\n";
    const tail = "\r\n--" + boundary + "--";
    return new Blob([head, bytes, tail], { type: "multipart/related; boundary=" + boundary });
  }
  async function findBackup(accessToken) {
    const q = encodeURIComponent("name='" + BACKUP_NAME + "' and trashed=false");
    const result = await api(DRIVE_API + "/files?q=" + q + "&pageSize=100&orderBy=modifiedTime%20desc&fields=files(id,name,modifiedTime,size)", accessToken);
    return result.files || [];
  }
  window.gdriveUpload = async function () {
    let pass;
    try {
      pass = await askPassphrase("إنشاء نسخة احتياطية مشفرة في Google Drive");
      if (!pass) return;
      if (typeof collectRimbookBackup !== "function" || typeof encryptData !== "function") throw new Error("خدمات النسخ والتشفير غير متاحة");
      toast("جارٍ تجهيز النسخة وتشفيرها على جهازك...");
      const payload = await collectRimbookBackup();
      const encrypted = await encryptData(payload, pass);
      const accessToken = await token();
      const existing = await findBackup(accessToken);
      const target = existing[0];
      const boundary = "rimbook_" + crypto.randomUUID().replace(/-/g, "");
      const metadata = { name: BACKUP_NAME, mimeType: "application/octet-stream", description: "Rimbook encrypted full backup; AES-GCM; restore requires the user's passphrase" };
      const url = target
        ? "https://www.googleapis.com/upload/drive/v3/files/" + encodeURIComponent(target.id) + "?uploadType=multipart"
        : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart";
      const saved = await api(url, accessToken, { method: target ? "PATCH" : "POST", headers: { "Content-Type": "multipart/related; boundary=" + boundary }, body: multipartBody(metadata, encrypted, boundary) });
      toast("تم حفظ النسخة المشفرة في Google Drive الخاص بك. بيانات Rimbook لم تُرفع كنص مكشوف.");
      return { ok: true, fileId: saved.id, replaced: !!target };
    } catch (error) {
      if (typeof toast === "function") toast("تعذر النسخ إلى Google Drive: " + (error.message || error));
      return { ok: false, error: error.message || String(error) };
    } finally { pass = null; }
  };
  window.gdriveDownload = async function () {
    let pass;
    try {
      const accessToken = await token();
      const files = await findBackup(accessToken);
      if (!files.length) return toast("لا توجد نسخة Rimbook مشفرة في Google Drive");
      const selected = files[0];
      if (!confirm("سيتم تنزيل أحدث نسخة مشفرة بتاريخ " + (selected.modifiedTime || "غير معروف") + ". لن تُستبدل بياناتك قبل نجاح فك التشفير وفحص النسخة. هل تريد المتابعة؟")) return;
      pass = await askPassphrase("استعادة نسخة Rimbook من Google Drive");
      if (!pass) return;
      const response = await fetch(DRIVE_API + "/files/" + encodeURIComponent(selected.id) + "?alt=media", { headers: { Authorization: "Bearer " + accessToken } });
      if (!response.ok) throw new Error("تعذر تنزيل النسخة المشفرة من Drive (" + response.status + ")");
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!bytes.length || bytes.length > 600 * 1024 * 1024) throw new Error("حجم النسخة غير صالح أو يتجاوز الحد الآمن");
      const payload = await decryptData(bytes, pass);
      if (!payload || payload.format !== "rimbook-full-backup") throw new Error("الملف بعد فك التشفير ليس نسخة Rimbook كاملة معروفة");
      if (typeof restoreRimbookBackup !== "function") throw new Error("خدمة الاستعادة غير متاحة");
      if (!confirm("تم فك التشفير بنجاح. ستُستبدل البيانات الحالية بمحتويات النسخة. هل تؤكد الاستعادة؟")) return;
      const result = await restoreRimbookBackup(payload);
      toast("اكتملت الاستعادة: " + result.modules + " قسم و" + result.attachments + " مرفقاً.");
      return { ok: true, result };
    } catch (error) {
      toast("تعذرت استعادة النسخة: " + (error.message || error));
      return { ok: false, error: error.message || String(error) };
    } finally { pass = null; }
  };

  const LABELS = {
    items:"الملاحظات", projects:"المشاريع", workers:"العاملون", purchases:"المشتريات", habits:"العادات", goals:"الأهداف", contacts:"جهات الاتصال", invoices:"الفواتير", events:"المواعيد", tasks:"المهام", work:"حركات العمل", materials:"المواد", movements:"حركات المخزون", receipts:"المقبوضات", expenses:"المصروفات", employees:"الموظفون", ledgers:"الدفاتر", entries:"القيود", reminders:"التذكيرات"
  };
  function clean(value, depth = 0) {
    if (depth > 5) return "[مستوى متداخل]";
    if (value == null || ["string", "number", "boolean"].includes(typeof value)) return value == null ? "" : value;
    if (Array.isArray(value)) return JSON.stringify(value.map(v => clean(v, depth + 1)));
    if (typeof value === "object") {
      const out = {};
      for (const [key, item] of Object.entries(value)) if (!SENSITIVE.test(key)) out[key] = clean(item, depth + 1);
      return JSON.stringify(out);
    }
    return String(value);
  }
  function collectSheets() {
    const tables = [];
    const used = new Set();
    function addTable(name, rows) {
      if (!Array.isArray(rows) || !rows.length) return;
      const objects = rows.map(row => row && typeof row === "object" && !Array.isArray(row) ? row : { value: row });
      const keys = [];
      objects.forEach(row => Object.keys(row).filter(key => !SENSITIVE.test(key)).forEach(key => { if (!keys.includes(key)) keys.push(key); }));
      if (!keys.length) return;
      let title = String(name || "جدول").replace(/[\\/?*:[\]]/g, "-").slice(0, 90) || "جدول";
      const base = title; let n = 2;
      while (used.has(title)) title = (base.slice(0, 85) + " " + n++).slice(0, 100);
      used.add(title);
      tables.push({ title, values: [[...keys.map(key => LABELS[key] || key)], ...objects.map(row => keys.map(key => clean(row[key]))) ] });
    }
    const main = RB && RB.data || {};
    for (const [key, value] of Object.entries(main)) if (Array.isArray(value)) addTable(LABELS[key] || key, value);
    const modules = window.RimbookData || {};
    function collectNested(value, path, depth = 0) {
      if (!value || typeof value !== "object" || depth > 5) return;
      if (Array.isArray(value)) {
        addTable(path, value);
        value.forEach((row, index) => {
          if (!row || typeof row !== "object" || Array.isArray(row)) return;
          for (const [childKey, child] of Object.entries(row)) if (Array.isArray(child)) collectNested(child, path + " - " + (LABELS[childKey] || childKey), depth + 1);
        });
        return;
      }
      for (const [childKey, child] of Object.entries(value)) {
        if (Array.isArray(child)) collectNested(child, path + " - " + (LABELS[childKey] || childKey), depth + 1);
        else if (child && typeof child === "object" && childKey === "data") collectNested(child, path, depth + 1);
      }
    }
    for (const [key, module] of Object.entries(modules)) {
      if (!module || typeof module.export !== "function") continue;
      try { collectNested(module.export(), module.label || LABELS[key] || key); } catch (_) { /* a broken optional module must not corrupt other tables */ }
    }
    return tables;
  }
  async function createWorkbook(tables, accessToken) {
    if (!tables.length) throw new Error("لم نعثر على جداول تحتوي سجلات لتصديرها");
    if (tables.length > 200) throw new Error("عدد الجداول يتجاوز الحد المدعوم في مصنف واحد؛ صدّر الأقسام على دفعات");
    const cells = tables.reduce((sum, table) => sum + table.values.reduce((n, row) => n + row.length, 0), 0);
    if (cells > 9000000) throw new Error("حجم الجداول يتجاوز الحد الآمن لملف Google Sheets؛ صدّر الأقسام على دفعات");
    const created = await api(SHEETS_API + "/spreadsheets", accessToken, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ properties: { title: "Rimbook - " + new Date().toISOString().slice(0, 10) }, sheets: tables.map((table, index) => ({ properties: { sheetId: index + 1, title: table.title, gridProperties: { rowCount: Math.max(1, table.values.length), columnCount: Math.max(1, ...table.values.map(row => row.length)) } } })) })
    });
    const valueData = tables.map(table => ({ range: "'" + table.title.replace(/'/g, "''") + "'!A1", majorDimension: "ROWS", values: table.values }));
    await api(SHEETS_API + "/spreadsheets/" + encodeURIComponent(created.spreadsheetId) + "/values:batchUpdate", accessToken, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ valueInputOption: "RAW", data: valueData })
    });
    return created;
  }
  window.googleSheetsTest = async function () {
    const accessToken = await token();
    await api(DRIVE_API + "/about?fields=user(displayName,emailAddress)", accessToken);
    return "نجح الاتصال بحساب Google ومنح الصلاحيات المطلوبة.";
  };
  window.googleSheetsExport = async function () {
    try {
      const tables = collectSheets();
      if (!tables.length) throw new Error("لا توجد جداول فعلية قابلة للتصدير حالياً");
      const summary = tables.map((table, index) => (index + 1) + ". " + table.title + " (" + Math.max(0, table.values.length - 1) + " سجل)").join("\n");
      const selection = prompt("اختر الجداول التي تريد تصديرها فقط. اكتب أرقامها مفصولة بفواصل، أو all لتصديرها كلها:\n\n" + summary, "all");
      if (selection === null) return;
      let selectedTables;
      if (selection.trim().toLowerCase() === "all") selectedTables = tables;
      else {
        const indexes = [...new Set(selection.split(/[,،\s]+/).filter(Boolean).map(value => Number(value)))];
        if (!indexes.length || indexes.some(value => !Number.isInteger(value) || value < 1 || value > tables.length)) throw new Error("اختيار الجداول غير صالح؛ أدخل أرقاماً من القائمة أو all");
        selectedTables = indexes.map(value => tables[value - 1]);
      }
      const selectedSummary = selectedTables.map(table => "• " + table.title + " (" + Math.max(0, table.values.length - 1) + " سجل)").join("\n");
      if (!confirm("سيُنشأ ملف Google Sheets جديد في Drive الخاص بك، ويحتوي الجداول التي اخترتها فقط:\n\n" + selectedSummary + "\n\nلن يتم تعديل بيانات Rimbook الأصلية. متابعة؟")) return;
      const accessToken = await token();
      const workbook = await createWorkbook(selectedTables, accessToken);
      const shareEmail = prompt("تم إنشاء المصنف. اترك الحقل فارغاً لعدم المشاركة، أو أدخل البريد الإلكتروني للمشاركة:");
      if (shareEmail === null || !shareEmail.trim()) {
        window.open(workbook.spreadsheetUrl, "_blank", "noopener,noreferrer");
        toast("تم إنشاء Google Sheets. لم تتم مشاركة الملف مع أي شخص.");
        return { ok: true, url: workbook.spreadsheetUrl, shared: false };
      }
      const email = shareEmail.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("عنوان البريد الإلكتروني غير صالح؛ أُنشئ الملف لكنه لم يُشارك");
      const roleChoice = prompt("اختر الصلاحية بكتابة viewer للمشاهدة أو editor للتعديل:", "viewer");
      if (roleChoice === null) { window.open(workbook.spreadsheetUrl, "_blank", "noopener,noreferrer"); return { ok: true, url: workbook.spreadsheetUrl, shared: false }; }
      const role = roleChoice.trim().toLowerCase();
      if (!["viewer", "editor"].includes(role)) throw new Error("الصلاحية غير صحيحة. استخدم viewer أو editor؛ الملف أُنشئ دون مشاركة");
      await api(DRIVE_API + "/files/" + encodeURIComponent(workbook.spreadsheetId) + "/permissions?sendNotificationEmail=true", accessToken, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "user", role: role === "editor" ? "writer" : "reader", emailAddress: email })
      });
      window.open(workbook.spreadsheetUrl, "_blank", "noopener,noreferrer");
      toast("تم إنشاء الجدول ومشاركته مع " + email + " بصلاحية " + (role === "viewer" ? "المشاهدة" : "التعديل"));
      return { ok: true, url: workbook.spreadsheetUrl, shared: true, role };
    } catch (error) {
      toast("تعذر تصدير Google Sheets: " + (error.message || error));
      return { ok: false, error: error.message || String(error) };
    }
  };
  window.RimbookGoogleWorkspace = { collectSheets, version: 1 };
})();
