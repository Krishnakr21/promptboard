import type { Block, Board } from './graph';

const model = 'gemini-helium' as const;
const text = (id: string, x: number, y: number, value: string): Block => ({ id, kind: 'text', x, y, data: { text: value } });
const ask = (id: string, x: number, y: number, prompt: string, instructions = ''): Block => ({
  id,
  kind: 'ask',
  x,
  y,
  data: { model, instructions, prompt },
});

export const EXAMPLES: Record<string, { name: string; about: string; board: Board }> = {
  launch: {
    name: 'Launch post in two voices',
    about: 'One set of notes becomes two posts at the same time, and a last step picks the better one.',
    board: {
      blocks: [
        text('notes', 0, 210, 'A reusable water bottle that shows how much you drank today. Steel, 750 ml, the battery lasts a year.'),
        ask('playful', 380, -60, 'Write a playful launch post in under 40 words about this product:'),
        ask('plain', 380, 480, 'Write a plain, factual launch post in under 40 words about this product:'),
        ask('pick', 760, 210, 'Here are two launch posts. Pick the stronger one, and say why in two sentences:'),
      ],
      wires: [
        { from: 'notes', to: 'playful', port: 'text' },
        { from: 'notes', to: 'plain', port: 'text' },
        { from: 'playful', to: 'pick', port: 'text' },
        { from: 'plain', to: 'pick', port: 'text' },
      ],
    },
  },
  photo: {
    name: 'Describe part of a photo',
    about: 'Crops a photo to the part that matters, then asks Gemini to write a caption and alt text.',
    board: {
      blocks: [
        { id: 'photo', kind: 'image', x: 0, y: 0, data: { image: '', name: '' } },
        { id: 'part', kind: 'crop', x: 340, y: 0, data: { x: 10, y: 10, width: 80, height: 80 } },
        ask('caption', 700, -180, 'Write a short caption for this photo.'),
        ask('alt', 700, 350, 'Write alt text for this photo, for someone who cannot see it. One sentence.'),
      ],
      wires: [
        { from: 'photo', to: 'part', port: 'image' },
        { from: 'part', to: 'caption', port: 'images' },
        { from: 'part', to: 'alt', port: 'images' },
      ],
    },
  },
};
