/**
 * Shared app chrome appearance — header + buttons — configured from one place.
 *
 * This file is identical in every app (BASE, leads, inventory, servicerequest, customer, technician).
 * Design the header/buttons once in `appearance.config.ts`, copy both files to a new app, done.
 *
 * Everything maps onto CSS variables the UI kit already reads (`--maw-shell-header-*`,
 * `--maw-comp-shell-header-padding`, `--maw-comp-buttons-*`), so no kit code changes. The values are written
 * into one <style> tag with `!important`, so they win over the tenant theme.
 *
 * From outside the code you can also:
 *   - call `setAppearance({ button: { height: 28 } })` at runtime (merged on top of the config), or
 *   - set `window.__APP_APPEARANCE__ = {...}` before the bundle loads (e.g. from index.html / a host app).
 */

import type { HeaderDesign } from './headerDesign';

type Size = string | number;

export interface HeaderAppearance {
  /** Header row height. */
  height?: Size;
  /** CSS padding, e.g. '6px 16px'. */
  padding?: string;
  background?: string;
  color?: string;
  borderColor?: string;
  /** Any CSS box-shadow; 'none' removes it. */
  shadow?: string;
  /** Avatar diameter in the top-right account chip. */
  avatarSize?: number;
  /** Show the user's name next to the avatar. */
  showName?: boolean;
  /** Max width of the account chip. */
  chipMaxWidth?: Size;
  /** Full header design (layout, search, links, icons, banner…) — see headerDesign.ts. */
  design?: HeaderDesign;
}

export interface ButtonAppearance {
  height?: Size;
  /** CSS padding, e.g. '0 12px'. */
  padding?: string;
  fontSize?: Size;
  fontWeight?: number | string;
  borderRadius?: Size;
  /** 'none' | 'uppercase' | 'capitalize' */
  textTransform?: string;
  /** Per-variant overrides (primary, secondary, outline, ghost, link, destructive). */
  variants?: Partial<Record<
    'primary' | 'secondary' | 'outline' | 'ghost' | 'link' | 'destructive',
    Omit<ButtonAppearance, 'variants'> & { background?: string; color?: string; border?: string }
  >>;
}

export interface FooterAppearance {
  /** The kit's "Powered by" footer under the page content. Hidden by default — the credit lives on the splash screen. */
  show?: boolean;
}

export interface PageAppearance {
  /** Hide the big title + description block each page draws at its top — the top bar already shows the page title. Default true. */
  hideTitle?: boolean;
}

export interface SplashAppearance {
  enabled?: boolean;
  /** Keep the splash up at least this long, so it doesn't just flash. */
  minMs?: number;
  /** Defaults to the page <title>. */
  title?: string;
  subtitle?: string;
  /** Image shown above the title; defaults to a plain brand mark. */
  logoUrl?: string;
  /** "Powered by MINDS AT WORK" at the bottom of the splash. */
  poweredBy?: boolean;
}

export interface Appearance {
  header?: HeaderAppearance;
  button?: ButtonAppearance;
  footer?: FooterAppearance;
  splash?: SplashAppearance;
  page?: PageAppearance;
  /** Raw extra CSS appended last — the escape hatch for anything not covered above. */
  extraCss?: string;
}

export const DEFAULT_APPEARANCE: Required<Pick<Appearance, 'header' | 'button' | 'footer' | 'splash' | 'page'>> = {
  header: {
    height: 48,
    padding: '6px 16px',
    avatarSize: 30,
    showName: true,
    chipMaxWidth: 200,
  },
  button: {
    height: 30,
    padding: '0 12px',
    fontSize: 13,
    fontWeight: 500,
    borderRadius: 6,
    textTransform: 'none',
  },
  footer: { show: false },
  splash: { enabled: true, minMs: 900, poweredBy: true },
  page: { hideTitle: true },
};

const px = (v: Size): string => (typeof v === 'number' ? `${v}px` : v);

let current: Appearance = {};
let base: Appearance = {};
const listeners = new Set<() => void>();

function merge(a: Appearance, b: Appearance): Appearance {
  return {
    header: { ...a.header, ...b.header },
    button: {
      ...a.button,
      ...b.button,
      variants: { ...a.button?.variants, ...b.button?.variants },
    },
    footer: { ...a.footer, ...b.footer },
    splash: { ...a.splash, ...b.splash },
    page: { ...a.page, ...b.page },
    extraCss: [a.extraCss, b.extraCss].filter(Boolean).join('\n') || undefined,
  };
}

function buildCss(a: Appearance): string {
  const h = a.header ?? {};
  const b = a.button ?? {};
  const vars: string[] = [];
  const set = (name: string, v: Size | undefined): void => {
    if (v !== undefined && v !== '') vars.push(`${name}:${typeof v === 'number' ? px(v) : v} !important;`);
  };

  set('--maw-layout-shell-header-height', h.height);
  set('--maw-comp-shell-header-padding', h.padding);
  set('--maw-shell-header-bg', h.background);
  set('--maw-shell-header-fg', h.color);
  set('--maw-shell-header-border', h.borderColor);

  set('--maw-comp-buttons-height', b.height);
  set('--maw-comp-buttons-padding', b.padding);
  set('--maw-comp-buttons-font-size', b.fontSize);
  set('--maw-comp-buttons-font-weight', b.fontWeight);
  set('--maw-comp-buttons-border-radius', b.borderRadius);
  // Legacy `medium-*` tokens the primary alias reads.
  set('--maw-comp-buttons-medium-height', b.height);
  set('--maw-comp-buttons-medium-font-size', b.fontSize);

  for (const [variant, v] of Object.entries(b.variants ?? {})) {
    if (v === undefined) continue;
    const p = `--maw-comp-buttons-${variant}`;
    set(`${p}-height`, v.height);
    set(`${p}-padding`, v.padding);
    set(`${p}-font-size`, v.fontSize);
    set(`${p}-font-weight`, v.fontWeight);
    set(`${p}-border-radius`, v.borderRadius);
    set(`${p}-background`, v.background);
    set(`${p}-text-color`, v.color);
    set(`${p}-border`, v.border);
  }

  let css = `:root{${vars.join('')}}`;
  // The kit hard-codes `uppercase` inline, so only !important on the class can change it.
  if (b.textTransform !== undefined) css += `.maw-btn{text-transform:${b.textTransform} !important;}`;
  if (h.shadow !== undefined) css += `.maw-shell-chrome{box-shadow:${h.shadow} !important;}`;
  // The kit's footer has no class; it is always the sibling after <main>.
  if (a.footer?.show !== true) css += 'main ~ footer{display:none !important;}';
  // Pages draw their own <h1> (+ description <p>); hide that block, and its wrapper when it holds nothing else.
  if (a.page?.hideTitle !== false) {
    css += 'main div:has(> h1):not(:has(> :not(h1, p))){display:none !important;}main h1,main h1 + p{display:none !important;}';
  }
  if (a.extraCss) css += `\n${a.extraCss}`;
  return css;
}

function render(): void {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('app-appearance') as HTMLStyleElement | null;
  if (el === null) {
    el = document.createElement('style');
    el.id = 'app-appearance';
    document.head.appendChild(el);
  }
  el.textContent = buildCss(current);
  listeners.forEach((l) => l());
}

/** Call once at startup (main.tsx) with the app's design from `appearance.config.ts`. */
export function initAppearance(config: Appearance = {}): void {
  const injected = (typeof window !== 'undefined'
    ? (window as unknown as { __APP_APPEARANCE__?: Appearance }).__APP_APPEARANCE__
    : undefined) ?? {};
  base = merge(merge(DEFAULT_APPEARANCE, config), injected);
  current = base;
  render();
}

/** Change the look at runtime; merged over the startup config. Pass `{}` fields only for what changes. */
export function setAppearance(patch: Appearance): void {
  current = merge(current, patch);
  render();
}

export function resetAppearance(): void {
  current = base;
  render();
}

export function getAppearance(): Appearance {
  return current;
}

export function subscribeAppearance(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
