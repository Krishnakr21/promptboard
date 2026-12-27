import { requireUser } from '@/lib/server/accounts';
import { createBoard, listBoards, newBoard } from '@/lib/server/boards';
import { readBody, route } from '@/lib/server/http';

export const GET = route(async (request) => listBoards((await requireUser(request)).id));

export const POST = route(async (request) => {
  const user = await requireUser(request);
  return createBoard(user.id, await readBody(request, newBoard));
});
