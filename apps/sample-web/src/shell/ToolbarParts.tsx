import { useRef, useState, useEffect, type CSSProperties, type ReactNode } from 'react';
import { Button, Popover } from '@mawsoftwares/ui-web';
import { Svg } from './headerIcons';
import {
  clearFilter,
  isFilterActive,
  type FilterField,
  type PageToolbar,
  type ToolbarAction,
} from './pageToolbar';

/** Header pieces that render a page's toolbar (see pageToolbar.ts). Used by AppHeader. */

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 760);
  useEffect(() => {
    const on = (): void => setNarrow(window.innerWidth < 760);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return narrow;
}

export function ToolbarTitle({ toolbar }: { toolbar: PageToolbar }): ReactNode {
  return (
    <div style={{ minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 10 }}>
      <span style={{ fontSize: 'var(--maw-text-lg, 18px)', fontWeight: 700, color: 'var(--maw-fg)', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {toolbar.title}
      </span>
      {toolbar.count !== undefined && (
        <span style={{ fontSize: 'var(--maw-text-xs)', color: 'var(--maw-fgMuted)', whiteSpace: 'nowrap' }}>{toolbar.count}</span>
      )}
    </div>
  );
}

export function ToolbarSearch({ toolbar }: { toolbar: PageToolbar }): ReactNode {
  const s = toolbar.search;
  if (s === undefined) return null;
  return (
    <label
      title={s.placeholder ?? 'Search'}
      style={{
        display: 'flex', alignItems: 'center', gap: 8, height: 32, padding: '0 9px', boxSizing: 'border-box', cursor: 'text',
        width: '100%', maxWidth: 480, minWidth: 140, flex: '1 1 auto', color: 'var(--maw-fgMuted)', overflow: 'hidden',
        borderRadius: 999, background: 'var(--maw-bgMuted)', border: '1px solid transparent',
      }}
    >
      <span style={{ display: 'inline-flex', flexShrink: 0 }}><Svg name="search" size={15} /></span>
      <input
        value={s.value}
        onChange={(e) => s.onChange(e.target.value)}
        placeholder={s.placeholder ?? 'Search…'}
        aria-label={s.placeholder ?? 'Search'}
        style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', color: 'var(--maw-fg)', fontSize: 'var(--maw-text-sm)', fontFamily: 'inherit' }}
      />
      {s.value !== '' && (
        <button type="button" aria-label="Clear search" onClick={() => s.onChange('')} style={{ all: 'unset', cursor: 'pointer', display: 'inline-flex', color: 'var(--maw-fgMuted)' }}>
          <Svg name="x" size={14} />
        </button>
      )}
    </label>
  );
}

const fieldLabel: CSSProperties = {
  fontSize: 11, fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--maw-fgMuted)', marginBottom: 6,
};

const inputBox: CSSProperties = {
  width: '100%', height: 32, padding: '0 10px', boxSizing: 'border-box', borderRadius: 8, border: '1px solid var(--maw-border)',
  background: 'var(--maw-surface)', color: 'var(--maw-fg)', fontSize: 'var(--maw-text-sm)', fontFamily: 'inherit',
};

function Pill({ active, children, onClick }: { active: boolean; children: ReactNode; onClick: () => void }): ReactNode {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      style={{
        height: 26, padding: '0 10px', borderRadius: 999, cursor: 'pointer', fontSize: 12, fontWeight: 500, fontFamily: 'inherit',
        border: `1px solid ${active ? 'var(--maw-brand)' : 'var(--maw-border)'}`,
        background: active ? 'color-mix(in srgb, var(--maw-brand) 12%, transparent)' : 'transparent',
        color: active ? 'var(--maw-brand)' : 'var(--maw-fg)',
      }}
    >
      {children}
    </button>
  );
}

function Field({ f }: { f: FilterField }): ReactNode {
  return (
    <div>
      <div style={fieldLabel}>{f.label}</div>
      {f.type === 'select' && (
        <select value={f.value} onChange={(e) => f.onChange(e.target.value)} style={inputBox}>
          {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
      {f.type === 'chips' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {f.options.map((o) => <Pill key={o.value} active={f.value === o.value} onClick={() => f.onChange(o.value)}>{o.label}</Pill>)}
        </div>
      )}
      {f.type === 'multi' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {f.options.map((o) => {
            const on = f.value.includes(o.value);
            return <Pill key={o.value} active={on} onClick={() => f.onChange(on ? f.value.filter((v) => v !== o.value) : [...f.value, o.value])}>{o.label}</Pill>;
          })}
        </div>
      )}
      {(f.type === 'text' || f.type === 'date') && (
        <input type={f.type} value={f.value} placeholder={f.placeholder} onChange={(e) => f.onChange(e.target.value)} style={inputBox} />
      )}
    </div>
  );
}

/** Filter button with an active-count badge; opens a compact panel with every filter field. Changes apply live. */
export function ToolbarFilter({ filters }: { filters: FilterField[] }): ReactNode {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const active = filters.filter(isFilterActive);
  return (
    <>
      <div ref={anchor}>
        <button
          type="button"
          aria-label="Filter"
          title="Filter"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, padding: '0 9px', borderRadius: 999, cursor: 'pointer',
            fontSize: 'var(--maw-text-sm)', fontWeight: 500, fontFamily: 'inherit', color: active.length > 0 ? 'var(--maw-brand)' : 'var(--maw-fg)',
            border: `1px solid ${active.length > 0 ? 'var(--maw-brand)' : 'var(--maw-border)'}`,
            background: active.length > 0 ? 'color-mix(in srgb, var(--maw-brand) 10%, transparent)' : 'var(--maw-surface)',
          }}
        >
          <Svg name="filter" size={14} />
          {active.length > 0 && (
            <span style={{ minWidth: 16, height: 16, padding: '0 4px', boxSizing: 'border-box', borderRadius: 8, background: 'var(--maw-brand)', color: 'var(--maw-brandContrast, #fff)', fontSize: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              {active.length}
            </span>
          )}
        </button>
      </div>
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor} placement="bottom" align="end">
        <div style={{ width: 300, maxWidth: '86vw', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <strong style={{ fontSize: 'var(--maw-text-sm)' }}>Filters</strong>
            <button
              type="button"
              disabled={active.length === 0}
              onClick={() => active.forEach(clearFilter)}
              style={{ all: 'unset', cursor: active.length === 0 ? 'default' : 'pointer', fontSize: 12, color: active.length === 0 ? 'var(--maw-fgMuted)' : 'var(--maw-brand)', fontWeight: 600 }}
            >
              Clear all
            </button>
          </div>
          {filters.map((f) => <Field key={f.key} f={f} />)}
        </div>
      </Popover>
    </>
  );
}

function actionIcon(icon: ToolbarAction['icon']): ReactNode {
  if (typeof icon === 'string') return <Svg name={icon} size={14} />;
  return icon ?? null;
}

export function ToolbarActions({ actions }: { actions: ToolbarAction[] }): ReactNode {
  const narrow = useNarrow();
  return (
    <>
      {actions.map((a) => (
        <Button
          key={a.key}
          variant={a.variant ?? 'primary'}
          disabled={a.disabled}
          loading={a.loading}
          onClick={a.onClick}
          aria-label={a.label}
          title={a.label}
          style={{ whiteSpace: 'nowrap', ...(a.compact === true && a.icon !== undefined ? { padding: '0 9px' } : {}) }}
        >
          {actionIcon(a.icon)}
          {((narrow || a.compact === true) && a.icon !== undefined) ? null : a.label}
        </Button>
      ))}
    </>
  );
}

/** Everything the toolbar adds on the right: extra nodes, Filter, actions. */
export function ToolbarRight({ toolbar }: { toolbar: PageToolbar }): ReactNode {
  return (
    <>
      {toolbar.extra}
      {toolbar.filters !== undefined && toolbar.filters.length > 0 && <ToolbarFilter filters={toolbar.filters} />}
      {toolbar.actions !== undefined && <ToolbarActions actions={toolbar.actions} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Phone header pieces (customer / technician mobile shells): title left, compact controls beside the account
// button, search as a full-width row under the header.
// ---------------------------------------------------------------------------

/** Page toolbar title if a page registered one, otherwise `fallback`. */
export function PhoneHeaderTitle({ toolbar, fallback }: { toolbar: PageToolbar | null; fallback?: ReactNode }): ReactNode {
  if (toolbar?.title !== undefined) return <ToolbarTitle toolbar={toolbar} />;
  return fallback ?? null;
}

/** Filter + action icons (and `extra`) for the phone header. Renders nothing without a toolbar. */
export function PhoneToolbarControls({ toolbar }: { toolbar: PageToolbar | null }): ReactNode {
  if (toolbar === null) return null;
  return <ToolbarRight toolbar={toolbar} />;
}

/** Full-width search row for under the phone header. */
export function PhoneSearchRow({ toolbar }: { toolbar: PageToolbar | null }): ReactNode {
  if (toolbar?.search === undefined) return null;
  return (
    <div style={{ padding: '6px 12px', display: 'flex' }}>
      <ToolbarSearch toolbar={toolbar} />
    </div>
  );
}
