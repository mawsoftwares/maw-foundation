import type { CSSProperties, ReactNode } from 'react';
import { usePageToolbar, type FilterField } from './pageToolbar';

/**
 * Drop-in replacement for ui-web's `ListPage` (same props). Instead of drawing its own title / search /
 * button rows it hands them to the app header (see pageToolbar.ts) and renders only the page body.
 * New: `filters` — shown in the header's Filter panel. A legacy `toolbar` node is placed in the header as-is.
 */
export function ListPage({
  title,
  description,
  createLabel,
  onCreate,
  searchPlaceholder = 'Search...',
  filter,
  onFilterChange,
  toolbar,
  filters,
  children,
  style,
}: {
  title: string;
  description?: string;
  createLabel?: string;
  onCreate?: () => void;
  searchPlaceholder?: string;
  filter?: string;
  onFilterChange?: (f: string) => void;
  toolbar?: ReactNode;
  filters?: FilterField[];
  children: ReactNode;
  style?: CSSProperties;
}): ReactNode {
  usePageToolbar({
    title,
    count: description,
    search: onFilterChange !== undefined ? { value: filter ?? '', onChange: onFilterChange, placeholder: searchPlaceholder } : undefined,
    filters,
    extra: toolbar,
    actions: createLabel !== undefined && onCreate !== undefined
      ? [{ key: 'create', label: createLabel, icon: 'plus', onClick: onCreate }]
      : undefined,
  });
  return <div style={style} className="maw-fade-in">{children}</div>;
}
