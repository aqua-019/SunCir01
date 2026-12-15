// A camera for the scanning journey (step 24): Chromium's fake video capture plays a Y4M file, so the door screen's
// "Scan a pass" sees a pass's QR code as a phone's camera would. The code is drawn from lib/qr.js, the same modules
// the pass email's PNG is made of, black on white in the middle of each frame.
import { writeFileSync } from 'node:fs';
import { passQrModules } from '../../lib/qr.js';

const WHITE = 235; // video black and white (BT.601 studio range)
const BLACK = 16;

/** Writes a Y4M video of the pass code's QR code to file and answers the Chromium flags that play it as the camera. */
export function passCamera(code, file, { width = 640, height = 480, frames = 10 } = {}) {
  const modules = passQrModules(code);
  if (!modules) throw new Error('not a pass code');
  const n = modules.length;
  const scale = Math.floor((Math.min(width, height) * 0.8) / n);
  const size = n * scale;
  const x0 = (width - size) >> 1;
  const y0 = (height - size) >> 1;
  const luma = Buffer.alloc(width * height, WHITE);
  for (let y = 0; y < size; y++) {
    const row = modules[Math.floor(y / scale)];
    for (let x = 0; x < size; x++) if (row[Math.floor(x / scale)]) luma[(y0 + y) * width + x0 + x] = BLACK;
  }
  const chroma = Buffer.alloc((width / 2) * (height / 2), 128);
  const frame = Buffer.concat([Buffer.from('FRAME\n'), luma, chroma, chroma]);
  const header = Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420jpeg\n`);
  writeFileSync(file, Buffer.concat([header, ...Array.from({ length: frames }, () => frame)]));
  return ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${file}`];
}
