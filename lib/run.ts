import type { DataOf, Kind } from './blocks';
import { blocksBefore, type Block, type Board } from './graph';

export type Value = { type: 'text'; text: string } | { type: 'image' | 'video'; url: string };

/** The values that arrived at each input of a block. */
export type Inputs = Record<string, Value[]>;

export type Runners = {
  [K in Kind]: (data: DataOf<K>, inputs: Inputs, signal: AbortSignal, blockId: string) => Promise<Value> | Value;
};

export interface Step {
  status: 'waiting' | 'running' | 'done' | 'failed' | 'skipped';
  ms?: number;
  output?: Value;
  error?: string;
  /** What the output was made from, to tell whether it can be used again. */
  madeFrom?: { data: Block['data']; inputs: Value[] };
}
export type Steps = Record<string, Step>;

interface Options {
  /** Run only this block and the ones it needs. */
  only?: string;
  /** Earlier results. With `only`, blocks that have not changed since are not run again. */
  previous?: Steps;
  signal?: AbortSignal;
  onStep?: (blockId: string, step: Step) => void;
}

/**
 * Runs a board. Every block starts as soon as the blocks before it are done,
 * so separate branches run at the same time. If a block fails, only the blocks
 * that depend on it are skipped.
 */
export async function runBoard(board: Board, runners: Runners, options: Options = {}): Promise<Steps> {
  const { only, previous = {}, signal = new AbortController().signal, onStep } = options;
  const wanted = only ? blocksBefore(board, only).add(only) : null;
  const blocks = board.blocks.filter((block) => !wanted || wanted.has(block.id));

  const steps: Steps = {};
  const report = (blockId: string, step: Step) => {
    steps[blockId] = step;
    onStep?.(blockId, step);
  };
  for (const block of blocks) report(block.id, { status: 'waiting' });

  const outputs = new Map<string, Promise<Value | null>>();
  const outputOf = (blockId: string) => {
    let output = outputs.get(blockId);
    if (!output) outputs.set(blockId, (output = runBlock(blocks.find((block) => block.id === blockId)!)));
    return output;
  };

  async function runBlock(block: Block): Promise<Value | null> {
    const wires = board.wires.filter((wire) => wire.to === block.id);
    const values = await Promise.all(wires.map((wire) => outputOf(wire.from)));
    if (signal.aborted || !values.every((value) => value !== null)) {
      report(block.id, { status: 'skipped' });
      return null;
    }

    const madeFrom = { data: block.data, inputs: values };
    const earlier = previous[block.id];
    if (only && block.id !== only && earlier?.output && isSame(earlier.madeFrom, madeFrom)) {
      report(block.id, earlier);
      return earlier.output;
    }

    const inputs: Inputs = {};
    wires.forEach((wire, i) => (inputs[wire.port] ??= []).push(values[i]!));
    report(block.id, { status: 'running' });
    const start = performance.now();
    const ms = () => Math.round(performance.now() - start);
    try {
      const run = runners[block.kind] as Runners[Kind];
      const output = await run(block.data as never, inputs, signal, block.id);
      report(block.id, { status: 'done', ms: ms(), output, madeFrom });
      return output;
    } catch (error) {
      if (signal.aborted) report(block.id, { status: 'skipped' });
      else report(block.id, { status: 'failed', ms: ms(), error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }

  await Promise.all(blocks.map((block) => outputOf(block.id)));
  return steps;
}

// Settings and values are replaced, never changed in place, so comparing
// references is enough and works for large images too.
const isSame = (a: Step['madeFrom'], b: NonNullable<Step['madeFrom']>) =>
  a?.data === b.data && a.inputs.length === b.inputs.length && a.inputs.every((value, i) => value === b.inputs[i]);
