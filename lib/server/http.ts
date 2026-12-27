import { z } from 'zod';

/** An answer other than success. The message is shown to the person. */
export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Vercel refuses bodies over 4.5 MB.
const MAX_BODY = 4_000_000;

export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const tooLarge = () => new HttpError(413, 'This board is too large. Try fewer or smaller pictures.');
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw tooLarge();
  const text = await request.text();
  if (text.length > MAX_BODY) throw tooLarge();
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Expected JSON.');
  }
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError(400, result.error.issues[0]?.message ?? 'That is not valid.');
  return result.data;
}

export function readCookie(request: Request, name: string): string | undefined {
  const cookies = (request.headers.get('cookie') ?? '').split('; ');
  return cookies.find((cookie) => cookie.startsWith(`${name}=`))?.slice(name.length + 1);
}

export function cookie(request: Request, name: string, value: string, maxAge: number): string {
  const secure = (request.headers.get('x-forwarded-proto') ?? new URL(request.url).protocol).startsWith('https');
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

export const redirect = (to: string, ...cookies: string[]) =>
  new Response(null, { status: 302, headers: [['location', to], ...cookies.map((c) => ['set-cookie', c] as [string, string])] });

/** Only allows addresses on this site, so a login link can't lead elsewhere. */
export const localPath = (path: string | null | undefined) =>
  path && /^\/(?![/\\])[^\s\\]*$/.test(path) ? path : '/boards';

type Context = { params: Promise<Record<string, string>> };

/** Turns a function into a route: it answers with JSON, and explains errors. */
export function route(handle: (request: Request, params: Record<string, string>) => Promise<unknown>) {
  return async (request: Request, context?: Context): Promise<Response> => {
    try {
      // Refuse changes requested by another website.
      const origin = request.headers.get('origin');
      const host = request.headers.get('host');
      if (request.method !== 'GET' && origin && origin.replace(/^https?:\/\//, '') !== host) {
        throw new HttpError(403, 'This request came from another site.');
      }
      const result = await handle(request, (await context?.params) ?? {});
      if (result instanceof Response) return result;
      return Response.json(result ?? {}, { headers: { 'cache-control': 'no-store' } });
    } catch (error) {
      if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
      console.error(`${request.method} ${new URL(request.url).pathname} failed:`, error);
      return Response.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
    }
  };
}
