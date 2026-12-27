import { currentUser } from '@/lib/server/accounts';
import { googleFromEnv } from '@/lib/server/google';
import { route } from '@/lib/server/http';

export const GET = route(async (request) => ({
  email: (await currentUser(request))?.email ?? null,
  google: Boolean(googleFromEnv(process.env)),
}));
