---
'@mawsoftwares/ui-auth': minor
---

**Security / privacy:** `LoginForm` no longer ships demo data to every product.

- It used to pre-fill the email `mindsatworksolutions@gmail.com` and the password `password123`, and to print a "Test accounts" box with real email addresses and the demo password, on every login page. Both are gone: the fields start empty and nothing is shown below the form.
- New optional props `defaultPassword` and `hint` let a local demo app opt in explicitly (the sample apps now pass `demo.test` accounts). `defaultEmail` still exists and now defaults to an empty string.

Products that relied on the old pre-filled values should pass them explicitly in development only.
