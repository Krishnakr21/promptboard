import { blockData, type Kind } from '@/lib/blocks';
import type { Block } from '@/lib/graph';

export const block = (id: string, kind: Kind, data: object = {}) =>
  ({ id, kind, x: 0, y: 0, data: blockData[kind].parse(data) }) as Block;

type Handler = (request: Request, context?: { params: Promise<Record<string, string>> }) => Promise<Response>;
type Routes = Partial<Record<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', Handler>>;

/** A browser with its own cookies, which calls the routes directly. */
export function browser() {
  const cookies = new Map<string, string>();
  return async (method: keyof Routes, routes: Routes, options: Call = {}) => {
    const { body, id, path = '/', headers = {} } = options;
    const request = new Request(`http://localhost${path}`, {
      method,
      headers: { host: 'localhost', cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; '), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const response = await routes[method]!(request, { params: Promise.resolve(id ? { id } : ({} as Record<string, string>)) });
    for (const cookie of response.headers.getSetCookie()) {
      const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(cookie) ?? [];
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
    const json = response.headers.get('content-type')?.includes('json') ? await response.json() : undefined;
    return { status: response.status, json, headers: response.headers };
  };
}
interface Call {
  body?: unknown;
  id?: string;
  path?: string;
  headers?: Record<string, string>;
}
