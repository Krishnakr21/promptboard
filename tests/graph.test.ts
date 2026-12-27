import { describe, expect, test } from 'vitest';
import { boardSchema, blocksBefore, occupied, wireProblem, type Board } from '@/lib/graph';
import { block } from './helpers';

const board: Board = {
  blocks: [block('t', 'text'), block('a', 'ask'), block('b', 'ask'), block('i', 'image'), block('v', 'video'), block('c', 'crop')],
  wires: [
    { from: 't', to: 'a', port: 'text' },
    { from: 'a', to: 'b', port: 'text' },
  ],
};

describe('connecting blocks', () => {
  test('accepts a wire between matching types', () => {
    expect(wireProblem(board, { from: 'i', to: 'a', port: 'images' })).toBeNull();
    expect(wireProblem(board, { from: 'i', to: 'c', port: 'image' })).toBeNull();
  });
  test('explains why types do not match', () => {
    expect(wireProblem(board, { from: 'v', to: 'c', port: 'image' })).toBe('This input takes a picture, but Video gives a video.');
    expect(wireProblem(board, { from: 't', to: 'a', port: 'images' })).toMatch('takes a picture');
  });
  test('refuses loops, however long', () => {
    expect(wireProblem(board, { from: 'a', to: 'a', port: 'text' })).toMatch('loop');
    expect(wireProblem(board, { from: 'b', to: 'a', port: 'text' })).toMatch('loop');
  });
  test('refuses blocks and inputs that do not exist', () => {
    expect(wireProblem(board, { from: 't', to: 'zzz', port: 'text' })).not.toBeNull();
    expect(wireProblem(board, { from: 't', to: 'a', port: 'zzz' })).not.toBeNull();
  });
  test('knows which inputs take one wire', () => {
    expect(occupied(board, { from: 'i', to: 'c', port: 'image' })).toBe(false);
    expect(occupied(board, { from: 'b', to: 'a', port: 'text' })).toBe(false);
    expect(occupied(board, { from: 't', to: 'a', port: 'text' })).toBe(true);
    const used = { ...board, wires: [{ from: 't', to: 'a', port: 'instructions' }] };
    expect(occupied(used, { from: 'b', to: 'a', port: 'instructions' })).toBe(true);
  });
  test('finds everything a block needs', () => {
    expect(blocksBefore(board, 'b')).toEqual(new Set(['a', 't']));
    expect(blocksBefore(board, 't')).toEqual(new Set());
  });
});

describe('checking a saved board', () => {
  const valid = (value: unknown) => boardSchema.safeParse(value).success;
  const wire = (from: string, to: string, port: string) => ({ from, to, port });

  test('accepts a good board and fills in missing settings', () => {
    const saved = { blocks: [{ id: 'a', kind: 'ask', x: 1, y: 2, data: { prompt: 'Hi' } }], wires: [] };
    expect(boardSchema.parse(saved).blocks[0]!.data).toEqual({ model: 'gemini-helium', instructions: '', prompt: 'Hi' });
  });
  test('replaces a retired model instead of refusing the board', () => {
    const saved = { blocks: [{ id: 'a', kind: 'ask', x: 0, y: 0, data: { model: 'gemini-1.0' } }], wires: [] };
    expect(boardSchema.parse(saved).blocks[0]!.data).toMatchObject({ model: 'gemini-helium' });
  });
  test('refuses loops, wrong types, double wires and repeated ids', () => {
    expect(valid(board)).toBe(true);
    expect(valid({ ...board, wires: [...board.wires, wire('b', 'a', 'text')] })).toBe(false);
    expect(valid({ ...board, wires: [wire('v', 'c', 'image')] })).toBe(false);
    expect(valid({ ...board, wires: [wire('t', 'a', 'text'), wire('t', 'a', 'text')] })).toBe(false);
    expect(valid({ ...board, wires: [wire('t', 'a', 'instructions'), wire('b', 'a', 'instructions')] })).toBe(false);
    expect(valid({ blocks: [block('t', 'text'), block('t', 'text')], wires: [] })).toBe(false);
  });
  test('refuses unknown blocks and pictures that are not pictures', () => {
    expect(valid({ blocks: [{ id: 'x', kind: 'shell', x: 0, y: 0, data: {} }], wires: [] })).toBe(false);
    const image = (url: string) => valid({ blocks: [{ id: 'i', kind: 'image', x: 0, y: 0, data: { image: url } }], wires: [] });
    expect(image('data:image/png;base64,AAAA')).toBe(true);
    expect(image('data:image/svg+xml;base64,AAAA')).toBe(false);
    expect(image('https://example.com/a.png')).toBe(false);
  });
});
