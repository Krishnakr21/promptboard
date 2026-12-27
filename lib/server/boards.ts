import { z } from 'zod';
import { boardSchema, type Board } from '@/lib/graph';
import { runSchema, type RunRecord } from '@/lib/history';
import { database } from './database';
import { HttpError } from './http';

const KEEP_RUNS = 50;

const name = z.string().trim().max(100).transform((value) => value || 'Untitled board');
export const newBoard = z.object({ name, board: boardSchema });
export const changedBoard = newBoard.extend({ version: z.number().int() });
export { runSchema };

/** PostgreSQL can't store NUL, or half of a character such as an emoji. */
const toJson = (value: unknown) =>
  JSON.stringify(value, (_key, item) => (typeof item === 'string' ? item.replaceAll('\0', '').toWellFormed() : item));

const notFound = () => new HttpError(404, 'This board does not exist, or it is private.');

/** Board ids come from the address bar, so they can be anything. */
export function boardId(value: string | undefined): string {
  if (!z.uuid().safeParse(value).success) throw notFound();
  return value!;
}

export async function listBoards(userId: string) {
  return (await database()).query(
    `SELECT id, name, shared, created_at AS "createdAt", updated_at AS "updatedAt",
            jsonb_array_length(content->'blocks') AS blocks
     FROM boards WHERE owner_id = $1 ORDER BY updated_at DESC`,
    [userId],
  );
}

export async function createBoard(userId: string, input: z.output<typeof newBoard>) {
  const [board] = await (await database()).query(
    'INSERT INTO boards (owner_id, name, content) VALUES ($1, $2, $3) RETURNING id, name, version',
    [userId, input.name, toJson(input.board)],
  );
  return board;
}

/** Your own board, or someone else's if they shared it. */
export async function openBoard(id: string, userId: string | undefined) {
  const [row] = await (await database()).query<{ content: Board; mine: boolean }>(
    `SELECT id, name, content, version, shared, owner_id = $2 AS mine FROM boards
     WHERE id = $1 AND (shared OR owner_id = $2)`,
    [id, userId ?? null],
  );
  if (!row) throw notFound();
  const { content, mine, ...board } = row;
  // Read through the schema, so boards saved by an older version still open.
  return { ...board, mine: Boolean(mine), board: boardSchema.parse(content) };
}

export async function saveBoard(id: string, userId: string, input: z.output<typeof changedBoard>) {
  const db = await database();
  // Only replaces the version this person was editing.
  const [saved] = await db.query(
    `UPDATE boards SET name = $3, content = $4, version = version + 1, updated_at = now()
     WHERE id = $1 AND owner_id = $2 AND version = $5 RETURNING name, version`,
    [id, userId, input.name, toJson(input.board), input.version],
  );
  if (saved) return saved;
  const [exists] = await db.query('SELECT 1 FROM boards WHERE id = $1 AND owner_id = $2', [id, userId]);
  if (!exists) throw notFound();
  throw new HttpError(409, 'This board was changed in another tab. Reload the page to see that version, or save yours as a copy.');
}

export async function shareBoard(id: string, userId: string, shared: boolean) {
  const [board] = await (await database()).query(
    'UPDATE boards SET shared = $3 WHERE id = $1 AND owner_id = $2 RETURNING shared',
    [id, userId, shared],
  );
  if (!board) throw notFound();
  return board;
}

export async function deleteBoard(id: string, userId: string) {
  const [gone] = await (await database()).query(
    'DELETE FROM boards WHERE id = $1 AND owner_id = $2 RETURNING id',
    [id, userId],
  );
  if (!gone) throw notFound();
}

export async function listRuns(id: string, userId: string): Promise<RunRecord[]> {
  return (await database()).query<RunRecord>(
    `SELECT runs.id::text, runs.ms, runs.steps, runs.created_at AS "createdAt"
     FROM runs JOIN boards ON boards.id = board_id
     WHERE board_id = $1 AND owner_id = $2 ORDER BY runs.id DESC LIMIT ${KEEP_RUNS}`,
    [id, userId],
  );
}

export async function addRun(id: string, userId: string, run: z.output<typeof runSchema>) {
  const db = await database();
  const [added] = await db.query<{ id: string }>(
    `INSERT INTO runs (board_id, ms, steps)
     SELECT id, $3, $4 FROM boards WHERE id = $1 AND owner_id = $2
     RETURNING id::text, created_at AS "createdAt"`,
    [id, userId, run.ms, toJson(run.steps)],
  );
  if (!added) throw notFound();
  await db.query(
    `DELETE FROM runs WHERE board_id = $1 AND id NOT IN
       (SELECT id FROM runs WHERE board_id = $1 ORDER BY id DESC LIMIT ${KEEP_RUNS})`,
    [id],
  );
  return added;
}
