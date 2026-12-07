# @mawsoftwares/desktop-activation

Install protection for Electron desktop apps. An installed app refuses to open until it holds an activation code that only we can issue. Codes are signed (Ed25519) and checked offline; each is tied to one app or customer (`scope`), can expire, and can carry a grace period. The same package holds the issuing CLI (`maw-activation`).

## Use it in an app

```bash
pnpm add @mawsoftwares/desktop-activation   # electron is a peer dependency
```

```js
// Electron main process (CommonJS; from ESM/TS use createRequire)
const { createActivationGuard } = require('@mawsoftwares/desktop-activation');

const guard = createActivationGuard({
  appName: 'My App',
  scope: 'usn-leads',                          // what codes are issued for: an https origin or any app id
  publicKey: process.env.MAW_ACTIVATION_PUBKEY, // or write it into the build (package.json / generated constant)
  openApp: () => createMainWindow(),            // your existing window creation
});
app.whenReady().then(() => guard.start());
```

- `start()` opens the app when a valid code is stored, shows the activation window when not, and in grace shows a warning (Continue / Enter new code).
- A packaged build with no `publicKey` refuses to run. Unpackaged development without a key stays open.
- electron-builder: the package is a normal dependency, so it is bundled; no extra `files` entry is needed. electron-vite apps: mark it external in the main build so `activate.html` and `preload.cjs` stay next to `index.cjs`.

## Issue codes (our side)

```bash
npx maw-activation keygen                                   # once; private key in ~/.ohr-desktop (override MAW_ACTIVATION_KEY_DIR)
npx maw-activation pubkey                                   # MAW_ACTIVATION_PUBKEY=... for builds
npx maw-activation issue usn-leads --days 365 --grace 14 --note "who for"
npx maw-activation list                                     # who expires when; renew ~30 days ahead
MAW_BACKUP_PASSPHRASE='<12+ chars>' npx maw-activation backup key.enc   # encrypted copy of the private key
```

Renewal needs no reinstall: send a new code; the app accepts any code from the same key for its scope. One person holds the private key; everyone else only passes codes on. Back it up before the first handover: if it is lost, every installed app must be rebuilt with a new key.

## Limits

A code is not tied to one computer; issue one per install, set `--days`, keep installers private. It gates installing/opening the app; it does not replace the app's own login.

## Tests

`pnpm --filter @mawsoftwares/desktop-activation test` (key generation, scope, expiry, grace, tamper, backup/restore).
