import { useSyncExternalStore } from 'react';

/**
 * "Show breadcrumbs" — the app default comes from `header.design.breadcrumbs` (appearance.config.ts),
 * the user can override it from the account menu; the choice is remembered in this browser.
 */
const KEY = 'app.header.breadcrumbs';
const listeners = new Set<() => void>();

function read(): boolean | null {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
}

let pref: boolean | null = typeof window === 'undefined' ? null : read();

export function setBreadcrumbsPref(show: boolean | null): void {
  pref = show;
  try {
    if (show === null) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, show ? '1' : '0');
  } catch {
    /* storage unavailable — keep the in-memory choice */
  }
  listeners.forEach((l) => l());
}

/** Resolved visibility: the user's choice if any, otherwise the design default. */
export function useShowBreadcrumbs(designDefault: boolean | undefined): [boolean, (show: boolean) => void] {
  const p = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => pref,
  );
  return [p ?? designDefault !== false, setBreadcrumbsPref];
}
