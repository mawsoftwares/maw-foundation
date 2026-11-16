import { useEffect, useState, type ReactNode } from 'react';
import { getAppearance } from './appearance';

/**
 * Splash screen: app name + spinner, with "Powered by MINDS AT WORK" at the bottom (instead of a page footer).
 * Configure it in appearance.config.ts (`splash`). Identical in every app.
 *
 *   <SplashGate>…app…</SplashGate>        holds the app behind the splash for `minMs`
 *   <SplashScreen />                      the screen itself (also used as the brand-loading fallback)
 */

const BLUE = '#2b7ec2';
const ORANGE = '#f16d22';

function PoweredBy(): ReactNode {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#64748b' }}>
      Powered by
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontWeight: 800, fontFamily: 'sans-serif', letterSpacing: '0.02em' }}>
        <span style={{ color: BLUE, fontSize: 16 }}>MINDS</span>
        <span style={{ background: ORANGE, color: '#fff', fontSize: 9, width: 20, height: 20, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>AT</span>
        <span style={{ color: BLUE, fontSize: 16 }}>WORK</span>
      </div>
    </div>
  );
}

export function SplashScreen(): ReactNode {
  const s = getAppearance().splash ?? {};
  const title = s.title ?? (typeof document !== 'undefined' ? document.title : '');
  return (
    <div
      role="status"
      aria-label="Loading"
      style={{
        position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between',
        padding: '24px 16px', boxSizing: 'border-box', background: 'var(--maw-canvas, #f1f5f9)', color: 'var(--maw-fg, #0f172a)', fontFamily: 'var(--maw-font-family, Inter, system-ui, sans-serif)',
      }}
    >
      <style>{'@keyframes app-splash-slide{0%{transform:translateX(-100%)}100%{transform:translateX(250%)}}'}</style>
      <span />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, textAlign: 'center' }}>
        {s.logoUrl !== undefined ? (
          <img src={s.logoUrl} alt="" style={{ height: 64, maxWidth: 200, objectFit: 'contain' }} />
        ) : (
          <div style={{ width: 56, height: 56, borderRadius: 16, background: 'var(--maw-brand, #2563eb)', color: 'var(--maw-brandContrast, #fff)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, fontWeight: 800 }}>
            {title.trim().charAt(0).toUpperCase()}
          </div>
        )}
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.01em' }}>{title}</div>
        {s.subtitle !== undefined && <div style={{ fontSize: 13, color: '#64748b' }}>{s.subtitle}</div>}
        <div style={{ width: 120, height: 3, borderRadius: 3, background: 'rgba(100,116,139,0.25)', overflow: 'hidden', marginTop: 6 }}>
          <div style={{ width: '40%', height: '100%', borderRadius: 3, background: 'var(--maw-brand, #2563eb)', animation: 'app-splash-slide 1.1s ease-in-out infinite' }} />
        </div>
      </div>
      {s.poweredBy !== false ? <PoweredBy /> : <span />}
    </div>
  );
}

export function SplashGate({ children }: { children: ReactNode }): ReactNode {
  const { enabled = true, minMs = 0 } = getAppearance().splash ?? {};
  // performance.now() counts from page load, so a slow load never waits longer than it already did.
  const [held, setHeld] = useState(() => enabled && performance.now() < minMs);
  useEffect(() => {
    if (!held) return undefined;
    const id = window.setTimeout(() => setHeld(false), Math.max(0, minMs - performance.now()));
    return () => window.clearTimeout(id);
  }, [held, minMs]);
  return held ? <SplashScreen /> : <>{children}</>;
}
