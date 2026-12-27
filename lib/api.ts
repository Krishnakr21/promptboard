import type { Ask } from './ask';
import type { Board } from './graph';
import type { RunRecord, RunSummary } from './history';

export interface Me {
  email: string | null;
  /** Whether this site has Google login set up. */
  google: boolean;
}
export interface BoardEntry {
  id: string;
  name: string;
  shared: boolean;
  blocks: number;
  createdAt: string;
  updatedAt: string;
}
export interface OpenedBoard {
  id: string;
  name: string;
  version: number;
  shared: boolean;
  mine: boolean;
  board: Board;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(method: string, path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body && { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
    signal,
  }).catch(() => {
    throw new ApiError(0, 'Could not reach the server. Check your connection.');
  });
  const result = await response.json().catch(() => ({ error: 'The server is not answering. Please try again.' }));
  if (!response.ok) throw new ApiError(response.status, result.error);
  return result;
}

export const api = {
  me: () => call<Me>('GET', '/me'),
  signUp: (email: string, password: string) => call('POST', '/signup', { email, password }),
  logIn: (email: string, password: string) => call('POST', '/login', { email, password }),
  logOut: () => call('POST', '/logout', {}),

  boards: () => call<BoardEntry[]>('GET', '/boards'),
  openBoard: (id: string) => call<OpenedBoard>('GET', `/boards/${id}`),
  createBoard: (name: string, board: Board) =>
    call<{ id: string; name: string; version: number }>('POST', '/boards', { name, board }),
  saveBoard: (id: string, name: string, board: Board, version: number) =>
    call<{ name: string; version: number }>('PUT', `/boards/${id}`, { name, board, version }),
  shareBoard: (id: string, shared: boolean) => call<{ shared: boolean }>('PATCH', `/boards/${id}`, { shared }),
  deleteBoard: (id: string) => call('DELETE', `/boards/${id}`),

  runs: (id: string) => call<RunRecord[]>('GET', `/boards/${id}/runs`),
  addRun: (id: string, run: RunSummary) => call<{ id: string; createdAt: string }>('POST', `/boards/${id}/runs`, run),
  ask: (ask: Ask, signal: AbortSignal) => call<{ text: string }>('POST', '/ask', ask, signal),
};
