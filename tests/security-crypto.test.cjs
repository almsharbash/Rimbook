const test = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
globalThis.crypto = webcrypto;
const { encryptData, decryptData, MIN_PASSWORD_CHARS } = require('../crypto.js');

test('RBE2 encrypted backup round-trips structured Rimbook data', async () => {
  const source = { format: 'rimbook-full-backup', version: 4, appData: { items: [{ id: 'a', amount: 12.5 }] }, attachments: [] };
  const encrypted = await encryptData(source, 'Rimbook-Safe-Phrase-2026');
  assert.equal(Buffer.from(encrypted.slice(0, 4)).toString('ascii'), 'RBE2');
  assert.deepEqual(await decryptData(encrypted, 'Rimbook-Safe-Phrase-2026'), source);
});

test('RBE2 rejects weak passwords, tampering, truncation and unsupported sizes', async () => {
  assert.equal(MIN_PASSWORD_CHARS, 12);
  await assert.rejects(() => encryptData({ ok: true }, 'short'), /12/);
  const encrypted = await encryptData({ ok: true }, 'Strong-Rimbook-Phrase');
  const tampered = encrypted.slice(); tampered[tampered.length - 1] ^= 1;
  await assert.rejects(() => decryptData(tampered, 'Strong-Rimbook-Phrase'));
  await assert.rejects(() => decryptData(encrypted.slice(0, 20), 'Strong-Rimbook-Phrase'));
  await assert.rejects(() => decryptData(new Uint8Array(600 * 1024 * 1024 + 1), 'Strong-Rimbook-Phrase'), /حجم/);
});

test('legacy RBE v1 backups remain decryptable', async () => {
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const password = 'Legacy-Rimbook-Phrase';
  const material = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await webcrypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const cipher = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode('{"legacy":true}')));
  const legacy = new Uint8Array(28 + cipher.length); legacy.set(salt); legacy.set(iv, 16); legacy.set(cipher, 28);
  assert.deepEqual(await decryptData(legacy, password), { legacy: true });
});
