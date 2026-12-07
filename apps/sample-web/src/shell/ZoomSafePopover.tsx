import type { ComponentProps, ReactNode } from 'react';
import { Popover } from '@mawsoftwares/ui-web';

/** Interface zoom set on <html> by the text-size setting (typography-settings.ts); 1 when none. */
function pageZoom(): number {
  if (typeof document === 'undefined') return 1;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom);
  return Number.isFinite(z) && z > 0 ? z : 1;
}

/**
 * `Popover` from ui-web positions itself from the anchor's screen-pixel rect, then sets `left`/`top` on a fixed
 * element that the page zoom scales a second time, so at any text size other than "comfortable" the popup
 * lands off screen (e.g. the account menu at the top right). This cancels the zoom on the popup box so the
 * coordinates are read as screen pixels, and re-applies it to the content so the text size stays correct.
 */
export function ZoomSafePopover({ children, style, ...rest }: ComponentProps<typeof Popover>): ReactNode {
  const zoom = rest.open ? pageZoom() : 1;
  if (zoom === 1) return <Popover {...rest} style={style}>{children}</Popover>;
  return (
    <Popover {...rest} style={{ ...style, zoom: 1 / zoom }}>
      <div style={{ zoom }}>{children}</div>
    </Popover>
  );
}
