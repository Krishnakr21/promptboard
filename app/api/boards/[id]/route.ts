import { z } from 'zod';
import { currentUser, requireUser } from '@/lib/server/accounts';
import { boardId, changedBoard, deleteBoard, openBoard, saveBoard, shareBoard } from '@/lib/server/boards';
import { readBody, route } from '@/lib/server/http';

export const GET = route(async (request, { id }) => openBoard(boardId(id), (await currentUser(request))?.id));

export const PUT = route(async (request, { id }) => {
  const user = await requireUser(request);
  return saveBoard(boardId(id), user.id, await readBody(request, changedBoard));
});

export const PATCH = route(async (request, { id }) => {
  const user = await requireUser(request);
  const { shared } = await readBody(request, z.object({ shared: z.boolean() }));
  return shareBoard(boardId(id), user.id, shared);
});

export const DELETE = route(async (request, { id }) => deleteBoard(boardId(id), (await requireUser(request)).id));
