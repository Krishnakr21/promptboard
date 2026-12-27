import { z } from 'zod';
import { BLOCKS, imageSchema, KINDS, type Kind } from './blocks';
import type { Board } from './graph';
import type { Steps } from './run';

const MAX_TEXT = 20_000;

/** What is kept from one run: the answers, and small copies of the pictures. */
export const runSchema = z.object({
  ms: z.number().int().min(0).max(86_400_000),
  steps: z
    .array(
      z.object({
        block: z.string().max(40),
        kind: z.enum(KINDS as [Kind, ...Kind[]]),
        status: z.enum(['done', 'failed', 'skipped']),
        ms: z.number().int().min(0).optional(),
        text: z.string().max(MAX_TEXT).optional(),
        picture: imageSchema.max(100_000).optional(),
        error: z.string().max(2_000).optional(),
      }),
    )
    .max(100),
});
export type RunSummary = z.output<typeof runSchema>;
export type RunRecord = RunSummary & { id: string; createdAt: string };

export async function summarize(
  board: Board,
  steps: Steps,
  ms: number,
  shrink: (url: string) => Promise<string>,
): Promise<RunSummary> {
  const kept = await Promise.all(
    board.blocks.map(async ({ id: block, kind }) => {
      const step = steps[block];
      if (!step || step.status === 'waiting' || step.status === 'running') return [];
      const { status, output } = step;
      return [
        {
          block,
          kind,
          status,
          ms: step.ms,
          error: step.error?.slice(0, 2_000),
          text: output?.type === 'text' ? output.text.slice(0, MAX_TEXT) : undefined,
          picture: output?.type === 'image' ? await shrink(output.url).catch(() => undefined) : undefined,
        },
      ];
    }),
  );
  return { ms: Math.round(ms), steps: kept.flat() };
}

export const runTitle = ({ steps }: RunSummary) => {
  const failed = steps.filter((step) => step.status === 'failed');
  if (failed.length) return `${BLOCKS[failed[0]!.kind].title} failed`;
  if (steps.some((step) => step.status === 'skipped')) return 'Stopped';
  return steps.length === 1 ? '1 block finished' : `${steps.length} blocks finished`;
};
