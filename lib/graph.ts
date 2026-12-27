import { z } from 'zod';
import { BLOCKS, blockData, KINDS, type DataOf, type Kind } from './blocks';

export type Block = { [K in Kind]: { id: string; kind: K; x: number; y: number; data: DataOf<K> } }[Kind];

/** Goes from a block's output to one input of another block. */
export interface Wire {
  from: string;
  to: string;
  port: string;
}

export interface Board {
  blocks: Block[];
  wires: Wire[];
}

const id = z.string().min(1).max(40);
const place = { id, x: z.number(), y: z.number() };

const blockSchema = z.discriminatedUnion(
  'kind',
  KINDS.map((kind) => z.object({ ...place, kind: z.literal(kind), data: blockData[kind] })) as never,
) as unknown as z.ZodType<Block>;

export const boardSchema = z
  .object({
    blocks: z.array(blockSchema).max(100),
    wires: z.array(z.object({ from: id, to: id, port: z.string().max(40) })).max(300),
  })
  .superRefine((board, context) => {
    if (new Set(board.blocks.map((block) => block.id)).size < board.blocks.length) {
      context.addIssue({ code: 'custom', message: 'Two blocks have the same id.' });
      return;
    }
    // Added one at a time, so that each wire is checked against the ones before it.
    const checked: Board = { blocks: board.blocks, wires: [] };
    for (const wire of board.wires) {
      const problem = wireProblem(checked, wire) ?? (occupied(checked, wire) ? 'That input is already in use.' : null);
      if (problem) {
        context.addIssue({ code: 'custom', message: problem });
        return;
      }
      checked.wires.push(wire);
    }
  });

const findPort = (board: Board, wire: Wire) => {
  const target = board.blocks.find((block) => block.id === wire.to);
  return target && BLOCKS[target.kind].inputs.find((port) => port.id === wire.port);
};

/** Whether the input takes a single wire and already has one. */
export function occupied(board: Board, wire: Wire): boolean {
  if (findPort(board, wire)?.many) return board.wires.some((w) => sameWire(w, wire));
  return board.wires.some((w) => w.to === wire.to && w.port === wire.port);
}

const sameWire = (a: Wire, b: Wire) => a.from === b.from && a.to === b.to && a.port === b.port;

/** Every block that has to run before this one. */
export function blocksBefore(board: Board, blockId: string): Set<string> {
  const found = new Set<string>();
  const queue = [blockId];
  for (let next = queue.pop(); next; next = queue.pop()) {
    for (const wire of board.wires) {
      if (wire.to === next && !found.has(wire.from)) {
        found.add(wire.from);
        queue.push(wire.from);
      }
    }
  }
  return found;
}

const NAMES = { text: 'text', image: 'a picture', video: 'a video' };

/** Why this wire can't be added, or null if it can. */
export function wireProblem(board: Board, wire: Wire): string | null {
  const source = board.blocks.find((block) => block.id === wire.from);
  const port = findPort(board, wire);
  if (!source || !port) return 'That connection does not exist.';
  const output = BLOCKS[source.kind].output;
  if (output !== port.type) return `This input takes ${NAMES[port.type]}, but ${BLOCKS[source.kind].title} gives ${NAMES[output]}.`;
  if (wire.from === wire.to || blocksBefore(board, wire.from).has(wire.to)) {
    return 'That would make a loop, so the board could never finish.';
  }
  return null;
}
