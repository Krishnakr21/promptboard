'use client';

import { useEffect, useState, type SubmitEvent } from 'react';
import { api } from '@/lib/api';

const PROBLEMS: Record<string, string> = {
  google: 'Google login did not work. Please try again.',
  'has-password': 'This email already has an account. Log in with its password.',
};

export function AccountForm({ kind, next, problem = '' }: { kind: 'login' | 'signup'; next: string; problem?: string }) {
  const [error, setError] = useState(PROBLEMS[problem] ?? '');
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState(false);
  const isNew = kind === 'signup';
  const keepNext = `?next=${encodeURIComponent(next)}`;

  useEffect(() => {
    api.me().then((me) => setGoogle(me.google)).catch(() => {});
  }, []);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await (isNew ? api.signUp : api.logIn)(String(form.get('email')), String(form.get('password')));
      location.assign(next);
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="account">
      <h1>{isNew ? 'Create your account' : 'Log in'}</h1>
      {google && (
        <>
          <a className="button" href={`/api/google${keepNext}`}>
            Continue with Google
          </a>
          <p className="or">or use your email</p>
        </>
      )}
      <form onSubmit={submit}>
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete={isNew ? 'new-password' : 'current-password'} minLength={isNew ? 8 : undefined} required />
          {isNew && <span className="hint">At least 8 characters</span>}
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {isNew ? 'Create account' : 'Log in'}
        </button>
      </form>
      <p>
        {isNew ? 'Already have an account? ' : 'New here? '}
        <a href={`${isNew ? '/login' : '/signup'}${keepNext}`}>{isNew ? 'Log in' : 'Create an account'}</a>
      </p>
    </main>
  );
}
