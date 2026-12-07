import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { Button } from '@mawsoftwares/ui-web';
import { BODY_FONTS, SIZE_LABELS, SIZE_ORDER, readUserTypography, setUserTypography, stepSize, subscribeUserTypography, themeTypography } from '../typography-settings';

const useUserTypography = () => useSyncExternalStore(subscribeUserTypography, readUserTypography);

const rowLabel: CSSProperties = {
  fontSize: 'var(--maw-text-xs)',
  fontWeight: 600,
  color: 'var(--maw-fgMuted)',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
  marginBottom: 6,
};

/** Per-user Font picker + A- / A+ text-size stepper for the account menu. Choice is kept on this device. */
export function TypographyControls(): ReactNode {
  const userTypo = useUserTypography();
  const theme = themeTypography();
  const current = userTypo.size ?? theme.size;
  const index = SIZE_ORDER.indexOf(current);

  const stepButton = (delta: -1 | 1, label: string, disabled: boolean): ReactNode => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => setUserTypography({ ...userTypo, size: stepSize(current, delta) })}
      style={{ flex: '0 0 auto', minWidth: 44, padding: '5px 10px', border: '1px solid var(--maw-border)', borderRadius: 8, background: 'var(--maw-surface)', color: 'var(--maw-fg)', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.4 : 1, fontWeight: 700, lineHeight: 1.2, fontSize: delta === 1 ? 17 : 12 }}
    >
      A{delta === 1 ? '+' : '−'}
    </button>
  );

  return (
    <div>
      <div style={rowLabel}>Font</div>
      <select
        aria-label="Font"
        value={userTypo.font ?? ''}
        onChange={(e) => setUserTypography({ ...userTypo, font: e.target.value === '' ? undefined : e.target.value })}
        style={{ width: '100%', padding: '6px 8px', border: '1px solid var(--maw-border)', borderRadius: 8, background: 'var(--maw-surface)', color: 'var(--maw-fg)', fontSize: 13, fontWeight: 500 }}
      >
        <option value="">{theme.bodyFromTheme ? `Default (${theme.bodyFont})` : 'Default'}</option>
        {BODY_FONTS.map((f) => <option key={f.name} value={f.name} style={{ fontFamily: f.name }}>{f.name}</option>)}
      </select>
      <div style={{ ...rowLabel, marginTop: 10 }}>Text size</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }} role="group" aria-label="Text size">
        {stepButton(-1, 'Smaller text', index <= 0)}
        <div style={{ flex: 1, textAlign: 'center' }} aria-live="polite">
          <div style={{ display: 'flex', justifyContent: 'center', gap: 4 }} aria-hidden="true">
            {SIZE_ORDER.map((k, i) => <span key={k} style={{ width: 8, height: 8, borderRadius: '50%', background: i <= index ? 'var(--maw-brand)' : 'var(--maw-border)' }} />)}
          </div>
          <div style={{ fontSize: 11, color: 'var(--maw-fgMuted)', marginTop: 3, whiteSpace: 'nowrap' }}>{SIZE_LABELS[current]} · {index + 1}/{SIZE_ORDER.length}</div>
        </div>
        {stepButton(1, 'Larger text', index >= SIZE_ORDER.length - 1)}
      </div>
      {(userTypo.font !== undefined || userTypo.size !== undefined) && (
        <Button variant="ghost" onClick={() => setUserTypography({})} style={{ width: '100%', marginTop: 6 }}>Reset to default</Button>
      )}
    </div>
  );
}
