/* Rimbook encrypted backup primitives.
 * RBE2: versioned AES-256-GCM envelope with PBKDF2-HMAC-SHA256.
 * Legacy v1 files (salt || iv || ciphertext, 200k iterations) remain readable.
 */
(function (root) {
  "use strict";
  const MAGIC = new Uint8Array([0x52, 0x42, 0x45, 0x32]); // RBE2
  const VERSION = 2;
  const ITERATIONS = 600000;
  const LEGACY_ITERATIONS = 200000;
  const MIN_PASSWORD_CHARS = 12;
  const MAX_PASSWORD_BYTES = 1024;
  const HEADER_LENGTH = 4 + 1 + 4 + 16 + 12;
  const MAX_ENCRYPTED_BYTES = 600 * 1024 * 1024;

  function cryptoApi() {
    const api = root.crypto || (typeof crypto !== "undefined" ? crypto : null);
    if (!api || !api.subtle || !api.getRandomValues) throw new Error("Web Crypto غير متاح؛ يلزم اتصال آمن HTTPS أو تطبيق مدعوم");
    return api;
  }
  function passwordBytes(password) {
    if (typeof password !== "string" || password.length < MIN_PASSWORD_CHARS) {
      throw new Error("كلمة المرور يجب أن تتكون من 12 محرفاً على الأقل");
    }
    const bytes = new TextEncoder().encode(password);
    if (bytes.length > MAX_PASSWORD_BYTES) throw new Error("كلمة المرور طويلة أكثر من اللازم");
    return bytes;
  }
  async function deriveKey(password, salt, iterations) {
    const api = cryptoApi();
    const material = await api.subtle.importKey("raw", passwordBytes(password), "PBKDF2", false, ["deriveKey"]);
    return api.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations, hash: "SHA-256" }, material,
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
    );
  }
  function writeU32(value) {
    return new Uint8Array([(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]);
  }
  function readU32(bytes, offset) {
    return (((bytes[offset] << 24) >>> 0) + (bytes[offset + 1] << 16) + (bytes[offset + 2] << 8) + bytes[offset + 3]) >>> 0;
  }
  async function encryptData(data, password) {
    const api = cryptoApi();
    const salt = api.getRandomValues(new Uint8Array(16));
    const iv = api.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(password, salt, ITERATIONS);
    const plain = new TextEncoder().encode(JSON.stringify(data));
    const ciphertext = new Uint8Array(await api.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
    const out = new Uint8Array(HEADER_LENGTH + ciphertext.length);
    out.set(MAGIC, 0); out[4] = VERSION; out.set(writeU32(ITERATIONS), 5);
    out.set(salt, 9); out.set(iv, 25); out.set(ciphertext, HEADER_LENGTH);
    return out;
  }
  async function decryptData(input, password) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.length < 44 || bytes.length > MAX_ENCRYPTED_BYTES) throw new Error("حجم ملف التشفير غير صالح");
    let salt, iv, ciphertext, iterations;
    const isV2 = MAGIC.every((b, i) => bytes[i] === b);
    if (isV2) {
      if (bytes[4] !== VERSION || bytes.length < HEADER_LENGTH + 16) throw new Error("إصدار ملف التشفير غير مدعوم أو الملف ناقص");
      iterations = readU32(bytes, 5);
      if (iterations < 600000 || iterations > 1000000) throw new Error("إعدادات اشتقاق المفتاح غير آمنة أو غير مدعومة");
      salt = bytes.slice(9, 25); iv = bytes.slice(25, 37); ciphertext = bytes.slice(HEADER_LENGTH);
    } else {
      // Backward compatibility for original Rimbook RBE v1 encrypted backups.
      iterations = LEGACY_ITERATIONS;
      salt = bytes.slice(0, 16); iv = bytes.slice(16, 28); ciphertext = bytes.slice(28);
    }
    const key = await deriveKey(password, salt, iterations);
    const plain = await cryptoApi().subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    return JSON.parse(new TextDecoder().decode(plain));
  }
  root.deriveKey = deriveKey;
  root.encryptData = encryptData;
  root.decryptData = decryptData;
  if (typeof module !== "undefined" && module.exports) module.exports = { encryptData, decryptData, deriveKey, MIN_PASSWORD_CHARS, ITERATIONS };
})(typeof window !== "undefined" ? window : globalThis);
