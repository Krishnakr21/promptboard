import { requireUser } from '@/lib/server/accounts';
import { addRun, boardId, listRuns, runSchema } from '@/lib/server/boards';
import { readBody, route } from '@/lib/server/http';

export const GET = route(async (request, { id }) => listRuns(boardId(id), (await requireUser(request)).id));

export const POST = route(async (request, { id }) => {
  const user = await requireUser(request);
  return addRun(boardId(id), user.id, await readBody(request, runSchema));
});
