/**
 * Application typography: a per-user font and text size (top-bar account menu), plus an optional theme-published
 * default. The published choice lives INSIDE the shared theme's design.md (the record every user already loads):
 *
 *   typography:
 *     body-md:  { fontFamily, fontSize }   -> body font + size step
 *     display:  { fontFamily }             -> heading / number font
 *
 * `applyTypography` writes CSS variables / zoom on <html>. Same mechanism as the hospital app. Unlike the hospital
 * app nothing is forced: until a theme or the user picks a font, the app keeps its own look.
 */

export interface FontOption {
  readonly name: string;
  readonly kind: 'sans' | 'serif';
  /** Google Fonts `family=` value. */
  readonly spec: string;
}

export const DEFAULT_BODY_FONT = 'Atkinson Hyperlegible';
export const DEFAULT_DISPLAY_FONT = 'Atkinson Hyperlegible';

export const BODY_FONTS: readonly FontOption[] = [
  // Built for readability: Atkinson Hyperlegible (Braille Institute, low-vision design), Lexend (reading-fluency design).
  { name: 'Atkinson Hyperlegible', kind: 'sans', spec: 'Atkinson+Hyperlegible:wght@400;700' },
  { name: 'Lexend', kind: 'sans', spec: 'Lexend:wght@400;500;600;700' },
  { name: 'Plus Jakarta Sans', kind: 'sans', spec: 'Plus+Jakarta+Sans:wght@400;500;600;700;800' },
  { name: 'Inter', kind: 'sans', spec: 'Inter:wght@400;500;600;700;800' },
  { name: 'Manrope', kind: 'sans', spec: 'Manrope:wght@400;500;600;700;800' },
  { name: 'DM Sans', kind: 'sans', spec: 'DM+Sans:wght@400;500;600;700' },
  { name: 'Poppins', kind: 'sans', spec: 'Poppins:wght@400;500;600;700' },
  { name: 'Nunito Sans', kind: 'sans', spec: 'Nunito+Sans:wght@400;500;600;700;800' },
  { name: 'Source Sans 3', kind: 'sans', spec: 'Source+Sans+3:wght@400;500;600;700' },
  { name: 'Space Grotesk', kind: 'sans', spec: 'Space+Grotesk:wght@400;500;600;700' },
  { name: 'Outfit', kind: 'sans', spec: 'Outfit:wght@400;500;600;700' },
  { name: 'Lora', kind: 'serif', spec: 'Lora:wght@400;500;600;700' },
];

export const DISPLAY_FONTS: readonly FontOption[] = [
  { name: 'Atkinson Hyperlegible', kind: 'sans', spec: 'Atkinson+Hyperlegible:wght@400;700' },
  { name: 'Lexend', kind: 'sans', spec: 'Lexend:wght@500;600;700' },
  { name: 'Fraunces', kind: 'serif', spec: 'Fraunces:opsz,wght,SOFT@9..144,500..700,0..100' },
  { name: 'Playfair Display', kind: 'serif', spec: 'Playfair+Display:wght@500;600;700' },
  { name: 'DM Serif Display', kind: 'serif', spec: 'DM+Serif+Display' },
  { name: 'Lora', kind: 'serif', spec: 'Lora:wght@500;600;700' },
  { name: 'Space Grotesk', kind: 'sans', spec: 'Space+Grotesk:wght@500;600;700' },
  { name: 'Outfit', kind: 'sans', spec: 'Outfit:wght@500;600;700' },
  { name: 'Sora', kind: 'sans', spec: 'Sora:wght@500;600;700' },
  { name: 'Plus Jakarta Sans', kind: 'sans', spec: 'Plus+Jakarta+Sans:wght@500;600;700;800' },
];

export type TextSize = 'compact' | 'comfortable' | 'large' | 'xlarge';
export const DEFAULT_SIZE: TextSize = 'comfortable';
/** The four text sizes from smallest to largest: the A- / A+ buttons move one step along this list and stop at either end. */
export const SIZE_ORDER: readonly TextSize[] = ['compact', 'comfortable', 'large', 'xlarge'];
/** One step smaller (-1) or larger (+1); never goes past the first or the last size. */
export function stepSize(current: TextSize, delta: -1 | 1): TextSize {
  const i = SIZE_ORDER.indexOf(current);
  return SIZE_ORDER[Math.min(SIZE_ORDER.length - 1, Math.max(0, i + delta))] ?? current;
}

/** Body font size (px) written to the theme for each step. */
const SIZE_BASE: Readonly<Record<TextSize, number>> = { compact: 14, comfortable: 15, large: 16, xlarge: 18 };
export const SIZE_LABELS: Readonly<Record<TextSize, string>> = { compact: 'Compact', comfortable: 'Comfortable', large: 'Large', xlarge: 'Extra large' };

export interface Typography {
  readonly bodyFont: string;
  readonly displayFont: string;
  readonly size: TextSize;
  /** True when the theme itself names a catalogue body font; otherwise the app's own font is left alone. */
  readonly bodyFromTheme: boolean;
}

export const DEFAULT_TYPOGRAPHY: Typography = { bodyFont: DEFAULT_BODY_FONT, displayFont: DEFAULT_DISPLAY_FONT, size: DEFAULT_SIZE, bodyFromTheme: false };

const SIZE_BY_BASE: Readonly<Record<string, TextSize>> = { '14px': 'compact', '15px': 'comfortable', '16px': 'large', '18px': 'xlarge' };

/* ── design.md front-matter editing (canonical YAML written by normalizeDesignMarkdown) ───────────────────────────── */

function frontMatterEnd(lines: string[]): number {
  if (lines[0]?.trim() !== '---') return -1;
  for (let i = 1; i < lines.length; i++) if (lines[i]?.trim() === '---') return i;
  return -1;
}

/** Range [start, end) of the children of `header` (a `key:` line) inside lines[from, to). */
function childRange(lines: string[], header: string, indent: number, from: number, to: number): { at: number; end: number } | null {
  const pad = ' '.repeat(indent);
  for (let i = from; i < to; i++) {
    if (lines[i] === `${pad}${header}:`) {
      let end = i + 1;
      while (end < to && (lines[end] ?? '').startsWith(`${pad} `)) end++;
      return { at: i, end };
    }
  }
  return null;
}

export function readToken(designMd: string, section: string, key: string): string | undefined {
  const lines = designMd.split('\n');
  const fm = frontMatterEnd(lines);
  if (fm < 0) return undefined;
  const typo = childRange(lines, 'typography', 0, 1, fm);
  if (!typo) return undefined;
  const sec = childRange(lines, section, 2, typo.at + 1, typo.end);
  if (!sec) return undefined;
  for (let i = sec.at + 1; i < sec.end; i++) {
    const m = new RegExp(`^ {4}${key}:\\s*"?([^"]*)"?\\s*$`).exec(lines[i] ?? '');
    if (m) return m[1];
  }
  return undefined;
}

export function writeToken(designMd: string, section: string, key: string, value: string): string {
  const lines = designMd.split('\n');
  const fm = frontMatterEnd(lines);
  if (fm < 0) return designMd;
  const entry = `    ${key}: "${value}"`;
  const typo = childRange(lines, 'typography', 0, 1, fm);
  if (!typo) {
    lines.splice(fm, 0, 'typography:', `  ${section}:`, entry);
    return lines.join('\n');
  }
  const sec = childRange(lines, section, 2, typo.at + 1, typo.end);
  if (!sec) {
    lines.splice(typo.end, 0, `  ${section}:`, entry);
    return lines.join('\n');
  }
  for (let i = sec.at + 1; i < sec.end; i++) {
    if ((lines[i] ?? '').startsWith(`    ${key}:`)) {
      lines[i] = entry;
      return lines.join('\n');
    }
  }
  lines.splice(sec.end, 0, entry);
  return lines.join('\n');
}

export function readTypography(designMd: string): Typography {
  const body = readToken(designMd, 'body-md', 'fontFamily');
  const bodyFont = body === undefined ? DEFAULT_BODY_FONT : (body.split(',')[0] ?? '').replace(/['"]/g, '').trim() || DEFAULT_BODY_FONT;
  const display = readToken(designMd, 'display', 'fontFamily')?.split(',')[0]?.replace(/['"]/g, '').trim();
  const size = SIZE_BY_BASE[readToken(designMd, 'body-md', 'fontSize') ?? ''] ?? DEFAULT_SIZE;
  const inCatalogue = BODY_FONTS.some((f) => f.name === bodyFont);
  return { bodyFont: inCatalogue ? bodyFont : DEFAULT_BODY_FONT, displayFont: display || DEFAULT_DISPLAY_FONT, size, bodyFromTheme: body !== undefined && inCatalogue };
}

export function writeTypography(designMd: string, t: Typography): string {
  let out = writeToken(designMd, 'body-md', 'fontFamily', t.bodyFont);
  out = writeToken(out, 'body-md', 'fontSize', `${SIZE_BASE[t.size]}px`);
  return writeToken(out, 'display', 'fontFamily', t.displayFont);
}

/* ── Applying to the page ─────────────────────────────────────────────────────────────────────────────────────────── */

const loadedFonts = new Set<string>();

/** Loads a Google font on demand. */
export function ensureFont(name: string): void {
  if (loadedFonts.has(name) || typeof document === 'undefined') return;
  const option = [...BODY_FONTS, ...DISPLAY_FONTS].find((f) => f.name === name);
  if (!option) return; // only catalogue fonts are ever requested
  loadedFonts.add(name);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${option.spec}&display=swap`;
  document.head.appendChild(link);
}

const stack = (name: string): string => {
  const kind = [...BODY_FONTS, ...DISPLAY_FONTS].find((f) => f.name === name)?.kind ?? 'sans';
  return `'${name}', ${kind === 'serif' ? "Georgia, 'Times New Roman', serif" : "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"}`;
};

/**
 * Whole-interface scale per size step. Much of the UI is sized in fixed pixels (buttons, breadcrumbs, badges, sidebar),
 * which a font-size variable cannot reach, so the size step scales everything the way browser zoom does.
 */
const ZOOM: Readonly<Record<TextSize, number>> = { compact: 0.93, comfortable: 1, large: 1.1, xlarge: 1.25 };

/* ── Per-user choice (top bar menu): font and text size on this device, over the theme's own typography ─────────────── */

export interface UserTypography { readonly font?: string; readonly size?: TextSize }
const USER_KEY = 'maw-user-typography';
const listeners = new Set<() => void>();
let lastTheme: Typography = DEFAULT_TYPOGRAPHY;
let userCache: UserTypography | undefined;

export function readUserTypography(): UserTypography {
  if (userCache !== undefined) return userCache;
  try {
    const raw = JSON.parse(window.localStorage.getItem(USER_KEY) ?? '{}') as { font?: unknown; size?: unknown };
    const font = typeof raw.font === 'string' && BODY_FONTS.some((f) => f.name === raw.font) ? raw.font : undefined;
    const size = typeof raw.size === 'string' && raw.size in ZOOM ? (raw.size as TextSize) : undefined;
    userCache = { ...(font !== undefined ? { font } : {}), ...(size !== undefined ? { size } : {}) };
  } catch { userCache = {}; }
  return userCache;
}

/** Saves the user's choice (an empty object goes back to the theme's font and size) and applies it at once. */
export function setUserTypography(next: UserTypography): void {
  userCache = next;
  try { if (next.font === undefined && next.size === undefined) window.localStorage.removeItem(USER_KEY); else window.localStorage.setItem(USER_KEY, JSON.stringify(next)); } catch { /* choice not remembered */ }
  applyTypography(lastTheme);
  for (const l of listeners) l();
}
export const subscribeUserTypography = (l: () => void): (() => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const themeTypography = (): Typography => lastTheme;

/** Inline `!important` so it wins over both the stylesheet and the tenant brand's inline variables. The user's own choice wins over the theme. */
export function applyTypography(theme: Typography): void {
  if (typeof document === 'undefined') return;
  lastTheme = theme;
  const user = readUserTypography();
  const t: Typography = {
    ...theme,
    ...(user.font !== undefined ? { bodyFont: user.font, bodyFromTheme: true, ...(DISPLAY_FONTS.some((f) => f.name === user.font) ? { displayFont: user.font } : {}) } : {}),
    ...(user.size !== undefined ? { size: user.size } : {}),
  };
  const root = document.documentElement.style;
  if (t.bodyFromTheme) {
    ensureFont(t.bodyFont);
    ensureFont(t.displayFont);
    root.setProperty('--maw-font-family', stack(t.bodyFont), 'important');
    root.setProperty('--font-display', stack(t.displayFont), 'important');
  } else {
    root.removeProperty('--maw-font-family');
    root.removeProperty('--font-display');
  }
  root.setProperty('zoom', String(ZOOM[t.size]));
  // `vh` is not scaled by `zoom`, so a 100vh shell grows taller than the window at zoom > 1 and pushes the sidebar
  // footer off screen. `--maw-app-vh` is the viewport height in zoomed CSS px; the library shell reads --maw-shell-height.
  root.setProperty('--maw-app-vh', `calc(100vh / ${ZOOM[t.size]})`);
  root.setProperty('--maw-app-vw', `calc(100vw / ${ZOOM[t.size]})`); // same for widths (`vw` ignores the zoom)
  root.setProperty('--maw-shell-height', 'var(--maw-app-vh)');
}
