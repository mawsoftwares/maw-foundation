import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// LoginForm reads the auth and toast contexts; the markup under test does not depend on them.
vi.mock('@mawsoftwares/ui-web', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mawsoftwares/ui-web')>();
  return { ...actual, useAuth: () => ({ login: vi.fn() }), useToast: () => ({ success: vi.fn(), error: vi.fn() }) };
});

import { I18nProvider } from '@mawsoftwares/ui-web';
import { LoginForm } from './LoginForm';

const render = (props: Parameters<typeof LoginForm>[0] = {}): string => renderToStaticMarkup(createElement(I18nProvider, { defaultLocale: 'en' }, createElement(LoginForm, props)));

describe('LoginForm', () => {
  it('starts with empty fields and shows no demo data by default', () => {
    const html = render();
    expect(html).not.toContain('password123');
    expect(html).not.toContain('@gmail.com');
    expect(html).not.toContain('Test accounts');
    expect(html).not.toContain('demo.test');
  });

  it('pre-fills only what the app passes explicitly', () => {
    const html = render({ defaultEmail: 'owner@demo.test', defaultPassword: 'pw-for-demo' });
    expect(html).toContain('owner@demo.test');
    expect(html).toContain('pw-for-demo');
  });

  it('shows the hint only when the app passes one', () => {
    expect(render({ hint: createElement('span', null, 'Demo accounts here') })).toContain('Demo accounts here');
    expect(render()).not.toContain('Demo accounts here');
  });
});
