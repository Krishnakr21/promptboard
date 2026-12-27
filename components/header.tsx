'use client';

import { useEffect, useState } from 'react';
import { api, type Me } from '@/lib/api';

export function Header() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    api.me().then(setMe, () => setMe({ email: null, google: false }));
  }, []);
  const logOut = () => api.logOut().finally(() => location.assign('/'));
  return (
    <header className="site-header">
      <a className="logo" href="/">
        PromptBoard
      </a>
      {me && (
        <nav>
          {me.email ? (
            <>
              <span className="email">{me.email}</span>
              <a className="button" href="/boards">
                My boards
              </a>
              <button onClick={logOut}>Log out</button>
            </>
          ) : (
            <>
              <a className="button" href="/login">
                Log in
              </a>
              <a className="button" href="/signup">
                Sign up
              </a>
            </>
          )}
        </nav>
      )}
    </header>
  );
}
