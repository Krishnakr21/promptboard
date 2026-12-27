import { endSession } from '@/lib/server/accounts';
import { route } from '@/lib/server/http';

export const POST = route(async (request) =>
  Response.json({}, { headers: { 'set-cookie': await endSession(request) } }),
);
