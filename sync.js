/* rimbook sync.js - Google Drive + مشاركة + WebRTC */

// Google Drive is implemented only by google-workspace.js using encrypted backups.

async function shareFileWhatsApp(){
  const content = JSON.stringify(RB.data, null, 1);
  const file = new File([new Blob([content], { type: "application/json" })], `rimbook-${new Date().toISOString().slice(0,10)}.json`, { type: "application/json" });
  if(navigator.canShare && navigator.canShare({ files: [file] })){
    try { await navigator.share({ files: [file], title: "rimbook backup" }); toast("✅ تمت المشاركة"); return; }
    catch(e){ if(e.name === "AbortError") return; }
  }
  dl(file.name, content, "application/json");
  setTimeout(() => {
    const phone = RB.data.settings.managerPhone.replace(/\D/g,"");
    open(phone ? `https://wa.me/${phone}` : "https://wa.me/", "_blank");
    toast("📥 أرفق الملف في واتساب");
  }, 500);
}

async function shareCsvWhatsApp(){ csvW(); setTimeout(()=>toast("📥 أرفق CSV"), 300); }

async function sharePdfReport(){
  const pid = RB.data.activeProject;
  let days=0, ot=0, due=0, rec=0;
  RB.all("work").filter(e=>!pid||e.project===pid).forEach(e=>{
    if(e.k==="work") days++; ot+=e.ot||0; due+=e.due||0; rec+=e.rec||0;
  });
  const proj = activeProj();
  const html = `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>rimbook report</title>
  <style>body{font-family:system-ui,Tahoma;padding:20px;max-width:600px;margin:auto;color:#111}
  h1{color:#2563eb;border-bottom:2px solid #2563eb;padding-bottom:8px}
  table{width:100%;border-collapse:collapse;margin:10px 0}
  th,td{border:1px solid #ccc;padding:6px;text-align:right}th{background:#f3f4f6}.muted{color:#666;font-size:12px}</style></head><body>
  <h1>📋 تقرير rimbook</h1>
  ${proj?`<p><b>📁 ${proj.name}</b></p>`:""}
  <p><b>📅 ${new Date().toLocaleDateString("ar")}</b></p>
  <table>
    <tr><th>أيام</th><td>${days}</td></tr>
    <tr><th>إضافي</th><td>${ot}</td></tr>
    <tr><th>واصل</th><td>${rec} ${RB.data.settings.currency}</td></tr>
    <tr><th>متبقي</th><td><b style="color:#f43f5e">${due-rec} ${RB.data.settings.currency}</b></td></tr>
  </table>
  <h2>الحركات</h2>
  <table><tr><th>التاريخ</th><th>النوع</th><th>البيان</th><th>واصل</th><th>مستحق</th></tr>
  ${RB.all("work").map(e=>`<tr><td>${e.d}</td><td>${e.k}</td><td>${e.ds||""}</td><td>${e.rec||0}</td><td>${e.due||0}</td></tr>`).join("")}</table>
  <p class=muted>${RB.data.profile.about.replace(/\n/g,"<br>")}</p>
  </body></html>`;
  const file = new File([new Blob([html], { type: "text/html" })], `rimbook-report-${new Date().toISOString().slice(0,10)}.html`, { type: "text/html" });
  if(navigator.canShare && navigator.canShare({ files: [file] })){
    try { await navigator.share({ files: [file], title: "rimbook report" }); return; } catch(e){}
  }
  const w = window.open("", "_blank");
  w.document.write(html); w.document.close();
  setTimeout(() => w.print(), 500);
}

async function shareViaAny(){
  const content = JSON.stringify(RB.data, null, 1);
  const file = new File([new Blob([content], { type: "application/json" })], `rimbook-${new Date().toISOString().slice(0,10)}.json`, { type: "application/json" });
  if(navigator.canShare && navigator.canShare({ files: [file] })){
    try { await navigator.share({ files: [file], title: "rimbook backup" }); return; }
    catch(e){ if(e.name === "AbortError") return; }
  }
  dl(file.name, content, "application/json");
  toast("📥 تم التحميل");
}

/* WebRTC — explicit, bounded device-to-device full backup transfer */
const rtc = { pc: null, dc: null, shouldSend: false, chunks: [], chunkTotal: 0, chunkBytes: 0, chunkReceived: 0 };
const RTC_CHUNK_SIZE = 12000;
const RTC_MAX_TRANSFER_CHARS = 40 * 1024 * 1024;
const RTC_MAX_CHUNKS = Math.ceil(RTC_MAX_TRANSFER_CHARS / RTC_CHUNK_SIZE);

function waitForIceGatheringComplete(pc, timeoutMs = 15000) {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve, reject) => {
    let timer;
    const cleanup = () => {
      pc.removeEventListener("icegatheringstatechange", check);
      clearTimeout(timer);
    };
    const check = () => {
      if (pc.iceGatheringState === "complete") {
        cleanup();
        resolve();
      }
    };
    pc.addEventListener("icegatheringstatechange", check);
    timer = setTimeout(() => {
      cleanup();
      reject(new Error("انتهت مهلة تجهيز الاتصال المباشر. تحقق من الشبكة وحاول مجدداً."));
    }, timeoutMs);
    check();
  });
}

async function waitForDataChannelCapacity(channel, maxBuffered = 512 * 1024) {
  if (channel.bufferedAmount <= maxBuffered) return;
  channel.bufferedAmountLowThreshold = 256 * 1024;
  await new Promise((resolve, reject) => {
    let timer;
    const cleanup = () => {
      channel.removeEventListener("bufferedamountlow", onLow);
      clearTimeout(timer);
    };
    const onLow = () => {
      cleanup();
      resolve();
    };
    channel.addEventListener("bufferedamountlow", onLow);
    timer = setTimeout(() => {
      cleanup();
      reject(new Error("توقف إرسال البيانات مؤقتاً؛ أعد المحاولة بعد استقرار الاتصال."));
    }, 30000);
    if (channel.bufferedAmount <= maxBuffered) onLow();
  });
}

async function sendRimbookBackup(channel) {
  if (channel.readyState !== "open") throw new Error("قناة النقل المباشر غير مفتوحة");
  if (typeof window.collectRimbookBackup !== "function") throw new Error("خدمة النسخ الكامل غير متاحة");
  const payload = await window.collectRimbookBackup({ maxTotalAttachmentBytes: 25 * 1024 * 1024 });
  const serialized = JSON.stringify(payload);
  if (serialized.length > RTC_MAX_TRANSFER_CHARS) {
    throw new Error("حجم النسخة يتجاوز حد النقل المباشر الآمن (40 ميغابايت). استخدم ملف النسخ الاحتياطي بدلاً منه.");
  }
  const total = Math.ceil(serialized.length / RTC_CHUNK_SIZE);
  for (let index = 0; index < total; index++) {
    await waitForDataChannelCapacity(channel);
    channel.send(JSON.stringify({
      type: "rimbook-backup-chunk", index, total,
      data: serialized.slice(index * RTC_CHUNK_SIZE, (index + 1) * RTC_CHUNK_SIZE)
    }));
  }
  toast("تم إرسال النسخة الكاملة والمرفقات عبر الاتصال المباشر");
}

function resetRtcReceiveBuffer() {
  rtc.chunks = [];
  rtc.chunkTotal = 0;
  rtc.chunkBytes = 0;
  rtc.chunkReceived = 0;
}

function bindRimbookDataChannel(channel) {
  rtc.dc = channel;
  channel.bufferedAmountLowThreshold = 256 * 1024;
  channel.onopen = async () => {
    if (!rtc.shouldSend) return;
    try {
      await sendRimbookBackup(channel);
    } catch (e) { toast("تعذر إرسال النسخة: " + (e.message || "خطأ غير معروف")); }
  };
  channel.onmessage = async event => {
    try {
      const message = JSON.parse(event.data);
      if (message && message.type === "rimbook-backup-chunk") {
        if (!Number.isInteger(message.index) || !Number.isInteger(message.total) ||
            message.index < 0 || message.total < 1 || message.total > RTC_MAX_CHUNKS ||
            message.index >= message.total || typeof message.data !== "string" ||
            message.data.length > RTC_CHUNK_SIZE) {
          resetRtcReceiveBuffer();
          throw new Error("جزء من بيانات النقل غير صالح أو يتجاوز الحد المسموح");
        }
        if (rtc.chunkTotal && rtc.chunkTotal !== message.total) resetRtcReceiveBuffer();
        if (!rtc.chunkTotal) {
          rtc.chunks = new Array(message.total);
          rtc.chunkTotal = message.total;
        }
        if (typeof rtc.chunks[message.index] !== "string") {
          rtc.chunks[message.index] = message.data;
          rtc.chunkBytes += message.data.length;
          rtc.chunkReceived++;
        }
        if (rtc.chunkBytes > RTC_MAX_TRANSFER_CHARS) {
          resetRtcReceiveBuffer();
          throw new Error("حجم البيانات المستلمة يتجاوز الحد الآمن");
        }
        if (rtc.chunkReceived === rtc.chunkTotal) {
          const complete = rtc.chunks.join("");
          resetRtcReceiveBuffer();
          const payload = JSON.parse(complete);
          if (typeof window.restoreRimbookBackup !== "function") throw new Error("خدمة استعادة النسخ غير متاحة");
          await window.restoreRimbookBackup(payload);
          toast("تم استلام واستعادة النسخة الكاملة والمرفقات");
        }
        return;
      }
      if (window.restoreRimbookBackup) await window.restoreRimbookBackup(message);
      else throw new Error("خدمة استعادة النسخ غير متاحة");
      toast("تم استلام البيانات");
    } catch (e) { toast("فشل استلام النسخة: " + (e.message || "بيانات غير صالحة")); }
  };
}

function resetRtcConnection() {
  try { if (rtc.pc) rtc.pc.close(); } catch (_) {}
  rtc.pc = null;
  rtc.dc = null;
  rtc.shouldSend = false;
  resetRtcReceiveBuffer();
}

async function rtcInit(createChannel = true) {
  rtc.pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
  rtc.pc.ondatachannel = event => bindRimbookDataChannel(event.channel);
  if (createChannel) {
    const channel = rtc.pc.createDataChannel("rimbook");
    bindRimbookDataChannel(channel);
  }
}

async function rtcCreateOffer() {
  try {
    resetRtcConnection();
    rtc.shouldSend = true;
    await rtcInit();
    const offer = await rtc.pc.createOffer();
    await rtc.pc.setLocalDescription(offer);
    await waitForIceGatheringComplete(rtc.pc);
    const code = btoa(JSON.stringify(rtc.pc.localDescription));
    try { await window.RimbookInstallShare.copyText(code); } catch (_) {}
    alert("كود الاتصال (أرسله للجهاز الآخر):\\n\\n" + code);
  } catch (e) { toast("تعذر إنشاء رمز الاتصال: " + (e.message || "خطأ غير معروف")); }
}

async function rtcAcceptOffer() {
  const code = prompt("الصق كود الاتصال:");
  if (!code) return;
  try {
    resetRtcConnection();
    await rtcInit(false);
    const desc = JSON.parse(atob(code));
    await rtc.pc.setRemoteDescription(desc);
    const answer = await rtc.pc.createAnswer();
    await rtc.pc.setLocalDescription(answer);
    await waitForIceGatheringComplete(rtc.pc);
    const answerCode = btoa(JSON.stringify(rtc.pc.localDescription));
    try { await window.RimbookInstallShare.copyText(answerCode); } catch (_) {}
    alert("أرسل كود الرد:\\n\\n" + answerCode);
  } catch (e) { toast("تعذر قبول الاتصال: " + (e.message || "رمز غير صالح")); }
}

async function rtcAcceptAnswer() {
  const code = prompt("الصق كود الرد:");
  if (!code) return;
  if (!rtc.pc) return toast("أنشئ اتصالاً أولاً ثم أدخل رمز الرد");
  try {
    const desc = JSON.parse(atob(code));
    await rtc.pc.setRemoteDescription(desc);
    toast("⏳ تم إدخال الرمز؛ جارٍ انتظار الاتصال المباشر...");
  } catch (e) { toast("تعذر إدخال رمز الرد: " + (e.message || "رمز غير صالح")); }
}
