import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';
import { database } from './database';
import { cookie, HttpError, readCookie } from './http';

export interface User {
  id: string;
  email: string;
}

const SESSION_DAYS = 30;
const MAX_FAILED_LOGINS = 10;

export const credentials = z.object({
  email: z
    .string('Enter your email and password.')
    .trim()
    .toLowerCase()
    .max(254, 'Enter a valid email address.')
    .regex(/^[^\s@\0]+@[^\s@\0]+\.[^\s@\0]+$/, 'Enter a valid email address.'),
  password: z.string('Enter your email and password.').max(200, 'That password is too long.'),
});
type Credentials = z.output<typeof credentials>;

const scryptAsync = promisify<string, Buffer, number, object, Buffer>(scrypt);
const derive = (password: string, salt: Buffer) =>
  scryptAsync(password.normalize('NFKC'), salt, 32, { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}.${(await derive(password, salt)).toString('hex')}`;
}
async function checkPassword(password: string, stored: string) {
  const [salt = '', hash = ''] = stored.split('.');
  return timingSafeEqual(await derive(password, Buffer.from(salt, 'hex')), Buffer.from(hash, 'hex'));
}
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function signUp({ email, password }: Credentials): Promise<User> {
  if (password.length < 8) throw new HttpError(400, 'Use a password with at least 8 characters.');
  const db = await database();
  const [user] = await db.query<User>(
    `INSERT INTO users (email, password) VALUES ($1, $2)
     ON CONFLICT (email) DO NOTHING RETURNING id, email`,
    [email, await hashPassword(password)],
  );
  if (!user) throw new HttpError(400, 'This email already has an account. Log in instead.');
  return user;
}

// Checked when the email is unknown, so the answer takes equally long.
let decoy: Promise<string> | undefined;

export async function logIn({ email, password }: Credentials): Promise<User> {
  const db = await database();
  // Counted before the slow check, so parallel guesses can't slip through.
  const [attempts] = await db.query<{ count: number }>(
    `INSERT INTO failed_logins AS f (email, count, until) VALUES ($1, 1, now() + interval '15 minutes')
     ON CONFLICT (email) DO UPDATE SET
       count = CASE WHEN f.until < now() THEN 1 ELSE f.count + 1 END,
       until = CASE WHEN f.until < now() THEN excluded.until ELSE f.until END
     RETURNING count`,
    [email],
  );
  if (attempts!.count > MAX_FAILED_LOGINS) {
    throw new HttpError(429, 'Too many failed attempts. Try again in 15 minutes.');
  }
  const [user] = await db.query<User & { password: string | null }>(
    'SELECT id, email, password FROM users WHERE email = $1',
    [email],
  );
  decoy ??= hashPassword(randomBytes(16).toString('hex'));
  const correct = await checkPassword(password, user?.password ?? (await decoy));
  if (!user?.password || !correct) throw new HttpError(400, 'Wrong email or password.');
  await db.query(`DELETE FROM failed_logins WHERE email = $1 OR until < now()`, [email]);
  return { id: user.id, email: user.email };
}

export async function googleUser(googleId: string, email: string): Promise<User> {
  const db = await database();
  const [known] = await db.query<User>('SELECT id, email FROM users WHERE google_id = $1', [googleId]);
  if (known) return known;
  // Not linked to an existing password account: nobody has proved that the
  // person who made that account owns the email address.
  const [created] = await db.query<User>(
    `INSERT INTO users (email, google_id) VALUES ($1, $2)
     ON CONFLICT DO NOTHING RETURNING id, email`,
    [email.toLowerCase(), googleId],
  );
  if (!created) throw new HttpError(400, 'This email already has an account. Log in with its password.');
  return created;
}

/** Logs someone in, and returns the cookie that proves it. */
export async function startSession(request: Request, user: User): Promise<string> {
  const db = await database();
  const token = randomBytes(32).toString('base64url');
  await db.query('DELETE FROM sessions WHERE expires_at < now()');
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(days => $3))`,
    [hashToken(token), user.id, SESSION_DAYS],
  );
  return cookie(request, 'session', token, SESSION_DAYS * 24 * 60 * 60);
}

export async function endSession(request: Request): Promise<string> {
  const token = readCookie(request, 'session');
  if (token) await (await database()).query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  return cookie(request, 'session', '', 0);
}

export async function currentUser(request: Request): Promise<User | null> {
  const token = readCookie(request, 'session');
  if (!token) return null;
  const [user] = await (await database()).query<User>(
    `SELECT users.id, users.email FROM sessions JOIN users ON users.id = user_id
     WHERE token_hash = $1 AND expires_at > now()`,
    [hashToken(token)],
  );
  return user ?? null;
}

export async function requireUser(request: Request): Promise<User> {
  const user = await currentUser(request);
  if (!user) throw new HttpError(401, 'Log in first.');
  return user;
}
