'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { verifyCode } = require('../verify.cjs');

const cli = path.join(__dirname, '..', 'bin', 'maw-activation.cjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maw-act-'));
const env = { ...process.env, MAW_ACTIVATION_KEY_DIR: dir, MAW_BACKUP_PASSPHRASE: 'a-long-test-passphrase' };
const run = (...a) => execFileSync('node', [cli, ...a], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

execFileSync('node', [cli, 'keygen'], { env, stdio: 'ignore' });
const publicKeyB64 = run('pubkey').split('=')[1];
const check = (code, scope = 'usn-leads', now) => verifyCode(code, { publicKeyB64, scope, now });

test('valid code opens', () => assert.equal(check(run('issue', 'usn-leads', '--days', '30')).ok, true));
test('https scope is normalised to its origin', () => assert.equal(check(run('issue', 'https://h.example.com/app', '--days', '30'), 'https://h.example.com').ok, true));
test('other scope is refused', () => assert.match(check(run('issue', 'maw-hub')).reason, /different app/));
test('tampered code is refused', () => { const c = run('issue', 'usn-leads'); assert.equal(check(c.slice(0, -2) + (c.endsWith('AA') ? 'BB' : 'AA')).ok, false); });
test('junk is refused', () => assert.equal(check('abc').ok, false));
test('expired with no grace is refused', () => assert.equal(check(run('issue', 'usn-leads', '--days', '1'), 'usn-leads', Date.now() + 3 * 86400000).ok, false));
test('grace window opens with days left, then locks', () => {
  const c = run('issue', 'usn-leads', '--days', '1', '--grace', '7');
  const r = check(c, 'usn-leads', Date.now() + 3 * 86400000);
  assert.equal(r.ok, true); assert.equal(r.grace, true); assert.ok(r.daysLeft >= 4 && r.daysLeft <= 5);
  assert.equal(check(c, 'usn-leads', Date.now() + 10 * 86400000).ok, false);
});
test('codes without a scope key but with legacy origin still verify', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const bytes = Buffer.from(JSON.stringify({ v: 1, origin: 'https://old.example.com' }));
  const code = `${bytes.toString('base64url')}.${crypto.sign(null, bytes, privateKey).toString('base64url')}`;
  assert.equal(verifyCode(code, { publicKeyB64: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), scope: 'https://old.example.com' }).ok, true);
});
test('list shows issued codes; backup then restore round-trips the key', () => {
  assert.match(run('list'), /usn-leads/);
  const f = path.join(dir, 'k.enc'); run('backup', f);
  fs.rmSync(path.join(dir, 'activation-private.pem'));
  run('restore', f);
  assert.equal(run('pubkey').split('=')[1], publicKeyB64);
});
