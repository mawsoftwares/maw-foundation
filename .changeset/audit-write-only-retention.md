---
'@mawsoftwares/audit': minor
---

Audit trail rework. `createAuditMiddleware` now records state-changing requests only (POST/PUT/PATCH/DELETE) by default, groups rows by route shape (`/employees/:id` with `resourceId`) and records the outcome; opt reads in with `auditReadPaths`. New `auditChange` writes business events with a redacted field-level before/after diff, and `purgeExpired` / `IAuditStore.deleteOlderThan` add retention. No schema change.
