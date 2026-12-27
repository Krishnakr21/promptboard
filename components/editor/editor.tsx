'use client';

import '@xyflow/react/dist/base.css';
import {
  Background,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type FinalConnectionState,
  type NodeTypes,
} from '@xyflow/react';
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { Icon } from '@/components/icon';
import { api, type Me } from '@/lib/api';
import { BLOCKS, KINDS, type Kind } from '@/lib/blocks';
import { EXAMPLES } from '@/lib/examples';
import type { Wire } from '@/lib/graph';
import { forgetDraft, keepDraft, useEditor } from '@/lib/store';
import { BlockCard } from './block';
import { History } from './history';
import { FIT, Toolbar, type Tool } from './toolbar';

const nodeTypes = Object.fromEntries(KINDS.map((kind) => [kind, BlockCard])) as unknown as NodeTypes;
const DRAGGED = 'application/x-promptboard';
const EMPTY = { name: 'Untitled board', board: { blocks: [], wires: [] } };

const asWire = ({ source, target, targetHandle }: Connection | Edge): Wire => ({ from: source, to: target, port: targetHandle ?? '' });

export function Editor(props: { id?: string; example?: string }) {
  return (
    <ReactFlowProvider>
      <Screen {...props} />
    </ReactFlowProvider>
  );
}

function Screen({ id, example }: { id?: string; example?: string }) {
  const [me, setMe] = useState<Me | null>(null);
  const [problem, setProblem] = useState('');
  const [ready, setReady] = useState(false);
  const [history, setHistory] = useState(false);
  const lost = useEditor((state) => state.dirty && (state.id !== null || state.tooLarge));

  useEffect(() => {
    let current = true;
    api.me().then(
      (answer) => current && setMe(answer),
      () => current && setMe({ email: null, google: false }),
    );
    const { open, openDraft, say } = useEditor.getState();
    async function load() {
      const board = id && (await api.openBoard(id));
      if (!current) return;
      if (board && board.mine) {
        open(board);
        const runs = await api.runs(board.id);
        if (current) useEditor.setState((state) => ({ runs: [...state.runs, ...runs] }));
      } else if (openDraft()) {
        say('These are your unsaved changes from last time.');
      } else if (board) {
        // Someone else's board opens as a copy that you can run and save.
        open({ name: `${board.name.slice(0, 93)} (copy)`, board: board.board });
        say('This is your own copy of a shared board. The original will not change.');
      } else {
        open((example && EXAMPLES[example]) || EMPTY);
      }
    }
    load().then(
      () => current && setReady(true),
      (error: Error) => current && setProblem(error.message),
    );
    return () => {
      current = false;
      useEditor.getState().stop?.abort();
    };
  }, [id, example]);

  useEffect(() => {
    if (!lost) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [lost]);

  useEffect(() => {
    addEventListener('pagehide', keepDraft);
    return () => removeEventListener('pagehide', keepDraft);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.metaKey && !event.ctrlKey) return;
      const { save, run, undo, redo } = useEditor.getState();
      const key = event.key.toLowerCase();
      const typing = event.target instanceof HTMLElement && event.target.matches('input, textarea, select');
      if (key === 's') {
        event.preventDefault();
        if (me?.email) void save();
      } else if (key === 'enter') {
        event.preventDefault();
        void run();
      } else if ((key === 'z' || key === 'y') && !typing) {
        event.preventDefault();
        if (key === 'y' || event.shiftKey) redo();
        else undo();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [me]);

  if (problem) {
    return (
      <main className="message">
        <h1>This board can&apos;t be opened</h1>
        <p>{problem}</p>
        <a className="button primary" href="/board">
          Start a new board
        </a>
      </main>
    );
  }
  return (
    <main className="editor">
      <TopBar me={me} onHistory={() => setHistory(!history)} historyOpen={history} />
      <div className="workspace">
        <Palette />
        {ready ? <Canvas /> : <p className="loading">Opening your board…</p>}
        {history && <History onClose={() => setHistory(false)} />}
      </div>
      <Notice />
    </main>
  );
}

function TopBar({ me, historyOpen, onHistory }: { me: Me | null; historyOpen: boolean; onHistory: () => void }) {
  const { name, id, dirty, tooLarge, saving, replaced, stop } = useEditor();
  const { rename, run, save, open } = useEditor.getState();
  let state = 'Saved';
  if (saving) state = 'Saving…';
  else if (id ? dirty : tooLarge) state = 'Unsaved changes';
  else if (!id) state = dirty ? 'Kept in this browser' : 'Not saved yet';

  const startNew = () => {
    if (location.pathname + location.search !== '/board') return location.assign('/board');
    const { nodes } = useEditor.getState();
    if (nodes.length && !confirm('Start again with an empty board? This one is not saved to an account.')) return;
    forgetDraft();
    open(EMPTY);
  };
  return (
    <header className="topbar">
      <a className="logo" href="/">
        PromptBoard
      </a>
      <input className="name" aria-label="Board name" maxLength={100} value={name} onChange={(event) => rename(event.target.value)} />
      <span className="state" role="status">
        {state}
      </span>
      <nav>
        <button onClick={startNew}>New</button>
        {me?.email && (
          <a className="button" href="/boards">
            My boards
          </a>
        )}
        {id && <Share id={id} />}
        <button onClick={onHistory} aria-pressed={historyOpen}>
          History
        </button>
        {me && !me.email ? (
          <button onClick={() => location.assign(`/login?next=${encodeURIComponent(location.pathname + location.search)}`)}>
            Log in to save
          </button>
        ) : (
          <button onClick={() => void save()} disabled={!me || saving || (id !== null && !dirty)}>
            {replaced ? 'Save as a copy' : 'Save'}
          </button>
        )}
        {stop ? (
          <button className="primary stop" onClick={() => stop.abort()}>
            <Icon name="stop" /> Stop
          </button>
        ) : (
          <button className="primary" onClick={() => void run()} title="Ctrl or ⌘ + Enter">
            <Icon name="play" /> Run board
          </button>
        )}
      </nav>
    </header>
  );
}

function Share({ id }: { id: string }) {
  const shared = useEditor((state) => state.shared);
  const { share, say } = useEditor.getState();
  const panel = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const inside = event.type !== 'keydown' && panel.current?.contains(event.target as Element);
      const other = event instanceof KeyboardEvent && event.key !== 'Escape';
      if (panel.current && !inside && !other) panel.current.open = false;
    };
    // Captured, because the canvas keeps some of these events to itself.
    for (const name of ['pointerdown', 'keydown']) document.addEventListener(name, close, true);
    return () => {
      for (const name of ['pointerdown', 'keydown']) document.removeEventListener(name, close, true);
    };
  }, []);
  const copy = () =>
    navigator.clipboard.writeText(`${location.origin}/board/${id}`).then(
      () => say('Link copied.'),
      () => say('Your browser did not allow copying. Copy the address of this page instead.'),
    );
  return (
    <details className="share" ref={panel}>
      <summary className="button">{shared ? 'Shared' : 'Share'}</summary>
      <div>
        <label>
          <input type="checkbox" checked={shared} onChange={(event) => void share(event.target.checked)} />
          Anyone with the link can open a copy
        </label>
        <p className="hint">They see the last saved version, but not your runs. They can&apos;t change your board.</p>
        <button onClick={copy} disabled={!shared}>
          Copy link
        </button>
      </div>
    </details>
  );
}

function Palette() {
  const { screenToFlowPosition } = useReactFlow();
  const add = (kind: Kind) => {
    const box = document.querySelector('.canvas')?.getBoundingClientRect();
    if (!box) return;
    const { nodes } = useEditor.getState();
    // Each new block lands a little lower, so they don't cover each other.
    const step = (nodes.length % 6) * 28;
    const at = screenToFlowPosition({ x: box.left + box.width / 2 - 140, y: box.top + box.height / 4 });
    useEditor.getState().add(kind, { x: at.x + step, y: at.y + step });
  };
  return (
    <section className="palette" aria-label="Add a block">
      {KINDS.map((kind) => (
        <button
          key={kind}
          draggable
          onDragStart={(event) => {
            event.dataTransfer.setData(DRAGGED, kind);
            event.dataTransfer.effectAllowed = 'copy';
          }}
          onClick={() => add(kind)}
          title={BLOCKS[kind].hint}
        >
          <span className={`badge ${BLOCKS[kind].output}`}>
            <Icon name={kind} />
          </span>
          {BLOCKS[kind].title}
        </button>
      ))}
      <dl className="legend" aria-label="Wire colours">
        {(['text', 'image', 'video'] as const).map((type) => (
          <div key={type}>
            <dt className={type} />
            <dd>{type}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Canvas() {
  const nodes = useEditor((state) => state.nodes);
  const edges = useEditor((state) => state.edges);
  const { changeNodes, changeEdges, connect, problemWith, remember, add, say, open } = useEditor.getState();
  const { screenToFlowPosition, fitView } = useReactFlow();
  // On an empty board, fitting would move the first block away from where it was put.
  const [fitAtStart] = useState(nodes.length > 0);
  const [tool, setTool] = useState<Tool>('move');

  const beforeDelete = useCallback(async () => {
    remember();
    return true;
  }, [remember]);
  const explain = (_event: unknown, end: FinalConnectionState) => {
    if (end.isValid !== false || !end.fromHandle || !end.toHandle) return;
    const [out, into] = end.fromHandle.type === 'source' ? [end.fromHandle, end.toHandle] : [end.toHandle, end.fromHandle];
    if (out.type === into.type) return say('Connect an output on the right of a block to an input on the left of another.');
    const problem = problemWith({ from: out.nodeId, to: into.nodeId, port: into.id ?? '' });
    if (problem) say(problem);
  };
  const drop = (event: DragEvent) => {
    const kind = event.dataTransfer.getData(DRAGGED) as Kind;
    if (!KINDS.includes(kind)) return;
    event.preventDefault();
    add(kind, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  };

  return (
    <div className="canvas" onDragOver={(event) => event.preventDefault()} onDrop={drop}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={changeNodes}
        onEdgesChange={changeEdges}
        onBeforeDelete={beforeDelete}
        onConnect={(connection) => connect(asWire(connection))}
        onConnectEnd={explain}
        isValidConnection={(connection) => problemWith(asWire(connection)) === null}
        deleteKeyCode={['Delete', 'Backspace']}
        panOnDrag={tool === 'move' ? true : [1, 2]}
        selectionOnDrag={tool === 'select'}
        minZoom={0.2}
        fitView={fitAtStart}
        fitViewOptions={FIT}
      >
        <Background gap={22} size={1.5} />
      </ReactFlow>
      {nodes.length === 0 && (
        <div className="empty">
          <h1>Add a block to begin</h1>
          <p>Click a block, or drag it here. Then connect the dots: an output on the right goes to an input on the left.</p>
          <p>Or start from an example:</p>
          {Object.entries(EXAMPLES).map(([key, example]) => (
            <button
              key={key}
              onClick={() => {
                open(example, true);
                void fitView(FIT);
              }}
            >
              {example.name}
            </button>
          ))}
        </div>
      )}
      <Toolbar tool={tool} onTool={setTool} />
    </div>
  );
}

function Notice() {
  const notice = useEditor((state) => state.notice);
  const say = useEditor((state) => state.say);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => say(''), 7000);
    return () => clearTimeout(timer);
  }, [notice, say]);
  return (
    <div className="notice" role="status">
      {notice && (
        <p>
          {notice}
          <button className="quiet" onClick={() => say('')} aria-label="Dismiss">
            <Icon name="close" />
          </button>
        </p>
      )}
    </div>
  );
}
