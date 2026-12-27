import { z } from 'zod';

/** What can travel along a wire. */
export type Signal = 'text' | 'image' | 'video';

// Google retires models over time: https://ai.google.dev/gemini-api/docs/models
export const MODELS = {
  'gemini-helium': 'Gemini Helium',
  'gemini-3.8-flash': 'Gemini 3.8 Flash',
  'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite',
} as const;
export const modelSchema = z.enum(Object.keys(MODELS) as [keyof typeof MODELS]);

export const imageSchema = z.string().regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/);

const percent = z.number().min(0).max(100);

/** The settings a person can change in each kind of block. */
export const blockData = {
  text: z.object({ text: z.string().max(50_000).default('') }),
  image: z.object({ image: z.union([imageSchema, z.literal('')]).default(''), name: z.string().max(200).default('') }),
  // The video itself stays in the browser. Only its name is saved.
  video: z.object({ name: z.string().max(200).default('') }),
  ask: z.object({
    // A board saved with a retired model falls back to the first one.
    model: modelSchema.catch('gemini-helium').default('gemini-helium'),
    instructions: z.string().max(20_000).default(''),
    prompt: z.string().max(50_000).default(''),
  }),
  crop: z.object({
    x: percent.default(10),
    y: percent.default(10),
    width: percent.default(80),
    height: percent.default(80),
  }),
  frame: z.object({ at: z.number().min(0).max(100_000).default(0), unit: z.enum(['seconds', 'percent']).default('seconds') }),
};

export type Kind = keyof typeof blockData;
export type DataOf<K extends Kind> = z.output<(typeof blockData)[K]>;

export interface Port {
  id: string;
  label: string;
  type: Signal;
  /** Takes any number of wires instead of one. */
  many?: boolean;
}

interface BlockInfo {
  title: string;
  hint: string;
  inputs: Port[];
  output: Signal;
}

export const BLOCKS: Record<Kind, BlockInfo> = {
  text: { title: 'Text', hint: 'Words to send to other blocks', inputs: [], output: 'text' },
  image: { title: 'Image', hint: 'A picture from your device', inputs: [], output: 'image' },
  video: { title: 'Video', hint: 'A clip to take frames from', inputs: [], output: 'video' },
  ask: {
    title: 'Ask Gemini',
    hint: 'Answers using text and pictures',
    inputs: [
      { id: 'instructions', label: 'Instructions', type: 'text' },
      { id: 'text', label: 'Text', type: 'text', many: true },
      { id: 'images', label: 'Images', type: 'image', many: true },
    ],
    output: 'text',
  },
  crop: {
    title: 'Crop',
    hint: 'Keeps one part of a picture',
    inputs: [{ id: 'image', label: 'Image', type: 'image' }],
    output: 'image',
  },
  frame: {
    title: 'Video frame',
    hint: 'Turns one moment into a picture',
    inputs: [{ id: 'video', label: 'Video', type: 'video' }],
    output: 'image',
  },
};

export const KINDS = Object.keys(BLOCKS) as Kind[];
