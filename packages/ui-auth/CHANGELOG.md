# @mawsoftwares/ui-auth

## 1.1.0

### Minor Changes

- 04abda3: **Security / privacy:** `LoginForm` no longer ships demo data to every product.

  - It used to pre-fill the email `mindsatworksolutions@gmail.com` and the password `password123`, and to print a "Test accounts" box with real email addresses and the demo password, on every login page. Both are gone: the fields start empty and nothing is shown below the form.
  - New optional props `defaultPassword` and `hint` let a local demo app opt in explicitly (the sample apps now pass `demo.test` accounts). `defaultEmail` still exists and now defaults to an empty string.

  Products that relied on the old pre-filled values should pass them explicitly in development only.

### Patch Changes

- Updated dependencies [045547c]
  - @mawsoftwares/ui-web@1.2.0

## 1.0.1

### Patch Changes

- Updated dependencies [20592e0]
  - @mawsoftwares/ui-web@1.1.0

## 1.0.0

### Major Changes

- layout engine

### Patch Changes

- Updated dependencies
  - @mawsoftwares/api-client@1.0.0
  - @mawsoftwares/sdk@1.0.0
  - @mawsoftwares/ui-web@1.0.0

## 0.1.7

### Patch Changes

- Updated dependencies [9e91213]
  - @mawsoftwares/ui-web@0.5.0

## 0.1.6

### Patch Changes

- Updated dependencies [d658aeb]
  - @mawsoftwares/ui-web@0.4.0

## 0.1.5

### Patch Changes

- Updated dependencies [98b0b03]
- Updated dependencies [e1374be]
  - @mawsoftwares/api-client@0.2.2
  - @mawsoftwares/sdk@0.3.0
  - @mawsoftwares/ui-web@0.3.1

## 0.1.4

### Patch Changes

- Updated dependencies [bb4dc84]
- Updated dependencies [bb4dc84]
  - @mawsoftwares/ui-web@0.3.0
  - @mawsoftwares/sdk@0.2.1
  - @mawsoftwares/api-client@0.2.1

## 0.1.3

### Patch Changes

- Updated dependencies
  - @mawsoftwares/ui-web@0.2.1

## 0.1.2

### Patch Changes

- Updated dependencies [74103ab]
  - @mawsoftwares/ui-web@0.2.0
  - @mawsoftwares/api-client@0.2.0
  - @mawsoftwares/sdk@0.2.0

## 0.1.1

### Patch Changes

- 636448d: Prepare packages for GitHub Packages so other product repos can install `@mawsoftwares/*` instead of linking this monorepo locally.
- Updated dependencies [636448d]
  - @mawsoftwares/sdk@0.1.1
  - @mawsoftwares/api-client@0.1.1
  - @mawsoftwares/ui-web@0.1.1
