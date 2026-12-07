# App chrome: header, top bar, buttons

Everything here is **identical in every app** (BASE, leads, inventory, servicerequest, customer, technician).
You never edit these shared files to restyle one app — you edit `appearance.config.ts` (app-wide) or call
`usePageToolbar` (one page).

## 1. Restyle the whole app — `appearance.config.ts`

```ts
export const appearance: Appearance = {
  header: {
    design: { preset: 'searchBar', right: ['notifications', 'profile'], badges: { notifications: 3 } },
    height: 52,
  },
  button: { height: 30, fontSize: 13, variants: { primary: { background: '#0a6cff' } } },
};
```

Presets: `classic` · `dashboard` · `searchBar` · `links` · `banner`. Anything you add overrides the preset.

| Option (`header.design`) | Values |
|---|---|
| `preset` | start point (above) |
| `layout` | `'bar'` (normal) · `'banner'` (full-width coloured bar above the sidebar) |
| `left` | `'title'` · `'breadcrumbs'` · `'search'` · `'none'` |
| `subtitle` | `'date'` · `'datetime'` · `'none'` · any text |
| `center` | `'search'` · `'links'` · `'none'` |
| `right` | ordered list of `'search' 'notifications' 'messages' 'theme' 'settings' 'profile'` or your own `slots` key |
| `profile` | `'chip'` (avatar + name) · `'avatar'` · `'nameRole'` |
| `iconButton` | `'round'` · `'square'` · `'plain'` |
| `breadcrumbs` | `true` / `false` — strip below the top bar (users can toggle it in the avatar menu) |
| `badges` | `{ notifications: 12 }` |
| `search` / `links` / `banner` | placeholder, width, shape · `[{ label, href, live }]` · background, color, height, logo |
| `slots` | `{ left, center, myItem }` — your own React nodes |

Other keys under `header`: `height`, `padding`, `background`, `color`, `borderColor`, `shadow`, `avatarSize`.
`button`: `height`, `padding`, `fontSize`, `fontWeight`, `borderRadius`, `textTransform`, `variants`.
`extraCss`: raw CSS, last resort.

At runtime: `setAppearance({ button: { height: 28 } })`, or set `window.__APP_APPEARANCE__` before the bundle loads.

### Footer and splash

- The kit's "Powered by MINDS AT WORK" page footer is **hidden by default** (`footer: { show: true }` brings it back).
- The credit now shows on the **splash screen** (`Splash.tsx`): app name, spinner, and "Powered by" at the bottom. Set
  `splash: { title, subtitle, logoUrl, minMs, poweredBy, enabled }`. `index.html` has a matching static splash that shows
  before the JS bundle loads — change its title text there per app.

## 2. Design one page — `usePageToolbar`

Call it in any page component. The header shows it while the page is open and clears it on leave.

```tsx
usePageToolbar({
  title: 'Users',
  count: `${total} users`,
  search: { value: query, onChange: setQuery, placeholder: 'Search users…' },
  filters: [
    { key: 'status', label: 'Status', type: 'select', value: status, defaultValue: 'ALL', onChange: setStatus, options },
  ],
  actions: [{ key: 'new', label: 'New user', icon: 'plus', onClick: openCreate }],
  design: { breadcrumbs: false },          // optional: change the header just for this page
});
```

Filter types: `select` · `chips` (single choice pills) · `multi` · `text` · `date`.
Actions: `icon` (`'plus'` `'upload'` `'filter'` `'search'` or a node), `variant`, `compact` (icon only), `loading`, `disabled`.
`extra` takes any node (view toggles, export menu). `design` is merged over the app design; naming a `preset`
there starts clean from that preset.

**List pages:** import `ListPage` from `shell/ListPage` instead of `@mawsoftwares/ui-web` — same props, and it
does the `usePageToolbar` call for you. Add `filters={[…]}` for the Filter panel.

## 3. Wiring a new app (once)

1. Copy this whole `shell/` folder.
2. `main.tsx`: `initAppearance(appearance)`, wrap the app in `<SplashGate>`, and use `<SplashScreen />` as the `BrandProvider` `loadingFallback`.
3. `App.tsx`:
   ```tsx
   <HeaderFrame title={APP_NAME}>
     <AppShell sidebar={…} header={<HeaderLeft />} actions={<HeaderRight />}>
       <CrumbStrip />
       …
     </AppShell>
   </HeaderFrame>
   ```
   Phone shells use `PhoneHeaderTitle`, `PhoneToolbarControls`, `PhoneSearchRow` (see customer / technician `PortalShell.tsx`).

## File map

| File | Role |
|---|---|
| `appearance.config.ts` | **the file you edit** — this app's design |
| `appearance.ts` | applies header/button settings as CSS; `setAppearance` |
| `headerDesign.ts` | option types + the presets |
| `useHeaderDesign.ts` | the design in effect (app + page override) |
| `pageToolbar.ts` | `usePageToolbar` and its types |
| `AppHeader.tsx` | `HeaderLeft`, `HeaderRight`, `HeaderFrame`, `CrumbStrip` |
| `ToolbarParts.tsx` | title, search, Filter panel, action buttons, phone pieces |
| `ListPage.tsx` | drop-in list page that feeds the toolbar |
| `TopBarActions.tsx` | the account menu (per-app extras live here) |
| `Splash.tsx` | splash screen + `SplashGate` (min display time) |
| `breadcrumbPref.ts`, `headerIcons.tsx` | breadcrumb on/off preference · icon set |
