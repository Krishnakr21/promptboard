'use client';

import { useEffect, useState } from 'react';
import { api, ApiError, type BoardEntry } from '@/lib/api';

const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const Day = ({ at }: { at: string }) => <time dateTime={at}>{day.format(new Date(at))}</time>;

export function BoardList() {
  const [boards, setBoards] = useState<BoardEntry[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');

  useEffect(() => {
    api.boards().then(setBoards, (problem: Error) => {
      if (problem instanceof ApiError && problem.status === 401) location.replace('/login?next=/boards');
      else setError(problem.message);
    });
  }, []);

  async function remove({ id, name }: BoardEntry) {
    if (!confirm(`Delete “${name}” and its run history? This can't be undone.`)) return;
    try {
      await api.deleteBoard(id);
      setBoards((all) => all && all.filter((board) => board.id !== id));
      setError('');
    } catch (problem) {
      setError((problem as Error).message);
    }
  }

  const shown = boards?.filter((board) => board.name.toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <main className="boards">
      <div className="title">
        <h1>My boards</h1>
        <a className="button primary" href="/board">
          New board
        </a>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!boards && !error && <p className="hint">Loading…</p>}
      {boards?.length === 0 && <p>You have no saved boards yet. Open a new one, add some blocks, and press Save.</p>}
      {boards && boards.length > 0 && (
        <>
          <input type="search" placeholder="Find a board" aria-label="Find a board" value={filter} onChange={(event) => setFilter(event.target.value)} />
          {shown?.length === 0 && <p>No board has that in its name.</p>}
          <ul>
            {shown?.map((board) => (
              <li key={board.id}>
                <div>
                  <a href={`/board/${board.id}`}>{board.name}</a>
                  {board.shared && <span className="tag">Shared</span>}
                  <p>
                    {board.blocks} {board.blocks === 1 ? 'block' : 'blocks'}. Changed <Day at={board.updatedAt} />, created{' '}
                    <Day at={board.createdAt} />
                  </p>
                </div>
                <button onClick={() => remove(board)} aria-label={`Delete ${board.name}`}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
