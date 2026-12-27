// Everything here runs in the browser, so pictures and videos never have to be
// uploaded just to be cropped.

const MAX_SIDE = 1280;

/** Videos chosen in this tab, by block. They are not saved. */
export const videos = new Map<string, string>();

function toJpeg(source: CanvasImageSource, area: { x: number; y: number; width: number; height: number }, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(area.width, area.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(area.width * scale));
  canvas.height = Math.max(1, Math.round(area.height * scale));
  const context = canvas.getContext('2d')!;
  // JPEG has no transparency, and would turn it black.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

async function load(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

/** Reads a picture and makes it small enough to save and send. */
export async function readPicture(file: File): Promise<string> {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error('Your browser cannot open this file as a picture.');
  });
  return toJpeg(picture, { x: 0, y: 0, width: picture.width, height: picture.height }, MAX_SIDE);
}

export async function thumbnail(url: string): Promise<string> {
  const image = await load(url);
  return toJpeg(image, { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight }, 240);
}

/** The area is given in percent, so it still fits when the picture changes. */
export async function crop(url: string, area: { x: number; y: number; width: number; height: number }): Promise<string> {
  const image = await load(url);
  const x = Math.round((area.x / 100) * image.naturalWidth);
  const y = Math.round((area.y / 100) * image.naturalHeight);
  const width = Math.min(Math.round((area.width / 100) * image.naturalWidth), image.naturalWidth - x);
  const height = Math.min(Math.round((area.height / 100) * image.naturalHeight), image.naturalHeight - y);
  if (width < 1 || height < 1) throw new Error('The crop area is empty. Make it larger.');
  return toJpeg(image, { x, y, width, height }, MAX_SIDE);
}

/** Takes the picture shown at one moment of a video. */
export async function grabFrame(url: string, at: number, unit: 'seconds' | 'percent', signal: AbortSignal): Promise<string> {
  const video = document.createElement('video');
  const event = (name: string) =>
    new Promise<void>((resolve, reject) => {
      video.addEventListener(name, () => resolve(), { once: true });
      video.addEventListener('error', () => reject(new Error('Your browser cannot play this video.')), { once: true });
      signal.addEventListener('abort', () => reject(new Error('Stopped')), { once: true });
    });
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const ready = event('loadeddata');
  video.src = url;
  await ready;

  // Videos recorded in a browser only know their length once the end is reached.
  if (!Number.isFinite(video.duration)) {
    const measured = event('durationchange');
    video.currentTime = 1e7;
    await measured;
  }
  const time = unit === 'percent' ? (Math.min(at, 100) / 100) * video.duration : at;
  if (time > video.duration) throw new Error(`This video is only ${video.duration.toFixed(1)} seconds long.`);
  const arrived = event('seeked');
  video.currentTime = Math.min(time, Math.max(0, video.duration - 0.05));
  await arrived;
  return toJpeg(video, { x: 0, y: 0, width: video.videoWidth, height: video.videoHeight }, MAX_SIDE);
}
