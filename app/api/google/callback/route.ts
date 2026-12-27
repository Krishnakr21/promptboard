import { googleUser, startSession } from '@/lib/server/accounts';
import { finishGoogleLogin, googleFromEnv } from '@/lib/server/google';
import { cookie, HttpError, localPath, readCookie, redirect, route } from '@/lib/server/http';

export const GET = route(async (request) => {
  const google = googleFromEnv(process.env);
  if (!google) throw new HttpError(404, 'Google login is not set up on this site.');
  const [state, verifier = '', ...next] = (readCookie(request, 'google') ?? '').split('.');
  const forget = cookie(request, 'google', '', 0);
  const query = new URL(request.url).searchParams;
  const code = query.get('code');
  if (!code || !state || state !== query.get('state')) return redirect('/login?error=google', forget);
  try {
    const { googleId, email } = await finishGoogleLogin(google, code, verifier);
    const session = await startSession(request, await googleUser(googleId, email));
    return redirect(localPath(decodeURIComponent(next.join('.'))), forget, session);
  } catch (error) {
    if (error instanceof HttpError) return redirect('/login?error=has-password', forget);
    console.error('Google login failed:', error);
    return redirect('/login?error=google', forget);
  }
});
