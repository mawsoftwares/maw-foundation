import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import type { HeaderDesign } from './headerDesign';

/**
 * Page → header contract. A page describes what it needs (title, search, filters, actions) and the
 * header renders it in one compact row, instead of every page drawing its own title / filter / button rows.
 *
 *   usePageToolbar({
 *     title: 'Files', count: '24 items',
 *     search: { value, onChange: setValue },
 *     filters: [{ key: 'sort', label: 'Sort by', type: 'select', value: sort, defaultValue: 'name', options, onChange: setSort }],
 *     actions: [{ key: 'new', label: 'New folder', variant: 'ghost', onClick }],
 *   });
 *
 * Identical in every app.
 */

export interface FilterOption {
  value: string;
  label: string;
}

type FilterBase = { key: string; label: string };

export type FilterField = FilterBase &
  (
    /** Dropdown. */
    | { type: 'select'; options: FilterOption[]; value: string; defaultValue?: string; onChange: (v: string) => void }
    /** Single-choice pill group (good for status / environment tabs). */
    | { type: 'chips'; options: FilterOption[]; value: string; defaultValue?: string; onChange: (v: string) => void }
    /** Multi-choice pill group. */
    | { type: 'multi'; options: FilterOption[]; value: string[]; defaultValue?: undefined; onChange: (v: string[]) => void }
    | { type: 'text' | 'date'; value: string; placeholder?: string; defaultValue?: undefined; onChange: (v: string) => void }
  );

export interface ToolbarAction {
  key: string;
  label: string;
  /** Any node, or one of the built-in icon names: 'plus' | 'upload' | 'filter' | 'search'. */
  icon?: ReactNode | 'plus' | 'upload' | 'filter' | 'search';
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  /** Icon only (label becomes the tooltip). Needs `icon`. */
  compact?: boolean;
  disabled?: boolean;
  loading?: boolean;
  onClick: () => void;
}

export interface PageToolbar {
  title?: string;
  /** Small muted line under the title, e.g. '14 links'. */
  count?: string;
  search?: { value: string; onChange: (v: string) => void; placeholder?: string };
  filters?: FilterField[];
  actions?: ToolbarAction[];
  /** Extra nodes placed before the Filter button (view toggles, export menus…). */
  extra?: ReactNode;
  /** Change the header design for just this page (e.g. `{ breadcrumbs: false }` or `{ preset: 'dashboard' }`). */
  design?: HeaderDesign;
}

let current: PageToolbar | null = null;
const listeners = new Set<() => void>();

function set(next: PageToolbar | null): void {
  current = next;
  listeners.forEach((l) => l());
}

export function usePageToolbarState(): PageToolbar | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

/** Register this page's toolbar in the app header. Re-registers on every render so values stay live; clears on unmount. */
export function usePageToolbar(toolbar: PageToolbar): void {
  useEffect(() => {
    set(toolbar);
  });
  useEffect(() => () => set(null), []);
}

export function isFilterActive(f: FilterField): boolean {
  if (f.type === 'multi') return f.value.length > 0;
  if (f.type === 'text' || f.type === 'date') return f.value !== '';
  return f.value !== (f.defaultValue ?? '');
}

export function clearFilter(f: FilterField): void {
  if (f.type === 'multi') f.onChange([]);
  else if (f.type === 'text' || f.type === 'date') f.onChange('');
  else f.onChange(f.defaultValue ?? '');
}
