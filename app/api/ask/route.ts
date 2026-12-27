import { askSchema } from '@/lib/ask';
import { requireUser } from '@/lib/server/accounts';
import { askGemini } from '@/lib/server/gemini';
import { readBody, route } from '@/lib/server/http';

export const maxDuration = 60;

export const POST = route(async (request) => {
  await requireUser(request);
  return { text: await askGemini(await readBody(request, askSchema)) };
});
