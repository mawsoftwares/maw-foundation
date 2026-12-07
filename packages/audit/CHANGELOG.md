# @mawsoftwares/audit

## 1.1.0

### Minor Changes

- 0abb5cc: Audit trail rework. `createAuditMiddleware` now records state-changing requests only (POST/PUT/PATCH/DELETE) by default, groups rows by route shape (`/employees/:id` with `resourceId`) and records the outcome; opt reads in with `auditReadPaths`. New `auditChange` writes business events with a redacted field-level before/after diff, and `purgeExpired` / `IAuditStore.deleteOlderThan` add retention. No schema change.

## 1.0.1

### Patch Changes

- Updated dependencies [4832e80]
  - @mawsoftwares/database@1.1.0

## 1.0.0

### Major Changes

- layout engine

### Patch Changes

- Updated dependencies
  - @mawsoftwares/database@1.0.0
  - @mawsoftwares/sdk@1.0.0

## 0.1.5

### Patch Changes

- Updated dependencies [e1374be]
  - @mawsoftwares/sdk@0.3.0
  - @mawsoftwares/database@0.3.1

## 0.1.4

### Patch Changes

- Updated dependencies [d5e7135]
  - @mawsoftwares/database@0.3.0

## 0.1.3

### Patch Changes

- Updated dependencies [bb4dc84]
  - @mawsoftwares/sdk@0.2.1
  - @mawsoftwares/database@0.2.1

## 0.1.2

### Patch Changes

- Updated dependencies [74103ab]
  - @mawsoftwares/database@0.2.0
  - @mawsoftwares/sdk@0.2.0

## 0.1.1

### Patch Changes

- 636448d: Prepare packages for GitHub Packages so other product repos can install `@mawsoftwares/*` instead of linking this monorepo locally.
- Updated dependencies [636448d]
  - @mawsoftwares/sdk@0.1.1
  - @mawsoftwares/database@0.1.1
