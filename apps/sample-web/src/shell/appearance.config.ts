import type { Appearance } from './appearance';

/**
 * The one place to design the header and buttons. Copy this file + appearance.ts / headerDesign.ts / AppHeader.tsx
 * to any app and the look follows. Only list what you want to change — everything else uses the defaults.
 */
export const appearance: Appearance = {
  header: {
    design: {
      // preset: 'classic' | 'dashboard' | 'searchBar' | 'links' | 'banner'
      preset: 'classic',
      // Override anything on top of the preset, e.g.:
      // right: ['search', 'notifications', 'theme', 'profile'],
      // badges: { notifications: 3 },
      // search: { placeholder: 'Search clients…', width: 320 },
      // links: [{ label: 'Reports', href: '/reports' }, { label: 'Live', live: true }],
      // banner: { background: '#4c1d95', height: 60 },
      // slots: { left: <MyHeaderLeft /> }   // needs a .tsx config file
    },
    // height: 48, padding: '6px 16px', background: 'var(--maw-surface)', shadow: 'none', avatarSize: 24,
  },
  button: {
    // height: 30, padding: '0 12px', fontSize: 13, textTransform: 'none',
    // variants: { primary: { background: '#0a6cff' } },
  },
  // footer: { show: true },          // the "Powered by" page footer is hidden by default
  // splash: { minMs: 900, title: 'Leads', subtitle: 'Sales CRM', logoUrl: '/logo.svg', poweredBy: true },
  // extraCss: '.maw-btn--link { text-decoration: none; }',
};
