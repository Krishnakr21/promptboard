'use client';

import type { Edge, EdgeChangeset, Node, NodeChangeset, XYPosition } from '@xyflow/react';
import { create } from 'zustand';
import { api, ApiError, type OpenedBoard } from './api';
import { blockData, BLOCKS, type DataOf, type Kind } from './blocks';
import { boardSchema, occupied, wireProblem, type Block, type Board, type Wire } from './graph';
import { summarize, type RunRecord } from './history';
import { thumbnail, videos } from './media';
import { runBoard, type Steps } from './run';
import { runners } from './runners';

export type BlockNode = { [K in Kind]: Node<DataOf<K>, K> }[Kind];
interface Canvas {
  nodes: BlockNode[];
  edges: Edge[];
}

/** Each address has its own draft, so opening one board never replaces another. */
const draftKey = () => `promptboard-draft:${location.pathname}${location.search}`;
const MAX_UNDO = 100;
/** Changes of the same kind within this time are undone together. */
const SAME_CHANGE_MS = 1000;

const toNode = ({ id, kind, x, y, data }: Block) => ({ id, type: kind, position: { x, y }, data }) as BlockNode;
const toEdge = ({ from, to, port }: Wire, kind: Kind): Edge => ({
  id: `${from}>${to}:${port}`,
  source: from,
  target: to,
  targetHandle: port,
  className: `wire-${BLOCKS[kind].output}`,
});
const toWire = (edge: Pick<Edge, 'source' | 'target' | 'targetHandle'>): Wire => ({
  from: edge.source,
  to: edge.target,
  port: edge.targetHandle ?? '',
});
export const toBoard = ({ nodes, edges }: Canvas): Board => ({
  blocks: nodes.map(
    ({ id, type, position, data }) =>
      ({ id, kind: type, x: Math.round(position.x), y: Math.round(position.y), data }) as Block,
  ),
  wires: edges.map(toWire),
});
const toCanvas = (board: Board): Canvas => ({
  nodes: board.blocks.map(toNode),
  edges: board.wires.map((wire) => toEdge(wire, board.blocks.find((block) => block.id === wire.from)!.kind)),
});

interface Editor extends Canvas {
  /** Null until the board is saved to an account. */
  id: string | null;
  version: number;
  name: string;
  shared: boolean;
  dirty: boolean;
  /** Too large for this browser to keep, so leaving would lose it. */
  tooLarge: boolean;
  saving: boolean;
  /** The saved board was changed or deleted elsewhere, so this can only be saved as a copy. */
  replaced: boolean;
  past: Canvas[];
  future: Canvas[];
  steps: Steps;
  /** Set while the board is running. */
  stop: AbortController | null;
  runs: RunRecord[];
  notice: string;

  open(board: Pick<OpenedBoard, 'name' | 'board'> & Partial<OpenedBoard>, dirty?: boolean): void;
  openDraft(): boolean;
  rename(name: string): void;
  say(notice: string): void;
  remember(change?: string): void;
  undo(): void;
  redo(): void;
  add(kind: Kind, position: XYPosition): string;
  edit(id: string, data: object): void;
  changeNodes(changes: NodeChangeset<BlockNode>): void;
  changeEdges(changes: EdgeChangeset<Edge>): void;
  connect(wire: Wire): void;
  problemWith(wire: Wire): string | null;
  run(only?: string): Promise<void>;
  save(): Promise<void>;
  share(shared: boolean): Promise<void>;
}

let lastChange = { name: '', at: 0 };

export const useEditor = create<Editor>()((set, get) => ({
  id: null,
  version: 0,
  name: 'Untitled board',
  shared: false,
  dirty: false,
  tooLarge: false,
  saving: false,
  replaced: false,
  nodes: [],
  edges: [],
  past: [],
  future: [],
  steps: {},
  stop: null,
  runs: [],
  notice: '',

  open({ id = null, version = 0, shared = false, name, board }, dirty = false) {
    get().stop?.abort();
    for (const url of videos.values()) URL.revokeObjectURL(url);
    videos.clear();
    lastChange = { name: '', at: 0 };
    set({
      ...toCanvas(board),
      ...{ id, version, shared, name, dirty, tooLarge: false, replaced: false },
      ...{ past: [], future: [], steps: {}, stop: null, runs: [], notice: '' },
    });
  },

  openDraft() {
    try {
      const { name, board } = JSON.parse(localStorage.getItem(draftKey()) ?? '');
      get().open({ name: String(name), board: boardSchema.parse(board) }, true);
      return true;
    } catch {
      return false;
    }
  },

  rename: (name) => set({ name, dirty: true }),
  say: (notice) => set({ notice }),

  remember(change = '') {
    const now = Date.now();
    const same = change !== '' && change === lastChange.name && now - lastChange.at < SAME_CHANGE_MS;
    lastChange = { name: change, at: now };
    if (same) return;
    set(({ nodes, edges, past }) => ({
      past: [...past, { nodes, edges }].slice(-MAX_UNDO),
      future: [],
      dirty: true,
    }));
  },
  undo() {
    const { past, future, nodes, edges } = get();
    const before = past.at(-1);
    if (!before) return;
    lastChange = { name: '', at: 0 };
    set({ ...before, past: past.slice(0, -1), future: [{ nodes, edges }, ...future], dirty: true });
  },
  redo() {
    const { past, future, nodes, edges } = get();
    const [after, ...rest] = future;
    if (!after) return;
    lastChange = { name: '', at: 0 };
    set({ ...after, past: [...past, { nodes, edges }], future: rest, dirty: true });
  },

  add(kind, position) {
    get().remember();
    const id = crypto.randomUUID().slice(0, 8);
    const block = { id, kind, ...position, data: blockData[kind].parse({}) } as Block;
    set(({ nodes }) => ({
      nodes: [...nodes.map((node) => ({ ...node, selected: false })), { ...toNode(block), selected: true }],
    }));
    return id;
  },
  edit(id, data) {
    get().remember(`${id} ${Object.keys(data).join()}`);
    set(({ nodes }) => ({
      nodes: nodes.map((node) => (node.id === id ? ({ ...node, data: { ...node.data, ...data } } as BlockNode) : node)),
      dirty: true,
    }));
  },
  changeNodes(changes) {
    const { nodes } = get();
    const changed = changes.applyTo(nodes);
    const before = new Map(nodes.map((node) => [node.id, node.position]));
    const moved = changed.some(({ id, position: { x, y } }) => {
      const old = before.get(id);
      return old && (old.x !== x || old.y !== y);
    });
    if (moved) get().remember('move');
    set({ nodes: changed });
  },
  changeEdges: (changes) => set(({ edges }) => ({ edges: changes.applyTo(edges) })),

  problemWith: (wire) => wireProblem(toBoard(get()), wire),
  connect(wire) {
    const board = toBoard(get());
    const source = board.blocks.find((block) => block.id === wire.from);
    const edge = source && toEdge(wire, source.kind);
    if (!edge || wireProblem(board, wire) || get().edges.some(({ id }) => id === edge.id)) return;
    get().remember();
    // An input that takes one wire swaps it for the new one.
    const replaced = (edge: Edge) => occupied({ ...board, wires: [toWire(edge)] }, wire);
    set(({ edges }) => ({ edges: [...edges.filter((other) => !replaced(other)), edge], notice: '' }));
  },

  async run(only) {
    if (get().stop) return;
    const board = toBoard(get());
    if (!board.blocks.length) return get().say('Add a block first.');
    const stop = new AbortController();
    const previous = get().steps;
    set({ stop, notice: '', steps: only ? previous : {} });

    const start = performance.now();
    const steps = await runBoard(board, runners, {
      only,
      previous,
      signal: stop.signal,
      onStep: (id, step) => {
        // Another board may have been opened in the meantime.
        if (get().stop === stop) set((state) => ({ steps: { ...state.steps, [id]: step } }));
      },
    });
    const ms = performance.now() - start;
    if (get().stop !== stop) return;
    set({ stop: null });

    const summary = await summarize(board, steps, ms, thumbnail);
    const { id } = get();
    let saved = { id: crypto.randomUUID() as string, createdAt: new Date().toISOString() };
    if (id) {
      saved = await api.addRun(id, summary).catch((error: Error) => {
        get().say(`This run is not in your saved history. ${error.message}`);
        return saved;
      });
    }
    if (get().id === id) set(({ runs }) => ({ runs: [{ ...summary, ...saved }, ...runs] }));
  },

  async save() {
    if (get().saving) return;
    const { id: current, replaced, name, version, nodes, edges } = get();
    const id = replaced ? null : current;
    const board = toBoard({ nodes, edges });
    // Anything changed while it is saving marks the board as unsaved again.
    set({ saving: true, dirty: false, notice: '' });
    try {
      const newName = replaced ? `${name.slice(0, 93)} (copy)` : name;
      const saved = id ? { id, ...(await api.saveBoard(id, name, board, version)) } : await api.createBoard(newName, board);
      if (get().id !== current) return;
      if (!id) {
        forgetDraft();
        window.history.replaceState(null, '', `/board/${saved.id}`);
      }
      set({ id: saved.id, version: saved.version, replaced: false, ...(!id && { shared: false }) });
      if (get().name === name) set({ name: saved.name });
    } catch (error) {
      const { status, message } = error as ApiError;
      if (status === 401) get().say('You are logged out. Log in from another tab, then save again.');
      else get().say(message);
      set({ dirty: true, replaced: replaced || status === 404 || status === 409 });
    } finally {
      set({ saving: false });
    }
  },

  async share(shared) {
    const { id } = get();
    if (!id) return;
    set({ shared });
    try {
      await api.shareBoard(id, shared);
    } catch (error) {
      set({ shared: !shared, notice: (error as Error).message });
    }
  },
}));

// Keeps a board that isn't in an account yet, so logging in or closing the tab
// doesn't lose it.
let timer: ReturnType<typeof setTimeout> | undefined;
useEditor.subscribe((state, before) => {
  if (state.id || !state.dirty) return;
  if (state.nodes === before.nodes && state.edges === before.edges && state.name === before.name) return;
  clearTimeout(timer);
  timer = setTimeout(keepDraft, 300);
});
export function keepDraft() {
  clearTimeout(timer);
  const { id, dirty, name, nodes, edges, tooLarge, say } = useEditor.getState();
  if (id || !dirty) return;
  try {
    localStorage.setItem(draftKey(), JSON.stringify({ name, board: toBoard({ nodes, edges }) }));
    if (tooLarge) useEditor.setState({ tooLarge: false });
  } catch {
    if (tooLarge) return;
    useEditor.setState({ tooLarge: true });
    say('This board is too large to keep in this browser. Save it to an account before you leave.');
  }
}
export function forgetDraft() {
  clearTimeout(timer);
  localStorage.removeItem(draftKey());
}
