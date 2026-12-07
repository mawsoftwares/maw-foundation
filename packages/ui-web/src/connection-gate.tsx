import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { INetworkManager } from '@mawsoftwares/sdk/contracts/INetworkManager';
import { Button } from './kit';

/**
 * Connection availability — works with no provider and no setup.
 *
 * `useConnectionStatus` tracks the browser's online/offline events and, when `healthUrl` is given, also pings that URL
 * (so "Wi-Fi is on but the server cannot be reached" counts as offline). While offline it re-checks every `retryMs`.
 * Pass `networkManager` to reuse an `INetworkManager` (e.g. the one behind `OfflineProvider`) instead.
 */
export interface ConnectionOptions {
  /** Same-origin or CORS-enabled URL answering a HEAD request (e.g. `/health`). Omit to rely on the browser events only. */
  readonly healthUrl?: string;
  /** Re-check interval while offline, ms (default 5000). */
  readonly retryMs?: number;
  /** Health-check timeout, ms (default 6000). */
  readonly timeoutMs?: number;
  /** Reuse an existing network manager instead of the built-in detection. */
  readonly networkManager?: INetworkManager;
}

export interface ConnectionStatus {
  readonly online: boolean;
  /** True while a re-check is running. */
  readonly checking: boolean;
  /** Re-check now (the "Try again" action). */
  readonly retry: () => Promise<void>;
}

const browserOnline = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

export function useConnectionStatus(options: ConnectionOptions = {}): ConnectionStatus {
  const { healthUrl, retryMs = 5000, timeoutMs = 6000, networkManager } = options;
  const [online, setOnline] = useState<boolean>(networkManager ? networkManager.isOnline() : browserOnline());
  const [checking, setChecking] = useState(false);
  const alive = useRef(true);

  const check = useCallback(async (): Promise<boolean> => {
    if (networkManager) return (await networkManager.checkNow()) !== 'offline';
    if (!browserOnline()) return false;
    if (healthUrl === undefined) return true;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      await fetch(healthUrl, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal: ctl.signal });
      return true; // no-cors: any answer (even opaque) means the server was reached; only a network failure rejects
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }, [networkManager, healthUrl, timeoutMs]);

  const retry = useCallback(async (): Promise<void> => {
    setChecking(true);
    const ok = await check();
    if (alive.current) {
      setOnline(ok);
      setChecking(false);
    }
  }, [check]);

  useEffect(() => {
    alive.current = true;
    const unsub = networkManager?.onStatusChange((s) => setOnline(s !== 'offline'));
    const goOnline = (): void => { void retry(); }; // confirm with the health check before trusting the event
    const goOffline = (): void => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    void retry();
    return () => {
      alive.current = false;
      unsub?.();
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [networkManager, retry]);

  useEffect(() => {
    if (online) return;
    const id = setInterval(() => { void retry(); }, retryMs);
    return () => clearInterval(id);
  }, [online, retryMs, retry]);

  return { online, checking, retry };
}

export interface ConnectionLostScreenProps {
  readonly title?: string;
  readonly message?: string;
  readonly retryLabel?: string;
  readonly checkingLabel?: string;
  readonly checking?: boolean;
  readonly onRetry: () => void;
  /** Replaces the default icon. */
  readonly icon?: ReactNode;
  /** `fullscreen` blocks the whole app (default); `inline` fills its parent. */
  readonly variant?: 'fullscreen' | 'inline';
  readonly style?: CSSProperties;
}

const DEFAULT_ICON = (
  <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 8.8a15 15 0 0 1 20 0" /><path d="M5 12.5a10 10 0 0 1 14 0" /><path d="M8.5 16.2a5 5 0 0 1 7 0" /><circle cx="12" cy="19.5" r="1" fill="currentColor" /><path d="M3 3l18 18" />
  </svg>
);

/** The "no connection" screen. Themed with `--maw-*` tokens; usable on its own or through `ConnectionGate`. */
export function ConnectionLostScreen({
  title = 'No internet connection',
  message = 'Check your network and try again. We will reconnect automatically as soon as it is back.',
  retryLabel = 'Try again',
  checkingLabel = 'Checking…',
  checking = false,
  onRetry,
  icon = DEFAULT_ICON,
  variant = 'fullscreen',
  style,
}: ConnectionLostScreenProps): ReactNode {
  const base: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 'var(--maw-space-lg, 24px)',
    background: 'var(--maw-bg, #fff)',
    color: 'var(--maw-fg, #111)',
    ...(variant === 'fullscreen' ? { position: 'fixed', inset: 0, zIndex: 2147483000 } : { width: '100%', minHeight: 240 }),
  };
  return (
    <div role="alertdialog" aria-modal={variant === 'fullscreen'} aria-labelledby="maw-conn-title" aria-describedby="maw-conn-msg" style={{ ...base, ...style }}>
      <div style={{ maxWidth: 420, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--maw-space-md, 16px)' }}>
        <div style={{ color: 'var(--maw-warning, #b45309)' }}>{icon}</div>
        <div id="maw-conn-title" style={{ fontSize: 'var(--maw-text-lg, 20px)', fontWeight: 600 }}>{title}</div>
        <div id="maw-conn-msg" aria-live="polite" style={{ fontSize: 'var(--maw-text-sm, 14px)', color: 'var(--maw-fgMuted, #555)' }}>{message}</div>
        <Button onClick={onRetry} disabled={checking}>{checking ? checkingLabel : retryLabel}</Button>
      </div>
    </div>
  );
}

export interface ConnectionGateProps extends ConnectionOptions, Omit<ConnectionLostScreenProps, 'onRetry' | 'checking'> {
  readonly children: ReactNode;
}

/**
 * Wrap the app once: shows `ConnectionLostScreen` whenever the connection is unavailable and the app again when it returns.
 * Children stay mounted underneath, so in-progress forms and state are not lost.
 */
export function ConnectionGate({ children, healthUrl, retryMs, timeoutMs, networkManager, ...screen }: ConnectionGateProps): ReactNode {
  const { online, checking, retry } = useConnectionStatus({ healthUrl, retryMs, timeoutMs, networkManager });
  return (
    <>
      {children}
      {!online && <ConnectionLostScreen {...screen} checking={checking} onRetry={() => { void retry(); }} />}
    </>
  );
}
