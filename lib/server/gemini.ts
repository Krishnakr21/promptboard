import type { Ask } from '@/lib/ask';
import { HttpError } from './http';

// Must stay below maxDuration in app/api/ask/route.ts.
const TIME_LIMIT_MS = 50_000;
const ATTEMPTS = 3;
const MAX_OUTPUT_TOKENS = 8192;

interface Answer {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
}

/** Asks Gemini. If it is busy, waits a little and tries again. */
export async function askGemini(ask: Ask, waitMs = 1000): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new HttpError(503, 'Gemini is not set up on this site yet.');

  const base = process.env.GEMINI_API_URL ?? 'https://generativelanguage.googleapis.com';
  const parts = ask.images.map((url) => {
    const [, type, data] = /^data:([^;]+);base64,(.+)$/s.exec(url)!;
    return { inlineData: { mimeType: type, data } } as object;
  });
  if (ask.prompt.trim()) parts.push({ text: ask.prompt });
  const body = JSON.stringify({
    ...(ask.instructions.trim() && { systemInstruction: { parts: [{ text: ask.instructions }] } }),
    contents: [{ role: 'user', parts }],
    generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
  });

  const deadline = AbortSignal.timeout(TIME_LIMIT_MS);
  for (let attempt = 1; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(`${base}/v1beta/models/${ask.model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body,
        signal: deadline,
      });
      if (response.ok) return readAnswer((await response.json()) as Answer);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      if (deadline.aborted) throw new HttpError(504, 'Gemini took too long to answer. Try again.');
      console.error('Could not reach Gemini:', error);
      throw new HttpError(502, 'Could not reach Gemini. Try again.');
    }

    const details = (await response.text().catch(() => '')).slice(0, 500);
    const busy = response.status === 429 || response.status >= 500;
    if (busy && attempt < ATTEMPTS) {
      await new Promise((resolve) => setTimeout(resolve, waitMs * 3 ** (attempt - 1)));
      continue;
    }
    console.error(`Gemini answered ${response.status}:`, details);
    if (response.status === 429) throw new HttpError(429, 'The Gemini limit was reached. Wait a minute and try again.');
    if (busy) throw new HttpError(502, 'Gemini is busy right now. Try again in a moment.');
    if (details.includes('API_KEY_INVALID') || response.status === 401 || response.status === 403) {
      throw new HttpError(502, "Gemini did not accept this site's API key.");
    }
    throw new HttpError(502, 'Gemini refused this request. Check the prompt and pictures.');
  }
}

function readAnswer({ candidates }: Answer): string {
  const candidate = candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .map((part) => (part.thought ? '' : (part.text ?? '')))
    .join('')
    .trim();
  if (!text) throw new HttpError(502, 'Gemini gave no answer. It may have blocked this request.');
  return candidate?.finishReason === 'MAX_TOKENS' ? `${text}\n\n[Cut off: the answer was too long]` : text;
}
