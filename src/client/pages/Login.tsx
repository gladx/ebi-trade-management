import { type FormEvent, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';

import { APP_TAGLINE } from '../../shared/copy';
import { Brand } from '../app/Shell';
import { errorMessage } from '../lib/api';
import { apiFieldErrors } from '../lib/forms';
import { useLogin, useMe } from '../lib/queries';
import { Button } from '../ui/Button';
import { Banner } from '../ui/display';
import { Field, TextInput } from '../ui/form';
import { Icon } from '../ui/Icon';

export function LoginPage() {
  const me = useMe();
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  if (me.data) return <Navigate to={from} replace />;

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('نام کاربری و رمز عبور را وارد کنید.');
      return;
    }
    login.mutate(
      { username, password },
      {
        onSuccess: () => navigate(from, { replace: true }),
        onError: (err) => setError(apiFieldErrors(err)?.password ?? errorMessage(err)),
      },
    );
  }

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="flex w-full max-w-[400px] flex-col gap-6">
        <div className="flex flex-col items-center gap-1.5 text-center">
          <Brand size={48} />
          <span className="text-s text-muted">{APP_TAGLINE}</span>
        </div>
        <form
          noValidate
          onSubmit={submit}
          className="flex flex-col gap-4 rounded-[18px] border border-line bg-surface p-6 shadow-m"
        >
          <h1 className="text-h2">ورود به حساب کاربری</h1>
          {error && <Banner tone="neg">{error}</Banner>}
          <Field label="نام کاربری" htmlFor="username">
            <TextInput
              id="username"
              icon="user"
              dir="ltr"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              // biome-ignore lint/a11y/noAutofocus: the only thing to do on this page
              autoFocus
            />
          </Field>
          <Field label="رمز عبور" htmlFor="password">
            <TextInput
              id="password"
              icon="lock"
              dir="ltr"
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              trailing={
                <button
                  type="button"
                  aria-label={show ? 'پنهان کردن رمز' : 'نمایش رمز'}
                  className="grid size-8 flex-none place-items-center text-muted"
                  onClick={() => setShow((v) => !v)}
                >
                  <Icon name={show ? 'eyeOff' : 'eye'} />
                </button>
              }
            />
          </Field>
          <Button type="submit" size="lg" block loading={login.isPending}>
            ورود
          </Button>
          <p className="text-center text-c text-muted">
            حساب کاربری را مدیر سیستم می‌سازد. اگر رمز را فراموش کرده‌اید، از مدیر بخواهید آن را عوض کند.
          </p>
        </form>
      </div>
    </main>
  );
}
