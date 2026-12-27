'use client';

import { Handle, Position, useReactFlow } from '@xyflow/react';
import { memo, useRef, useState, type ChangeEvent, type PointerEvent, type ReactNode } from 'react';
import { Icon } from '@/components/icon';
import { BLOCKS, MODELS, type DataOf, type Kind } from '@/lib/blocks';
import { readPicture, videos } from '@/lib/media';
import type { Step } from '@/lib/run';
import { useEditor, type BlockNode } from '@/lib/store';

const STATUS: Record<Step['status'], string> = {
  waiting: 'Waiting',
  running: 'Running',
  done: 'Done',
  failed: 'Failed',
  skipped: 'Skipped',
};

export const seconds = (ms: number) => (ms < 100 ? 'under 0.1 s' : `${(ms / 1000).toFixed(1)} s`);

/** The blocks connected to one input. */
function useSources(id: string, port: string): BlockNode[] {
  const nodes = useEditor((state) => state.nodes);
  const edges = useEditor((state) => state.edges);
  return edges
    .filter((edge) => edge.target === id && edge.targetHandle === port)
    .flatMap((edge) => nodes.find((node) => node.id === edge.source) ?? []);
}

interface Props<K extends Kind> {
  id: string;
  data: DataOf<K>;
}

const bodies: { [K in Kind]: (props: Props<K>) => ReactNode } = {
  text: function TextBody({ id, data }) {
    const edit = useEditor((state) => state.edit);
    return (
      <textarea
        aria-label="Text"
        className="nodrag nowheel"
        rows={5}
        placeholder="Write or paste some text"
        value={data.text}
        onChange={(event) => edit(id, { text: event.target.value })}
      />
    );
  },

  image: function ImageBody({ id, data }) {
    const { edit, say } = useEditor.getState();
    const choose = (file: File) =>
      readPicture(file).then(
        (image) => edit(id, { image, name: file.name.slice(0, 200) }),
        (error: Error) => say(error.message),
      );
    return (
      <FilePicker accept="image/*" label={data.image ? data.name || 'Change picture' : 'Choose a picture'} onFile={choose}>
        {data.image && <img src={data.image} alt={data.name} />}
      </FilePicker>
    );
  },

  video: function VideoBody({ id, data }) {
    const { edit } = useEditor.getState();
    const choose = (file: File) => {
      const old = videos.get(id);
      if (old) URL.revokeObjectURL(old);
      videos.set(id, URL.createObjectURL(file));
      edit(id, { name: file.name.slice(0, 200) });
    };
    const url = videos.get(id);
    return (
      <>
        {url && <video className="nodrag" src={url} controls muted playsInline />}
        <FilePicker accept="video/*" label={data.name ? (url ? data.name : `Choose “${data.name}” again`) : 'Choose a video'} onFile={choose} />
        <p className="hint">Stays on this device. It is not uploaded or saved.</p>
      </>
    );
  },

  ask: function AskBody({ id, data }) {
    const edit = useEditor((state) => state.edit);
    const [instructions] = useSources(id, 'instructions');
    const texts = useSources(id, 'text').length;
    const images = useSources(id, 'images').length;
    const connected = [texts && `${texts} text${texts > 1 ? 's' : ''}`, images && `${images} picture${images > 1 ? 's' : ''}`]
      .filter(Boolean)
      .join(' and ');
    return (
      <>
        <label className="row">
          Model
          <select className="nodrag" value={data.model} onChange={(event) => edit(id, { model: event.target.value })}>
            {Object.entries(MODELS).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Instructions
          {instructions ? (
            <span className="connected">Taken from {BLOCKS[instructions.type].title}</span>
          ) : (
            <textarea
              className="nodrag nowheel"
              rows={1}
              placeholder="Optional: how to answer"
              value={data.instructions}
              onChange={(event) => edit(id, { instructions: event.target.value })}
            />
          )}
        </label>
        <label>
          Prompt
          <textarea
            className="nodrag nowheel"
            rows={3}
            placeholder="What do you want to ask?"
            value={data.prompt}
            onChange={(event) => edit(id, { prompt: event.target.value })}
          />
        </label>
        {connected && <span className="connected">Sent with {connected} from other blocks</span>}
      </>
    );
  },

  crop: function CropBody({ id, data }) {
    const { edit } = useEditor.getState();
    const [source] = useSources(id, 'image');
    const result = useEditor((state) => (source ? state.steps[source.id]?.output : undefined));
    const url = source?.type === 'image' ? source.data.image : result?.type === 'image' ? result.url : '';
    const start = useRef<{ x: number; y: number } | null>(null);

    const point = (event: PointerEvent<HTMLElement>) => {
      const box = event.currentTarget.getBoundingClientRect();
      const inside = (value: number) => Math.round(Math.min(100, Math.max(0, value * 100)));
      return { x: inside((event.clientX - box.left) / box.width), y: inside((event.clientY - box.top) / box.height) };
    };
    const drag = (event: PointerEvent<HTMLElement>) => {
      if (!start.current) return;
      const [a, b] = [start.current, point(event)];
      const width = Math.abs(a.x - b.x);
      const height = Math.abs(a.y - b.y);
      if (width && height) edit(id, { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width, height });
    };
    const change = (field: keyof typeof data) => (event: ChangeEvent<HTMLInputElement>) => {
      const value = Math.min(100, Math.max(0, event.target.valueAsNumber || 0));
      edit(id, { [field]: value });
    };
    const area = { left: `${data.x}%`, top: `${data.y}%`, width: `${data.width}%`, height: `${data.height}%` };

    return (
      <>
        {url ? (
          <div
            className="crop nodrag nopan"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              start.current = point(event);
            }}
            onPointerMove={drag}
            onPointerUp={() => (start.current = null)}
            onPointerCancel={() => (start.current = null)}
          >
            <img src={url} alt="" draggable={false} />
            <span className="crop-area" style={area} />
          </div>
        ) : (
          <p className="hint">Connect a picture, then drag over the part to keep.</p>
        )}
        <div className="numbers">
          {(['x', 'y', 'width', 'height'] as const).map((field) => (
            <label key={field}>
              {{ x: 'Left', y: 'Top', width: 'Width', height: 'Height' }[field]} %
              <input className="nodrag" type="number" min={0} max={100} value={data[field]} onChange={change(field)} />
            </label>
          ))}
        </div>
      </>
    );
  },

  frame: function FrameBody({ id, data }) {
    const edit = useEditor((state) => state.edit);
    const max = data.unit === 'percent' ? 100 : 100_000;
    return (
      <div className="numbers">
        <label>
          Take the picture at
          <input
            className="nodrag"
            type="number"
            min={0}
            max={max}
            step={data.unit === 'percent' ? 1 : 0.1}
            value={data.at}
            onChange={(event) => edit(id, { at: Math.min(max, Math.max(0, event.target.valueAsNumber || 0)) })}
          />
        </label>
        <label>
          Unit
          <select
            className="nodrag"
            value={data.unit}
            onChange={(event) => edit(id, { unit: event.target.value, at: Math.min(data.at, 100) })}
          >
            <option value="seconds">seconds</option>
            <option value="percent">% of the video</option>
          </select>
        </label>
      </div>
    );
  },
};

function FilePicker(props: { accept: string; label: string; onFile: (file: File) => void; children?: ReactNode }) {
  const [over, setOver] = useState(false);
  const take = (files: FileList | null) => files?.[0] && props.onFile(files[0]);
  return (
    <label
      className={`picker nodrag ${over ? 'over' : ''}`}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setOver(false);
        take(event.dataTransfer.files);
      }}
    >
      {props.children}
      <span>{props.label}</span>
      <input
        type="file"
        accept={props.accept}
        onChange={(event) => {
          take(event.target.files);
          event.target.value = ''; // So that the same file can be chosen again.
        }}
      />
    </label>
  );
}

function Result({ step }: { step: Step }) {
  const say = useEditor((state) => state.say);
  const { status, output, error } = step;
  if (status === 'failed') return <p className="result error">{error}</p>;
  if (status !== 'done' || !output) return null;
  if (output.type !== 'text') return output.type === 'image' && <img className="result" src={output.url} alt="Result" />;
  const copy = () =>
    navigator.clipboard.writeText(output.text).then(
      () => say('Copied.'),
      () => say('Your browser did not allow copying.'),
    );
  return (
    <div className="result">
      <button className="quiet nodrag" onClick={copy} aria-label="Copy the answer" title="Copy">
        <Icon name="copy" />
      </button>
      <div className="answer nodrag nowheel">{output.text}</div>
    </div>
  );
}

export const BlockCard = memo(function BlockCard({ id, type, data, selected }: Pick<BlockNode, 'id' | 'type' | 'data'> & { selected: boolean }) {
  const { title, inputs, output } = BLOCKS[type];
  const step = useEditor((state) => state.steps[id]);
  const busy = useEditor((state) => state.stop !== null);
  const { deleteElements } = useReactFlow();
  const Body = bodies[type] as (props: Props<Kind>) => ReactNode;
  // Text and pictures already show what they give, so a result would repeat it.
  const showResult = step && (inputs.length > 0 || step.status === 'failed');

  return (
    <article className={`block ${selected ? 'selected' : ''} ${step?.status ?? ''}`} aria-label={title}>
      <header>
        <span className={`badge ${output}`}>
          <Icon name={type} />
        </span>
        <h2>{title}</h2>
        {step && (
          <span className="status" role="status">
            {STATUS[step.status]}
            {step.status === 'done' && inputs.length > 0 && step.ms !== undefined && ` in ${seconds(step.ms)}`}
          </span>
        )}
        {inputs.length > 0 && (
          <button
            className="quiet nodrag"
            disabled={busy}
            onClick={() => useEditor.getState().run(id)}
            aria-label={`Run only ${title}`}
            title="Run this block and what it needs"
          >
            <Icon name="play" />
          </button>
        )}
        <button className="quiet nodrag" onClick={() => deleteElements({ nodes: [{ id }] })} aria-label={`Delete ${title}`} title="Delete">
          <Icon name="close" />
        </button>
      </header>
      {inputs.length > 0 && (
        <ul className="ports">
          {inputs.map((port) => (
            <li key={port.id}>
              <Handle type="target" position={Position.Left} id={port.id} className={port.type} aria-label={`${port.label} input`} />
              {port.label}
            </li>
          ))}
        </ul>
      )}
      <Handle type="source" position={Position.Right} className={output} aria-label={`${title} output`} />
      <div className="body">
        <Body id={id} data={data} />
      </div>
      {showResult && <Result step={step} />}
    </article>
  );
});
