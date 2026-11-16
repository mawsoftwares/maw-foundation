import { useSyncExternalStore } from 'react';
import { getAppearance, subscribeAppearance } from './appearance';
import { resolveHeaderDesign, type HeaderDesign } from './headerDesign';
import { usePageToolbarState } from './pageToolbar';

/**
 * The header design in effect right now — the single place it is worked out.
 *
 *   1. the app's design from appearance.config.ts (preset + overrides)
 *   2. the current page's `design` from usePageToolbar, merged on top
 *      (a page that names its own `preset` starts clean from that preset instead)
 */
export function useHeaderDesign(): HeaderDesign {
  const appDesign = useSyncExternalStore(subscribeAppearance, getAppearance).header?.design;
  const pageDesign = usePageToolbarState()?.design;
  if (pageDesign === undefined) return resolveHeaderDesign(appDesign);
  return resolveHeaderDesign(pageDesign.preset !== undefined ? pageDesign : { ...appDesign, ...pageDesign });
}
