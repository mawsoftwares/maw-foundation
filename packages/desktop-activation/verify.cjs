'use strict';
// Install protection. The app refuses to open until it holds an activation code that WE issued for this app / customer (its "scope").
// A code is a signed (Ed25519) note: only the private key, which stays with us, can make one. The app carries only
// the public key, so a code cannot be forged by reading the app. Verified offline; nothing is sent anywhere.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DAY = 86400000;
const b64u = (buf) => Buffer.from(buf).toString('base64url');

function publicKeyFrom(b64) {
  return crypto.createPublicKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'spki' });
}

/** Returns { ok: true, payload } or { ok: false, reason }. */
function verifyCode(code, { publicKeyB64, scope, now = Date.now() }) {
  const parts = String(code || '').trim().split('.');
  if (parts.length !== 2) return { ok: false, reason: 'That code is not valid.' };
  try {
    const payloadBytes = Buffer.from(parts[0], 'base64url');
    const sig = Buffer.from(parts[1], 'base64url');
    if (!crypto.verify(null, payloadBytes, publicKeyFrom(publicKeyB64), sig)) return { ok: false, reason: 'That code is not valid.' };
    const payload = JSON.parse(payloadBytes.toString('utf8'));
    if (payload.v !== 1 || (payload.scope ?? payload.origin) !== scope) return { ok: false, reason: 'That code is for a different app or customer.' };
    if (payload.exp && now > payload.exp) {
      // Grace period: after the expiry date the app keeps opening for payload.grace more days (set when we issue the code), with a warning.
      const graceEnd = payload.exp + Math.max(0, Number(payload.grace) || 0) * DAY;
      if (now > graceEnd) return { ok: false, reason: 'That code has expired. Ask us for a new one.' };
      return { ok: true, payload, grace: true, daysLeft: Math.ceil((graceEnd - now) / DAY) };
    }
    return { ok: true, payload, grace: false };
  } catch {
    return { ok: false, reason: 'That code is not valid.' };
  }
}

function storePath(userData) { return path.join(userData, 'activation.json'); }

function loadStored(userData) {
  try { return JSON.parse(fs.readFileSync(storePath(userData), 'utf8')).code || ''; } catch { return ''; }
}

function saveStored(userData, code) {
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(storePath(userData), JSON.stringify({ code }), { mode: 0o600 });
}

module.exports = { verifyCode, loadStored, saveStored, b64u };
