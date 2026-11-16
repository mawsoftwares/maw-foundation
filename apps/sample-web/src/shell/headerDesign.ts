import type { ReactNode } from 'react';

/**
 * Header design vocabulary. A header is: a LEFT block, a CENTER block and a RIGHT list of items.
 * Pick a `preset`, then override any field. Identical in every app.
 */
export type HeaderItem = 'search' | 'notifications' | 'messages' | 'theme' | 'settings' | 'profile' | (string & {});

export interface HeaderLink {
  label: string;
  /** Path passed to navigate(), e.g. '/reports'. */
  href?: string;
  /** Small red dot before the label (a "live" marker). */
  live?: boolean;
}

export interface HeaderDesign {
  preset?: keyof typeof HEADER_PRESETS;
  /** 'bar' = the normal header inside the content column. 'banner' = full-width bar above the sidebar (logo + search + profile). */
  layout?: 'bar' | 'banner';
  /** Show the breadcrumb strip below the top bar. Users can toggle it from the account menu. Default true. */
  breadcrumbs?: boolean;
  left?: 'breadcrumbs' | 'title' | 'logo' | 'search' | 'none';
  /** Small line under the title: 'date' | 'datetime' | 'none' | any text. */
  subtitle?: 'date' | 'datetime' | 'none' | (string & {});
  center?: 'search' | 'links' | 'none';
  /** Items on the right, in order. Unknown keys are looked up in `slots`. */
  right?: HeaderItem[];
  search?: {
    placeholder?: string;
    shape?: 'pill' | 'rounded' | 'underline';
    fill?: 'muted' | 'surface' | 'outline';
    width?: number | string;
    onSearch?: (query: string) => void;
  };
  links?: HeaderLink[];
  /** Count bubbles on icon buttons, e.g. { notifications: 12 }. */
  badges?: Partial<Record<string, number>>;
  /** Account area: avatar + name chip, avatar only, or plain name over role. */
  profile?: 'chip' | 'avatar' | 'nameRole';
  iconButton?: 'round' | 'square' | 'plain';
  banner?: {
    height?: number;
    background?: string;
    color?: string;
    /** Logo node; defaults to the app title as text. */
    logo?: ReactNode;
  };
  /** Click handler for icon items (notifications, messages, …); default does nothing. */
  onItemClick?: (key: string) => void;
  /** Custom nodes: `slots.left`, `slots.center` replace those blocks; any other key is a custom `right` item. */
  slots?: Record<string, ReactNode>;
}

export const HEADER_PRESETS = {
  /** Breadcrumbs left, account chip right (the original look). */
  classic: { layout: 'bar', left: 'breadcrumbs', center: 'none', right: ['profile'], profile: 'avatar' },
  /** Page title + date, then search, bell and avatar. */
  dashboard: {
    layout: 'bar', left: 'title', subtitle: 'datetime', center: 'none',
    right: ['search', 'notifications', 'profile'], profile: 'avatar', iconButton: 'plain',
    search: { shape: 'pill', fill: 'outline', width: 200 },
  },
  /** Big centred pill search, message + bell icons, avatar. */
  searchBar: {
    layout: 'bar', left: 'title', subtitle: 'none', center: 'search',
    right: ['messages', 'notifications', 'profile'], profile: 'avatar', iconButton: 'round',
    search: { shape: 'pill', fill: 'muted', width: 420, placeholder: 'Search anything' },
  },
  /** Search left, text links centre, round badge icons right. */
  links: {
    layout: 'bar', left: 'search', center: 'links',
    right: ['notifications', 'messages', 'settings'], profile: 'avatar', iconButton: 'round',
    search: { shape: 'pill', fill: 'muted', width: 260, placeholder: 'Find something here…' },
  },
  /** Full-width coloured bar: logo, centred search, name/role + avatar. */
  banner: {
    layout: 'banner', left: 'title', subtitle: 'none', center: 'search',
    right: ['profile'], profile: 'nameRole', iconButton: 'round',
    search: { shape: 'pill', fill: 'surface', width: 420 },
    banner: { height: 56, background: 'var(--maw-brand)', color: 'var(--maw-brandContrast, #fff)' },
  },
} as const satisfies Record<string, HeaderDesign>;

export function resolveHeaderDesign(design: HeaderDesign | undefined): HeaderDesign {
  const preset: HeaderDesign = HEADER_PRESETS[design?.preset ?? 'classic'];
  return {
    ...preset,
    ...design,
    search: { ...preset.search, ...design?.search },
    banner: { ...preset.banner, ...design?.banner },
  };
}
