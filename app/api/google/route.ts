import { googleFromEnv, startGoogleLogin } from '@/lib/server/google';
import { cookie, HttpError, localPath, redirect, route } from '@/lib/server/http';

export const GET = route(async (request) => {
  const google = googleFromEnv(process.env);
  if (!google) throw new HttpError(404, 'Google login is not set up on this site.');
  const { url, state, verifier } = startGoogleLogin(google);
  const next = encodeURIComponent(localPath(new URL(request.url).searchParams.get('next')));
  return redirect(url, cookie(request, 'google', `${state}.${verifier}.${next}`, 600));
});
