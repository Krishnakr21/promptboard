'use client';

import { useReactFlow, useViewport, type FitViewOptions } from '@xyflow/react';
import { Icon, type IconName } from '@/components/icon';
import { useEditor } from '@/lib/store';

export type Tool = 'move' | 'select';

/** Leaves room for the toolbar at the bottom. */
export const FIT: FitViewOptions = { padding: { x: '32px', top: '24px', bottom: '80px' }, maxZoom: 1 };

export function Toolbar({ tool, onTool }: { tool: Tool; onTool: (tool: Tool) => void }) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const { zoom } = useViewport();
  const { undo, redo } = useEditor.getState();
  const canUndo = useEditor((state) => state.past.length > 0);
  const canRedo = useEditor((state) => state.future.length > 0);
  const button = (icon: IconName, label: string, onClick: () => unknown, more: { disabled?: boolean; pressed?: boolean } = {}) => (
    <button className="quiet" onClick={() => void onClick()} disabled={more.disabled} aria-pressed={more.pressed} aria-label={label} title={label}>
      <Icon name={icon} />
    </button>
  );
  return (
    <div className="toolbar" role="toolbar" aria-label="Canvas tools">
      {button('hand', 'Move around the canvas', () => onTool('move'), { pressed: tool === 'move' })}
      {button('select', 'Select several blocks', () => onTool('select'), { pressed: tool === 'select' })}
      <hr />
      {button('undo', 'Undo', undo, { disabled: !canUndo })}
      {button('redo', 'Redo', redo, { disabled: !canRedo })}
      <hr />
      {button('minus', 'Zoom out', () => zoomOut())}
      <output>{Math.round(zoom * 100)}%</output>
      {button('plus', 'Zoom in', () => zoomIn())}
      {button('fit', 'Show the whole board', () => fitView(FIT))}
    </div>
  );
}
