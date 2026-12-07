#!/usr/bin/env node
'use strict';
// Our side of install protection. Run on a trusted machine; the private key never goes in the repo or the app.
//   maw-activation keygen                       -> makes the key pair, prints the PUBLIC key for builds
//   maw-activation list                        -> who expires when (ledger of issued codes)
//   maw-activation backup|restore <file>        -> encrypted copy of the private key (needs MAW_BACKUP_PASSPHRASE)
//   maw-activation pubkey                       -> prints the public key again
//   maw-activation issue <scope> [--days 365] [--grace 14] [--note "who for"]   -> prints an activation code
// Key location: OHR_ACTIVATION_KEY_DIR or ~/.ohr-desktop (private key mode 600).
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// One key pair signs codes for every app. Apps built with its public key accept its codes. Override the folder per product if keys must differ.
const dir = process.env.MAW_ACTIVATION_KEY_DIR || process.env.OHR_ACTIVATION_KEY_DIR || path.join(os.homedir(), '.ohr-desktop');
// Scope = what the code unlocks: an https address (becomes its origin) or any app / customer id, e.g. usn-leads.
const scopeOf = (s) => { try { const u = new URL(s); if (/^https?:$/.test(u.protocol)) return u.origin; } catch { /* plain id */ } return s; };
const privPath = path.join(dir, 'activation-private.pem');
const ledgerPath = path.join(dir, 'issued-codes.jsonl');
const pubOf = (priv) => crypto.createPublicKey(priv).export({ format: 'der', type: 'spki' }).toString('base64');
const [cmd, ...rest] = process.argv.slice(2);

function loadPriv() {
  if (!fs.existsSync(privPath)) { console.error(`No private key at ${privPath}. Run: maw-activation keygen`); process.exit(1); }
  return crypto.createPrivateKey(fs.readFileSync(privPath));
}

if (cmd === 'keygen') {
  if (fs.existsSync(privPath)) { console.error(`Refusing to overwrite ${privPath} (existing codes and builds would stop matching).`); process.exit(1); }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const { privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(privPath, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 });
  console.log(`Private key saved to ${privPath}. Back it up somewhere safe and private.\nMAW_ACTIVATION_PUBKEY=${pubOf(privateKey)}`);
} else if (cmd === 'pubkey') {
  console.log(`MAW_ACTIVATION_PUBKEY=${pubOf(loadPriv())}`);
} else if (cmd === 'issue') {
  const url = rest[0];
  if (!url) { console.error('Usage: issue <scope> [--days N] [--grace N] [--note text]'); process.exit(1); }
  const opt = (k) => { const i = rest.indexOf(k); return i > -1 ? rest[i + 1] : undefined; };
  const days = opt('--days');
  const payload = { v: 1, scope: scopeOf(url), iat: Date.now(), id: crypto.randomBytes(6).toString('hex'), note: opt('--note') || undefined };
  const grace = opt('--grace');
  if (days) payload.exp = Date.now() + Number(days) * 86400000;
  if (days && grace) payload.grace = Number(grace);
  const bytes = Buffer.from(JSON.stringify(payload));
  const sig = crypto.sign(null, bytes, loadPriv());
  fs.appendFileSync(ledgerPath, JSON.stringify({ id: payload.id, origin: payload.scope, issued: new Date(payload.iat).toISOString(), expires: payload.exp ? new Date(payload.exp).toISOString() : null, grace: payload.grace || 0, note: payload.note || '' }) + '\n', { mode: 0o600 });
  console.log(`${bytes.toString('base64url')}.${sig.toString('base64url')}`);
  console.error(`Issued code ${payload.id} for ${payload.scope}${payload.exp ? ` (expires ${new Date(payload.exp).toISOString().slice(0, 10)})` : ' (no expiry)'}${payload.grace ? `, then ${payload.grace} grace days` : ''}`);
} else if (cmd === 'list') {
  // Every code we issued, soonest expiry first, so renewals are never a surprise. Only the newest code per hospital counts.
  const rows = fs.existsSync(ledgerPath) ? fs.readFileSync(ledgerPath, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  const latest = new Map();
  for (const r of rows) { const c = latest.get(r.origin); if (!c || r.issued > c.issued) latest.set(r.origin, r); }
  const now = Date.now();
  [...latest.values()].sort((a, b) => String(a.expires).localeCompare(String(b.expires))).forEach((r) => {
    const left = r.expires ? Math.ceil((Date.parse(r.expires) - now) / 86400000) : null;
    console.log(`${r.origin}  ${r.expires ? `expires ${r.expires.slice(0, 10)} (${left < 0 ? `${-left} days ago` : `in ${left} days`}), grace ${r.grace}d` : 'no expiry'}  [${r.id}] ${r.note}`);
  });
  if (!latest.size) console.log('No codes issued yet.');
} else if (cmd === 'backup' || cmd === 'restore') {
  // Encrypted copy of the private key, safe to store in a password manager or shared drive. Passphrase comes from MAW_BACKUP_PASSPHRASE.
  const file = rest[0]; const pass = process.env.MAW_BACKUP_PASSPHRASE;
  if (!file || !pass || pass.length < 12) { console.error(`Usage: MAW_BACKUP_PASSPHRASE=<12+ chars> maw-activation ${cmd} <file>`); process.exit(1); }
  const key = (salt) => crypto.scryptSync(pass, salt, 32);
  if (cmd === 'backup') {
    const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key(salt), iv);
    const enc = Buffer.concat([c.update(fs.readFileSync(privPath)), c.final()]);
    fs.writeFileSync(file, JSON.stringify({ salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: enc.toString('base64') }), { mode: 0o600 });
    console.log(`Encrypted backup written to ${file}`);
  } else {
    if (fs.existsSync(privPath)) { console.error(`Refusing to overwrite ${privPath}.`); process.exit(1); }
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const d = crypto.createDecipheriv('aes-256-gcm', key(Buffer.from(j.salt, 'base64')), Buffer.from(j.iv, 'base64'));
    d.setAuthTag(Buffer.from(j.tag, 'base64'));
    let pem; try { pem = Buffer.concat([d.update(Buffer.from(j.data, 'base64')), d.final()]); } catch { console.error('Wrong passphrase or damaged file.'); process.exit(1); }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(privPath, pem, { mode: 0o600 });
    console.log(`Restored. Public key: MAW_ACTIVATION_PUBKEY=${pubOf(crypto.createPrivateKey(pem))}`);
  }
} else {
  console.error('Commands: keygen | pubkey | issue <url> [--days N] [--grace N] [--note text] | list | backup <file> | restore <file>'); process.exit(1);
}
