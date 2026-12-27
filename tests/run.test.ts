import { expect, test, vi } from 'vitest';
import type { Board } from '@/lib/graph';
import { runBoard, type Runners, type Step, type Value } from '@/lib/run';
import { block } from './helpers';

const text = (value: string): Value => ({ type: 'text', text: value });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Ask blocks answer with their prompt and the text they were given. */
const runners = (ask?: Runners['ask']): Runners => ({
  text: (data) => text(data.text),
  image: () => ({ type: 'image', url: 'data:image/png;base64,AAAA' }),
  video: () => ({ type: 'video', url: 'blob:video' }),
  ask: ask ?? ((data, inputs) => text(`${data.prompt}(${(inputs.text ?? []).map((v) => v.type === 'text' && v.text).join('+')})`)),
  crop: () => ({ type: 'image', url: 'data:image/png;base64,BBBB' }),
  frame: () => ({ type: 'image', url: 'data:image/png;base64,CCCC' }),
});

const chain: Board = {
  blocks: [block('b', 'ask', { prompt: 'B' }), block('a', 'ask', { prompt: 'A' }), block('t', 'text', { text: 'hello' })],
  wires: [
    { from: 't', to: 'a', port: 'text' },
    { from: 'a', to: 'b', port: 'text' },
  ],
};

test('passes each answer on to the next block, whatever order they were added in', async () => {
  const steps = await runBoard(chain, runners());
  expect(steps.b).toMatchObject({ status: 'done', output: text('B(A(hello))') });
});

test('runs separate branches at the same time and each block once', async () => {
  let running = 0;
  let most = 0;
  const ask = vi.fn<Runners['ask']>(async (data) => {
    most = Math.max(most, ++running);
    await wait(20);
    running--;
    return text(data.prompt);
  });
  const diamond: Board = {
    blocks: [block('t', 'text'), ...['one', 'two', 'three', 'end'].map((id) => block(id, 'ask', { prompt: id }))],
    wires: [
      ...['one', 'two', 'three'].map((to) => ({ from: 't', to, port: 'text' })),
      ...['one', 'two', 'three'].map((from) => ({ from, to: 'end', port: 'text' })),
    ],
  };
  await runBoard(diamond, runners(ask));
  expect(most).toBe(3);
  expect(ask).toHaveBeenCalledTimes(4);
  const [, inputs] = ask.mock.calls.at(-1)!;
  expect(inputs.text).toEqual([text('one'), text('two'), text('three')]);
});

test('after a failure, skips only the blocks that needed it', async () => {
  const board: Board = { ...chain, blocks: [...chain.blocks, block('other', 'ask', { prompt: 'other' })] };
  const ask: Runners['ask'] = (data) => {
    if (data.prompt === 'A') throw new Error('Too busy');
    return text(data.prompt);
  };
  const steps = await runBoard(board, runners(ask));
  expect(steps.a).toMatchObject({ status: 'failed', error: 'Too busy' });
  expect(steps.b).toEqual({ status: 'skipped' });
  expect(steps.other).toMatchObject({ status: 'done' });
});

test('stops when asked, and does not start the blocks that are left', async () => {
  const stop = new AbortController();
  const ask = vi.fn<Runners['ask']>(async (_data, _inputs, signal) => {
    setTimeout(() => stop.abort(), 10);
    await new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    return text('');
  });
  const steps = await runBoard(chain, runners(ask), { signal: stop.signal });
  expect(ask).toHaveBeenCalledTimes(1);
  expect(steps.a).toEqual({ status: 'skipped' });
  expect(steps.b).toEqual({ status: 'skipped' });
});

test('reports each status in order', async () => {
  const seen: string[] = [];
  const onStep = (id: string, step: Step) => id === 'a' && seen.push(step.status);
  await runBoard(chain, runners(), { onStep });
  expect(seen).toEqual(['waiting', 'running', 'done']);
});

test('running one block leaves out the blocks after it', async () => {
  const steps = await runBoard(chain, runners(), { only: 'a' });
  expect(Object.keys(steps).sort()).toEqual(['a', 't']);
});

test('running one block again reuses earlier answers that have not changed', async () => {
  const ask = vi.fn<Runners['ask']>((data) => text(data.prompt));
  const previous = await runBoard(chain, runners(ask));
  ask.mockClear();

  await runBoard(chain, runners(ask), { only: 'b', previous });
  expect(ask.mock.calls.map(([data]) => data.prompt)).toEqual(['B']);
  ask.mockClear();

  const edited = { ...chain, blocks: chain.blocks.map((b) => (b.id === 't' ? block('t', 'text', { text: 'new' }) : b)) };
  await runBoard(edited, runners(ask), { only: 'b', previous });
  expect(ask.mock.calls.map(([data]) => data.prompt)).toEqual(['A', 'B']);
});
