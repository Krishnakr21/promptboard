import { api, ApiError } from './api';
import { crop, grabFrame, videos } from './media';
import type { Runners, Value } from './run';

const textOf = (value: Value | undefined) => (value?.type === 'text' ? value.text : '');
const urlOf = (value: Value | undefined) => (value && value.type !== 'text' ? value.url : '');

/** What each block does when it runs. */
export const runners: Runners = {
  text: ({ text }) => ({ type: 'text', text }),

  image: ({ image }) => {
    if (!image) throw new Error('Choose a picture first.');
    return { type: 'image', url: image };
  },

  video: ({ name }, _inputs, _signal, blockId) => {
    const url = videos.get(blockId);
    if (!url) throw new Error(name ? `Choose “${name}” again. Videos are not saved.` : 'Choose a video first.');
    return { type: 'video', url };
  },

  ask: async ({ model, instructions, prompt }, inputs, signal) => {
    const texts = [prompt, ...(inputs.text ?? []).map(textOf)].filter((text) => text.trim());
    try {
      const { text } = await api.ask(
        {
          model,
          instructions: inputs.instructions ? textOf(inputs.instructions[0]) : instructions,
          prompt: texts.join('\n\n'),
          images: (inputs.images ?? []).map(urlOf),
        },
        signal,
      );
      return { type: 'text', text };
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        throw new Error('Log in to use Gemini. Your board will still be here when you come back.');
      }
      throw error;
    }
  },

  crop: async (area, inputs) => {
    const picture = urlOf(inputs.image?.[0]);
    if (!picture) throw new Error('Connect a picture to crop.');
    return { type: 'image', url: await crop(picture, area) };
  },

  frame: async ({ at, unit }, inputs, signal) => {
    const video = urlOf(inputs.video?.[0]);
    if (!video) throw new Error('Connect a video to take the picture from.');
    return { type: 'image', url: await grabFrame(video, at, unit, signal) };
  },
};
