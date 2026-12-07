import type { NavItem } from '@mawsoftwares/ui-web';

/**
 * Sidebar entries that live inside the "Settings" group instead of at the top level.
 * Add a nav key here to move it; remove it to put it back. Identical in every app.
 */
export const SETTINGS_CHILD_KEYS: readonly string[] = ['storage', 'audit-logs'];

/**
 * Builds the "Settings" group: its children are the moved entries plus "General" (the original Settings page,
 * still superadmin-only through the app's own rules). A parent only expands in the sidebar, so the page itself
 * needs a child of its own. If an app has no Settings item, the group holds just the moved entries.
 */
export function nestUnderSettings(items: NavItem[], childKeys: readonly string[] = SETTINGS_CHILD_KEYS): NavItem[] {
  const moved = items.filter((i) => childKeys.includes(i.key));
  if (moved.length === 0) return items;
  const rest = items.filter((i) => !childKeys.includes(i.key));
  const settings = rest.find((i) => i.key === 'settings');
  const children: NavItem[] = [
    ...(settings !== undefined ? [{ ...settings, label: 'General', group: undefined, sortOrder: 0, children: undefined }] : []),
    ...moved.map((m, i) => ({ ...m, group: undefined, sortOrder: i + 1 })),
  ];
  const group: NavItem = {
    key: 'settings-group',
    label: 'Settings',
    icon: 'settings',
    path: '',
    group: settings?.group ?? 'Admin',
    sortOrder: settings?.sortOrder ?? 90,
    children,
  };
  return [...rest.filter((i) => i.key !== 'settings'), group];
}
