import { z } from 'zod';
import { imageSchema, modelSchema } from './blocks';

export const askSchema = z
  .object({
    model: modelSchema,
    instructions: z.string().max(100_000),
    prompt: z.string().max(200_000),
    images: z.array(imageSchema).max(10, 'Connect at most 10 pictures.'),
  })
  .refine((ask) => ask.prompt.trim() || ask.images.length, 'Write a prompt, or connect some text or a picture.');

export type Ask = z.output<typeof askSchema>;
