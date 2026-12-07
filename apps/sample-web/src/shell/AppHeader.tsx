import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useBrand, useNavigation } from '@mawsoftwares/ui-web';
import type { HeaderDesign, HeaderItem } from './headerDesign';
import { useHeaderDesign } from './useHeaderDesign';
import { TopBarActions } from './TopBarActions';
import { Svg } from './headerIcons';
import { usePageToolbarState } from './pageToolbar';
import { useShowBreadcrumbs } from './breadcrumbPref';
import { ToolbarRight, ToolbarSearch, ToolbarTitle } from './ToolbarParts';

/**
 * Configurable header. Wire it once in App.tsx:
 *
 *   <HeaderFrame title={APP_NAME}>
 *     <AppShell header={<HeaderLeft />} actions={<HeaderRight />}> … </AppShell>
 *   </HeaderFrame>
 *
 * and design it in appearance.config.ts (`header.design`). Same files in every app.
 */

function IconButton({ name, label, design, onClick }: { name: string; label: string; design: HeaderDesign; onClick?: () => void }): ReactNode {
  const count = design.badges?.[name];
  const kind = design.iconButton ?? 'round';
  const box: CSSProperties = {
    position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    width: 34, height: 34, cursor: 'pointer', color: 'var(--maw-fgMuted)',
    border: kind === 'plain' ? 'none' : '1px solid var(--maw-border)',
    background: kind === 'plain' ? 'transparent' : 'var(--maw-surface)',
    borderRadius: kind === 'square' ? 8 : '50%',
  };
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} style={box}>
      <Svg name={name} />
      {count !== undefined && count > 0 && (
        <span style={{
          position: 'absolute', top: -4, right: -4, minWidth: 16, height: 16, padding: '0 4px', borderRadius: 8,
          background: 'var(--maw-brand)', color: 'var(--maw-brandContrast, #fff)', fontSize: 10, fontWeight: 700,
          display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box',
        }}>{count > 99 ? '99+' : count}</span>
      )}
    </button>
  );
}

function SearchBox({ design }: { design: HeaderDesign }): ReactNode {
  const s = design.search ?? {};
  const [q, setQ] = useState('');
  const shape = s.shape ?? 'pill';
  const fill = s.fill ?? 'muted';
  const submit = (): void => {
    s.onSearch?.(q);
    window.dispatchEvent(new CustomEvent('app:search', { detail: q }));
  };
  return (
    <label style={{
      display: 'flex', alignItems: 'center', gap: 8, height: 34, padding: '0 12px', boxSizing: 'border-box',
      width: s.width ?? 240, maxWidth: '100%', minWidth: 0, color: 'var(--maw-fgMuted)',
      borderRadius: shape === 'pill' ? 999 : shape === 'rounded' ? 8 : 0,
      background: fill === 'muted' ? 'var(--maw-bgMuted)' : fill === 'surface' ? 'var(--maw-surface)' : 'transparent',
      border: shape === 'underline' ? 'none' : fill === 'outline' ? '1px solid var(--maw-fg)' : '1px solid transparent',
      borderBottom: shape === 'underline' ? '1px solid var(--maw-border)' : undefined,
    }}>
      <Svg name="search" size={16} />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
        placeholder={s.placeholder ?? 'Search'}
        aria-label="Search"
        style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', color: 'var(--maw-fg)', fontSize: 'var(--maw-text-sm)', fontFamily: 'inherit' }}
      />
    </label>
  );
}

function Links({ design }: { design: HeaderDesign }): ReactNode {
  const { navigate } = useNavigation();
  return (
    <nav style={{ display: 'flex', alignItems: 'center', gap: 20, whiteSpace: 'nowrap' }}>
      {(design.links ?? []).map((l) => (
        <a
          key={l.label}
          href={l.href ?? '#'}
          onClick={(e) => { if (l.href !== undefined) { e.preventDefault(); navigate(l.href); } }}
          style={{ color: 'var(--maw-fg)', fontSize: 'var(--maw-text-sm)', fontWeight: 500, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          {l.live === true && <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--maw-danger, #dc2626)' }} />}
          {l.label}
        </a>
      ))}
    </nav>
  );
}

function useSubtitle(mode: string | undefined): string | null {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (mode !== 'datetime') return undefined;
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, [mode]);
  if (mode === undefined || mode === 'none') return null;
  const date = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (mode === 'date') return date;
  if (mode === 'datetime') return `${now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} · ${date}`;
  return mode;
}

function Title({ design }: { design: HeaderDesign }): ReactNode {
  const { breadcrumbs, items, activeKey } = useNavigation();
  const title = breadcrumbs[breadcrumbs.length - 1]?.label ?? items.find((i) => i.key === activeKey)?.label ?? '';
  const sub = useSubtitle(design.subtitle);
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 'var(--maw-text-lg, 18px)', fontWeight: 700, color: 'var(--maw-fg)', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</div>
      {sub !== null && <div style={{ fontSize: 'var(--maw-text-xs)', color: 'var(--maw-fgMuted)', marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

/** Slim breadcrumb strip for the top of the page content, just below the top bar. Hidden by design setting or user choice. */
export function CrumbStrip(): ReactNode {
  const design = useHeaderDesign();
  const [show] = useShowBreadcrumbs(design.breadcrumbs);
  const { breadcrumbs, navigate } = useNavigation();
  if (!show || breadcrumbs.length === 0) return null;
  return (
    <nav aria-label="Breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, lineHeight: 1.2, margin: '0 0 var(--maw-space-sm)', color: 'var(--maw-fgMuted)', whiteSpace: 'nowrap', overflow: 'hidden' }}>
      {breadcrumbs.map((c, i) => {
        const last = i === breadcrumbs.length - 1;
        return (
          <span key={`${c.label}-${i}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {i > 0 && <span aria-hidden>/</span>}
            {c.path !== undefined && !last ? (
              <a href={c.path} onClick={(e) => { e.preventDefault(); navigate(c.path!); }} style={{ color: 'var(--maw-brand)', textDecoration: 'none' }}>{c.label}</a>
            ) : (
              <span style={last ? { color: 'var(--maw-fg)', fontWeight: 500 } : undefined}>{c.label}</span>
            )}
          </span>
        );
      })}
    </nav>
  );
}

function renderItem(key: HeaderItem, design: HeaderDesign, toggleColorMode: () => void, isDark: boolean): ReactNode {
  const click = (k: string) => () => design.onItemClick?.(k);
  switch (key) {
    case 'search': return <SearchBox design={design} />;
    case 'notifications': return <IconButton name="notifications" label="Notifications" design={design} onClick={click('notifications')} />;
    case 'messages': return <IconButton name="messages" label="Messages" design={design} onClick={click('messages')} />;
    case 'settings': return <IconButton name="settings" label="Settings" design={design} onClick={click('settings')} />;
    case 'theme': return <IconButton name={isDark ? 'sun' : 'moon'} label="Toggle theme" design={design} onClick={toggleColorMode} />;
    case 'profile': return <TopBarActions />;
    default: return design.slots?.[key] ?? null;
  }
}

function Row({ items, design }: { items: HeaderItem[]; design: HeaderDesign }): ReactNode {
  const { isDark, toggleColorMode } = useBrand();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
      {items.map((k) => <span key={k} style={{ display: 'contents' }}>{renderItem(k, design, toggleColorMode, isDark)}</span>)}
    </div>
  );
}

function Left({ design }: { design: HeaderDesign }): ReactNode {
  if (design.slots?.left !== undefined) return design.slots.left;
  switch (design.left) {
    case 'title': return <Title design={design} />;
    case 'search': return <SearchBox design={design} />;
    case 'none': return null;
    case 'logo': return null; // logo only exists in the banner
    default: return <Title design={design} />;
  }
}

function Center({ design }: { design: HeaderDesign }): ReactNode {
  if (design.slots?.center !== undefined) return design.slots.center;
  if (design.center === 'search') return <SearchBox design={design} />;
  if (design.center === 'links') return <Links design={design} />;
  return null;
}

/** `header` prop of AppShell: left block + centre block. A page toolbar (usePageToolbar) takes over title + search. */
export function HeaderLeft(): ReactNode {
  const design = useHeaderDesign();
  const tb = usePageToolbarState();
  const titled = tb?.title !== undefined;
  if (design.layout === 'banner' && !titled) return <Title design={design} />;
  const hasSearch = tb?.search !== undefined;
  const hasCenter = hasSearch || design.center !== 'none' || design.slots?.center !== undefined;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, flex: 1, minWidth: 0 }}>
      {titled && tb !== null ? <ToolbarTitle toolbar={tb} /> : <Left design={design} />}
      {hasCenter && (
        <div style={{ flex: 1, display: 'flex', justifyContent: hasSearch ? 'flex-start' : 'center', minWidth: 0 }}>
          {hasSearch && tb !== null ? <ToolbarSearch toolbar={tb} /> : <Center design={design} />}
        </div>
      )}
    </div>
  );
}

/** `actions` prop of AppShell: toolbar controls, then the design's right-hand items (those live in the banner for layout 'banner'). */
export function HeaderRight(): ReactNode {
  const design = useHeaderDesign();
  const tb = usePageToolbarState();
  // The page search replaces the design's own search item.
  const items = (design.right ?? ['profile']).filter((k) => !(tb?.search !== undefined && k === 'search'));
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
      {tb !== null && <ToolbarRight toolbar={tb} />}
      {design.layout !== 'banner' && <Row items={items} design={design} />}
    </div>
  );
}

/**
 * Wrap AppShell. For layout 'banner' it draws the full-width bar and shrinks the shell below it.
 * The wrapper element is always rendered (display: contents when not a banner) so a page switching layout never remounts the app.
 */
export function HeaderFrame({ title, children }: { title: string; children: ReactNode }): ReactNode {
  const design = useHeaderDesign();
  const isBanner = design.layout === 'banner';
  const b = design.banner ?? {};
  const height = b.height ?? 56;
  const fg = b.color ?? 'var(--maw-brandContrast, #fff)';
  const tint: CSSProperties = {
    '--maw-fg': fg, '--maw-fgMuted': fg,
    '--maw-surface': 'color-mix(in srgb, #fff 16%, transparent)',
    '--maw-border': 'color-mix(in srgb, #fff 35%, transparent)',
  } as CSSProperties;
  const bannerDesign: HeaderDesign = { ...design, iconButton: design.iconButton };
  return (
    <div style={isBanner ? ({ '--maw-shell-height': `calc(100vh - ${height}px)` } as CSSProperties) : { display: 'contents' }}>
      {isBanner && (
      <div
        className="app-header-banner"
        style={{
          ...tint, height, boxSizing: 'border-box', padding: '0 20px', display: 'flex', alignItems: 'center', gap: 20,
          background: b.background ?? 'var(--maw-brand)', color: fg,
        }}
      >
        <div style={{ flexShrink: 0, fontWeight: 800, fontSize: 20, letterSpacing: '0.02em' }}>{b.logo ?? title}</div>
        <div style={{ flex: 1, display: 'flex', justifyContent: 'center', minWidth: 0 }}><Center design={bannerDesign} /></div>
        <Row items={design.right ?? ['profile']} design={bannerDesign} />
      </div>
      )}
      {children}
    </div>
  );
}
