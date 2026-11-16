import { type ReactNode } from 'react';
import { Button, Card, TextField, useAuth, useForm, FormField, useToast } from '@mawsoftwares/ui-web';
import { AuthScreen } from './AuthScreen';
import { useAuthT } from '../useAuthT';

export interface LoginFormProps {
  readonly onSwitchToRegister?: () => void;
  readonly onSwitchToForgot?: (email: string) => void;
  readonly onSwitchToVerify?: () => void;
  readonly title?: string;
  readonly subtitle?: string;
  /** Initial value of the email field. Empty by default: never ship a real or demo address as a default. */
  readonly defaultEmail?: string;
  /** Initial value of the password field. Empty by default; set it only in a local demo app. */
  readonly defaultPassword?: string;
  /** Optional note under the form (for example demo accounts in a sample app). Nothing is shown unless the app passes it. */
  readonly hint?: ReactNode;
}

export function LoginForm({
  onSwitchToRegister,
  onSwitchToForgot,
  onSwitchToVerify,
  title = 'Sign In',
  subtitle = 'Please enter your credentials to continue',
  defaultEmail = '',
  defaultPassword = '',
  hint,
}: LoginFormProps = {}): ReactNode {
  const { login } = useAuth();
  const t = useAuthT();
  const toast = useToast();

  const form = useForm({
    initialValues: { email: defaultEmail, password: defaultPassword },
    fields: {
      email: { required: true },
      password: { required: true },
    },
    onSubmit: async (values) => {
      try {
        await login({ email: values.email, password: values.password });
        toast.success(t('auth.loggedIn') || 'Logged in');
      } catch (err) {
        const msg = err instanceof Error ? err.message : (t('auth.invalidCredentials') || 'Invalid email or password');
        toast.error(msg);
        form.setError('email', msg);
      }
    },
  });

  return (
    <AuthScreen>
      <Card style={{ width: 400, maxWidth: '90vw' }}>
        <h2 style={{ marginTop: 0, color: 'var(--maw-fg)', fontSize: 'var(--maw-text-xl)', fontWeight: 700 }}>
          {title}
        </h2>
        <p style={{ fontSize: 'var(--maw-text-sm)', color: 'var(--maw-fgMuted)', marginTop: 0, marginBottom: 'var(--maw-space-lg)' }}>
          {subtitle}
        </p>

        <form onSubmit={(e) => { e.preventDefault(); form.handleSubmit(); }}>
          <FormField label={t('auth.email') || 'Email'} error={form.getFieldProps('email').error} required>
            <TextField
              value={form.values.email}
              onChange={form.getFieldProps('email').onChange}
              onBlur={form.getFieldProps('email').onBlur}
            />
          </FormField>

          <FormField label={t('auth.password') || 'Password'} error={form.getFieldProps('password').error} required>
            <TextField
              type="password"
              value={form.values.password}
              onChange={form.getFieldProps('password').onChange}
              onBlur={form.getFieldProps('password').onBlur}
            />
          </FormField>

          <Button type="submit" disabled={form.submitting} style={{ width: '100%', marginTop: 'var(--maw-space-md)' }}>
            {form.submitting ? (t('common.loading') || 'Loading...') : (t('auth.login') || 'Sign In')}
          </Button>
        </form>

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'var(--maw-space-md)' }}>
          {onSwitchToRegister && (
            <Button variant="ghost" onClick={onSwitchToRegister} style={{ fontSize: 'var(--maw-text-xs)' }}>
              {t('auth.createAccount') || 'Create account'}
            </Button>
          )}
          {onSwitchToForgot && (
            <Button variant="ghost" onClick={() => onSwitchToForgot(form.values.email)} style={{ fontSize: 'var(--maw-text-xs)' }}>
              {t('auth.forgotPassword') || 'Forgot password?'}
            </Button>
          )}
        </div>
        {onSwitchToVerify && (
          <div style={{ textAlign: 'center', marginTop: 'var(--maw-space-sm)' }}>
            <Button variant="ghost" onClick={onSwitchToVerify} style={{ fontSize: 'var(--maw-text-xs)' }}>
              {t('auth.haveVerificationToken') || 'I have a verification code'}
            </Button>
          </div>
        )}

        {hint === undefined ? null : (
          <div style={{ marginTop: 'var(--maw-space-lg)', padding: 'var(--maw-space-md)', background: 'var(--maw-bgMuted)', borderRadius: 'var(--maw-radius-md)', fontSize: 'var(--maw-text-xs)', color: 'var(--maw-fgMuted)' }}>
            {hint}
          </div>
        )}
      </Card>
    </AuthScreen>
  );
}
