import { credentials, signUp, startSession } from '@/lib/server/accounts';
import { readBody, route } from '@/lib/server/http';

export const POST = route(async (request) => {
  const user = await signUp(await readBody(request, credentials));
  return Response.json({ email: user.email }, { headers: { 'set-cookie': await startSession(request, user) } });
});
