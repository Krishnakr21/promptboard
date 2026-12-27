import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import * as ask from '@/app/api/ask/route';
import * as boards from '@/app/api/boards/route';
import * as oneBoard from '@/app/api/boards/[id]/route';
import * as runs from '@/app/api/boards/[id]/runs/route';
import * as google from '@/app/api/google/route';
import * as googleCallback from '@/app/api/google/callback/route';
import * as login from '@/app/api/login/route';
import * as logout from '@/app/api/logout/route';
import * as me from '@/app/api/me/route';
import * as signup from '@/app/api/signup/route';
import { openDatabase, useDatabase, type Database } from '@/lib/server/database';
import { askGemini } from '@/lib/server/gemini';
import { block, browser } from './helpers';

let db: Database;
beforeAll(async () => {
  // TEST_DATABASE_URL runs these on a PostgreSQL server. Every user in it is deleted.
  const url = process.env.TEST_DATABASE_URL;
  if (url && !new URL(url).pathname.endsWith('_test')) throw new Error('The name of the test database must end in _test');
  db = await openDatabase(url);
  useDatabase(db);
});
afterAll(() => db.close());
beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await db.query('DELETE FROM users');
  await db.query('DELETE FROM failed_logins');
});

const PASSWORD = 'correct horse';
async function person(email: string) {
  const call = browser();
  expect((await call('POST', signup, { body: { email, password: PASSWORD } })).status).toBe(200);
  return call;
}
const content = { blocks: [block('t', 'text', { text: 'hello' }), block('a', 'ask')], wires: [{ from: 't', to: 'a', port: 'text' }] };
const newBoard = { name: 'My board', board: content };

describe('accounts', () => {
  test('sign up, log out and log in again', async () => {
    const ana = await person('Ana@Example.com ');
    expect((await ana('GET', me)).json).toEqual({ email: 'ana@example.com', google: false });
    await ana('POST', logout);
    expect((await ana('GET', me)).json.email).toBeNull();
    expect((await ana('POST', login, { body: { email: 'ana@example.com', password: PASSWORD } })).status).toBe(200);
    expect((await ana('GET', me)).json.email).toBe('ana@example.com');
  });

  test('refuses wrong passwords, weak passwords and used emails', async () => {
    await person('ana@example.com');
    const call = browser();
    const post = async (routes: typeof login, body: unknown) => (await call('POST', routes, { body })).json.error;
    expect(await post(login, { email: 'ana@example.com', password: 'wrong' })).toBe('Wrong email or password.');
    expect(await post(login, { email: 'nobody@example.com', password: 'wrong' })).toBe('Wrong email or password.');
    expect(await post(signup, { email: 'ana@example.com', password: PASSWORD })).toMatch('already has an account');
    expect(await post(signup, { email: 'bob@example.com', password: 'short' })).toMatch('at least 8');
    expect(await post(signup, { email: 'not an email', password: PASSWORD })).toMatch('valid email');
    expect(await post(signup, {})).toBe('Enter your email and password.');
  });

  test('locks an account after ten wrong passwords, even when tried at once', async () => {
    await person('ana@example.com');
    const guess = (password: string) => browser()('POST', login, { body: { email: 'ana@example.com', password } });
    const statuses = (await Promise.all(Array.from({ length: 14 }, () => guess('wrong')))).map((r) => r.status);
    expect(statuses.filter((status) => status === 400)).toHaveLength(10);
    expect((await guess(PASSWORD)).status).toBe(429);
    await db.query(`UPDATE failed_logins SET until = now() - interval '1 second'`);
    expect((await guess(PASSWORD)).status).toBe(200);
  });

  test('keeps the session in a cookie that scripts cannot read, and only its hash in the database', async () => {
    const response = await browser()('POST', signup, {
      body: { email: 'ana@example.com', password: PASSWORD },
      headers: { 'x-forwarded-proto': 'https' },
    });
    const cookie = response.headers.get('set-cookie')!;
    expect(cookie).toMatch(/HttpOnly; SameSite=Lax; .*Secure/);
    const [{ token_hash } = { token_hash: '' }] = await db.query<{ token_hash: string }>('SELECT token_hash FROM sessions');
    expect(cookie).not.toContain(token_hash);
    const [user] = await db.query<{ password: string }>('SELECT password FROM users');
    expect(user!.password).not.toContain(PASSWORD);
  });
});

describe('boards', () => {
  test('create, open, save, list and delete', async () => {
    const ana = await person('ana@example.com');
    const { json: created } = await ana('POST', boards, { body: newBoard });
    const id = created.id;
    expect((await ana('GET', oneBoard, { id })).json).toEqual({ id, name: 'My board', version: 1, shared: false, mine: true, board: content });

    const saved = await ana('PUT', oneBoard, { id, body: { name: '  ', board: { blocks: [], wires: [] }, version: 1 } });
    expect(saved.json).toEqual({ name: 'Untitled board', version: 2 });
    expect((await ana('GET', boards)).json).toMatchObject([{ id, name: 'Untitled board', blocks: 0 }]);

    expect((await ana('DELETE', oneBoard, { id })).status).toBe(200);
    expect((await ana('GET', boards)).json).toEqual([]);
    expect((await ana('GET', oneBoard, { id })).status).toBe(404);
  });

  test('does not let an old tab overwrite newer work', async () => {
    const ana = await person('ana@example.com');
    const { id } = (await ana('POST', boards, { body: newBoard })).json;
    const save = (name: string, version: number) => ana('PUT', oneBoard, { id, body: { name, board: content, version } });
    const both = await Promise.all([save('First', 1), save('Second', 1)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(both.find((r) => r.status === 409)!.json.error).toMatch('another tab');
  });

  test("other people can't see, change or delete a private board", async () => {
    const ana = await person('ana@example.com');
    const eve = await person('eve@example.com');
    const { id } = (await ana('POST', boards, { body: newBoard })).json;
    for (const call of [eve, browser()]) {
      expect((await call('GET', oneBoard, { id })).status).toBe(404);
    }
    expect((await eve('PUT', oneBoard, { id, body: { ...newBoard, version: 1 } })).status).toBe(404);
    expect((await eve('PATCH', oneBoard, { id, body: { shared: true } })).status).toBe(404);
    expect((await eve('DELETE', oneBoard, { id })).status).toBe(404);
    expect((await eve('POST', runs, { id, body: { ms: 1, steps: [] } })).status).toBe(404);
    expect((await eve('GET', boards)).json).toEqual([]);
    expect((await ana('GET', oneBoard, { id })).json.name).toBe('My board');
  });

  test('a shared board can be opened by anyone, but changed only by its owner', async () => {
    const ana = await person('ana@example.com');
    const eve = await person('eve@example.com');
    const { id } = (await ana('POST', boards, { body: newBoard })).json;
    await ana('POST', runs, { id, body: { ms: 1, steps: [] } });
    await ana('PATCH', oneBoard, { id, body: { shared: true } });
    expect((await browser()('GET', oneBoard, { id })).json).toMatchObject({ mine: false, board: content });
    expect((await eve('PUT', oneBoard, { id, body: { ...newBoard, version: 1 } })).status).toBe(404);
    expect((await eve('GET', runs, { id })).json).toEqual([]);
    await ana('PATCH', oneBoard, { id, body: { shared: false } });
    expect((await eve('GET', oneBoard, { id })).status).toBe(404);
  });

  test('needs an account, a real id and a valid board', async () => {
    expect((await browser()('GET', boards)).status).toBe(401);
    expect((await browser()('POST', boards, { body: newBoard })).status).toBe(401);
    const ana = await person('ana@example.com');
    expect((await ana('GET', oneBoard, { id: "' OR 1=1" })).status).toBe(404);
    const loop = { ...content, wires: [{ from: 'a', to: 'a', port: 'text' }] };
    expect((await ana('POST', boards, { body: { name: 'x', board: loop } })).json.error).toMatch('loop');
    expect((await ana('POST', boards, { body: '{nope' })).status).toBe(400);
    expect((await ana('POST', boards, { body: 'x'.repeat(4_000_001) })).status).toBe(413);
  });

  test('refuses changes sent from another website', async () => {
    const ana = await person('ana@example.com');
    const from = (origin: string) => ana('POST', boards, { body: newBoard, headers: { origin } });
    expect((await from('https://evil.example')).status).toBe(403);
    expect((await from('http://localhost')).status).toBe(200);
  });

  test('stores text that PostgreSQL would refuse', async () => {
    const ana = await person('ana@example.com');
    const text = 'a\0b \ud83d end \\u0000';
    const response = await ana('POST', boards, { body: { name: 'x', board: { blocks: [block('t', 'text', { text })], wires: [] } } });
    const { json } = await ana('GET', oneBoard, { id: response.json.id });
    expect(json.board.blocks[0].data.text).toBe('ab \ufffd end \\u0000');
  });
});

test('keeps the latest 50 runs of a board', async () => {
  const ana = await person('ana@example.com');
  const { id } = (await ana('POST', boards, { body: newBoard })).json;
  for (let ms = 1; ms <= 52; ms++) {
    const steps = [{ block: 'a', kind: 'ask', status: 'done', ms, text: 'Hi' }];
    expect((await ana('POST', runs, { id, body: { ms, steps } })).status).toBe(200);
  }
  const { json } = await ana('GET', runs, { id });
  expect(json).toHaveLength(50);
  expect(json[0]).toMatchObject({ ms: 52, steps: [{ text: 'Hi' }] });
  expect(json.at(-1).ms).toBe(3);
});

describe('asking Gemini', () => {
  let server: Server;
  let requests: { url: string; key: unknown; body: any }[];
  let answers: { status?: number; body?: unknown }[];
  const answer = (text: string, more = {}): (typeof answers)[number] => ({ body: { candidates: [{ content: { parts: [{ text }] }, ...more }] } });

  beforeAll(async () => {
    server = createServer(async (request, response) => {
      let body = '';
      for await (const chunk of request) body += chunk;
      requests.push({ url: request.url!, key: request.headers['x-goog-api-key'], body: JSON.parse(body) });
      const next = answers.shift() ?? answer('ok');
      response.writeHead(next.status ?? 200).end(JSON.stringify(next.body ?? {}));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  });
  afterAll(() => void server.close());
  beforeEach(() => {
    requests = [];
    answers = [];
    vi.stubEnv('GEMINI_API_KEY', 'secret-key');
    vi.stubEnv('GEMINI_API_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  });
  const question = { model: 'gemini-helium' as const, instructions: 'Be brief', prompt: 'What is this?', images: ['data:image/png;base64,AAAA'] };

  test('sends the instructions, pictures and prompt, and returns the answer', async () => {
    answers = [{ body: { candidates: [{ content: { parts: [{ text: 'hmm', thought: true }, { text: 'A cat' }] } }] } }];
    const ana = await person('ana@example.com');
    expect((await ana('POST', ask, { body: question })).json).toEqual({ text: 'A cat' });
    expect(requests).toMatchObject([
      {
        url: '/v1beta/models/gemini-helium:generateContent',
        key: 'secret-key',
        body: {
          systemInstruction: { parts: [{ text: 'Be brief' }] },
          contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/png', data: 'AAAA' } }, { text: 'What is this?' }] }],
        },
      },
    ]);
  });

  test('needs an account and something to ask', async () => {
    expect((await browser()('POST', ask, { body: question })).status).toBe(401);
    const ana = await person('ana@example.com');
    expect((await ana('POST', ask, { body: { ...question, prompt: ' ', images: [] } })).json.error).toMatch('Write a prompt');
    expect((await ana('POST', ask, { body: { ...question, model: 'x/../../secret' } })).status).toBe(400);
    expect(requests).toHaveLength(0);
  });

  test('tries again when Gemini is busy, but gives up after three attempts', async () => {
    answers = [{ status: 503 }, { status: 429 }, answer('Finally')];
    expect(await askGemini(question, 1)).toBe('Finally');
    answers = [{ status: 429 }, { status: 429 }, { status: 429 }, answer('Too late')];
    await expect(askGemini(question, 1)).rejects.toThrow('limit was reached');
    expect(requests).toHaveLength(6);
  });

  test('explains other problems without trying again', async () => {
    answers = [{ status: 400, body: { error: { details: [{ reason: 'API_KEY_INVALID' }] } } }];
    await expect(askGemini(question, 1)).rejects.toThrow('API key');
    answers = [{ body: { promptFeedback: { blockReason: 'SAFETY' } } }];
    await expect(askGemini(question, 1)).rejects.toThrow('blocked');
    answers = [answer('Half an ans', { finishReason: 'MAX_TOKENS' })];
    expect(await askGemini(question, 1)).toMatch('Cut off');
    vi.stubEnv('GEMINI_API_KEY', '');
    await expect(askGemini(question, 1)).rejects.toThrow('not set up');
    expect(requests).toHaveLength(3);
  });
});

describe('Google login', () => {
  const idToken = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`;
  const claims = { aud: 'client', sub: '42', email: 'Ana@Example.com', email_verified: true };
  beforeEach(() => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'client');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret');
    vi.stubEnv('PUBLIC_URL', 'http://localhost');
  });
  const visit = async (call: ReturnType<typeof browser>, next: string, answered: object = claims) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ id_token: idToken(answered) }));
    const start = await call('GET', google, { path: `/api/google?next=${encodeURIComponent(next)}` });
    const state = new URL(start.headers.get('location')!).searchParams.get('state');
    return (await call('GET', googleCallback, { path: `/api/google/callback?code=c&state=${state}` })).headers.get('location');
  };

  test('logs in and goes back to the page', async () => {
    const ana = browser();
    expect(await visit(ana, '/board')).toBe('/board');
    expect((await ana('GET', me)).json).toEqual({ email: 'ana@example.com', google: true });
    expect(await visit(browser(), '//evil.example')).toBe('/boards');
  });

  test('refuses a wrong state, a token for another site and an email with a password', async () => {
    const call = browser();
    await call('GET', google, { path: '/api/google' });
    const forged = await call('GET', googleCallback, { path: '/api/google/callback?code=c&state=forged' });
    expect(forged.headers.get('location')).toBe('/login?error=google');
    expect(await visit(browser(), '/', { ...claims, aud: 'other' })).toBe('/login?error=google');
    expect(await visit(browser(), '/', { ...claims, email_verified: false })).toBe('/login?error=google');
    await person('ana@example.com');
    expect(await visit(browser(), '/')).toBe('/login?error=has-password');
  });
});
