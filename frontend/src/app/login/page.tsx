'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { TextInput } from '@/components/ui/Field';
import { Note, Segmented, Spinner } from '@/components/ui/Primitives';
import { useAuth } from '@/store/auth';

type Mode = 'login' | 'register';

function AuthForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next') ?? '/projects';

  const { user, ready, hydrate, login, register, pending, error, clearError } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (ready && user) router.replace(next);
  }, [ready, user, next, router]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const ok =
      mode === 'login'
        ? await login(email.trim(), password)
        : await register(email.trim(), password, fullName.trim() || undefined);
    if (ok) router.replace(next);
  };

  const passwordTooShort = mode === 'register' && password.length > 0 && password.length < 8;

  return (
    <div className="shell flex min-h-[70vh] items-center py-24">
      <div className="w-full max-w-md">
        <Segmented
          ariaLabel="Вход или регистрация"
          value={mode}
          onChange={(value) => {
            setMode(value);
            clearError();
          }}
          options={[
            { value: 'login', label: 'Вход' },
            { value: 'register', label: 'Регистрация' },
          ]}
        />

        <h1 className="mt-8 type-chapter">{mode === 'login' ? 'Вход' : 'Регистрация'}</h1>
        <p className="mt-3 text-[0.9375rem] leading-relaxed text-graphite-500">
          {mode === 'login'
            ? 'Проекты и история расчётов привязаны к аккаунту.'
            : 'Нужны только почта и пароль.'}
        </p>

        <form onSubmit={submit} className="mt-8 flex flex-col gap-5">
          {mode === 'register' && (
            <TextInput
              label="Имя"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              autoComplete="name"
              placeholder="Необязательно"
            />
          )}

          <TextInput
            label="Электронная почта"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            placeholder="you@example.com"
          />

          <TextInput
            label="Пароль"
            type="password"
            required
            minLength={mode === 'register' ? 8 : 1}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            hint={mode === 'register' ? 'Не короче 8 символов.' : undefined}
            error={passwordTooShort ? 'Не короче 8 символов.' : null}
          />

          {error && <Note level="danger">{error}</Note>}

          <Button
            type="submit"
            size="lg"
            full
            disabled={pending || !email || !password || passwordTooShort}
          >
            {pending && <Spinner />}
            {mode === 'login' ? 'Войти' : 'Создать аккаунт'}
          </Button>
        </form>

        <p className="mt-6 text-[0.875rem] text-graphite-500">
          {mode === 'login' ? 'Нет аккаунта? ' : 'Уже есть аккаунт? '}
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              clearError();
            }}
            className="text-green-700 transition-opacity hover:opacity-80"
          >
            {mode === 'login' ? 'Зарегистрируйтесь' : 'Войдите'}
          </button>
        </p>

        <p className="mt-8 border-t border-[var(--rule)] pt-6 text-[0.8125rem] leading-relaxed text-graphite-400">
          Расчёт работает и без аккаунта — он хранится в браузере. Регистрация нужна, чтобы
          сохранять проекты на сервере и возвращаться к ним с другого устройства.
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[70vh] items-center justify-center">
          <Spinner className="h-6 w-6 text-graphite-400" />
        </div>
      }
    >
      <AuthForm />
    </Suspense>
  );
}
