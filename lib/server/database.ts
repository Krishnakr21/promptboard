import { HttpError } from './http';

export interface Database {
  query<Row = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<Row[]>;
  close(): Promise<void>;
}

// The lock makes servers that start at the same moment create the tables in turn.
const SCHEMA = `
  SELECT pg_advisory_xact_lock(5210734);
  CREATE TABLE IF NOT EXISTS users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE,
    password text,
    google_id text UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
  );
  CREATE TABLE IF NOT EXISTS failed_logins (
    email text PRIMARY KEY,
    count int NOT NULL,
    until timestamptz NOT NULL
  );
  CREATE TABLE IF NOT EXISTS boards (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    name text NOT NULL,
    content jsonb NOT NULL,
    version int NOT NULL DEFAULT 1,
    shared boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS boards_owner ON boards (owner_id, updated_at DESC);
  CREATE TABLE IF NOT EXISTS runs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    board_id uuid NOT NULL REFERENCES boards ON DELETE CASCADE,
    ms int NOT NULL,
    steps jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS runs_board ON runs (board_id, id DESC);`;

/** Connects to PostgreSQL, or starts a temporary one in memory if no URL is given. */
export async function openDatabase(url?: string): Promise<Database> {
  if (!url) {
    const { PGlite } = await import('@electric-sql/pglite');
    const lite = new PGlite();
    await lite.exec(SCHEMA);
    return {
      query: async <Row>(sql: string, values?: unknown[]) => (await lite.query<Row>(sql, values)).rows,
      close: () => lite.close(),
    };
  }
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  pool.on('error', (error) => console.error('Lost a database connection:', error.message));
  await pool.query(SCHEMA);
  return {
    query: async <Row>(sql: string, values?: unknown[]) => (await pool.query(sql, values)).rows as Row[],
    close: () => pool.end(),
  };
}

// Kept on globalThis because Next.js can load this file more than once.
const shared = globalThis as { promptboardDatabase?: Promise<Database> };

export function database(): Promise<Database> {
  const url = process.env.DATABASE_URL;
  if (!url && process.env.NODE_ENV === 'production') {
    throw new HttpError(503, 'Accounts and saving are not set up on this site yet.');
  }
  shared.promptboardDatabase ??= openDatabase(url).catch((error) => {
    delete shared.promptboardDatabase; // So that the next request tries again.
    throw error;
  });
  return shared.promptboardDatabase;
}

/** Lets the tests use their own database. */
export const useDatabase = (db: Database) => void (shared.promptboardDatabase = Promise.resolve(db));
