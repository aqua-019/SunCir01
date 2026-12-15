// The pass code as a QR code (step 24), for the pass email. Server only: the QR library (qr, MIT or Apache-2.0, no
// dependencies) is a server dependency and never reaches public/.
//
// passQrPng(code) answers a PNG (a Buffer): black modules on white, 1 bit a pixel, with the quiet zone of 4 modules
// the standard asks for. The QR holds the pass code and nothing else (SC-XXXX-XXXX-XXXX), so a pass code reads as
// alphanumeric and fits version 1 at error correction level M: 21 modules, 29 with the quiet zone, drawn at 12 pixels a
// module (348 pixels) and shown at half that, so it stays sharp on a phone. Null for anything that is not a pass code
// of letters, digits and dashes.
//
// The PNG is written here (signature, IHDR, one IDAT, IEND, each chunk with its CRC-32), so there is no image library.

import { deflateSync } from 'node:zlib';
import encodeQR from 'qr';

export const QR_SCALE = 12;
export const QR_BORDER = 4;
// What the pass email shows it at, in CSS pixels: half its size in pixels.
export const QR_SHOWN = 174;

const CODE = /^[A-Z0-9-]{1,32}$/;

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/** The QR's modules for a pass code, with the quiet zone: rows of booleans, true for black. Null if it is not a code. */
export function passQrModules(code) {
  const text = String(code ?? '').trim();
  if (!CODE.test(text)) return null;
  return encodeQR(text, 'raw', { ecc: 'medium', border: QR_BORDER });
}

/** A black-and-white PNG of these modules, scale pixels a module. */
export function pngOf(modules, scale = QR_SCALE) {
  const size = modules.length * scale;
  const rowBytes = Math.ceil(size / 8);
  const raw = Buffer.alloc((rowBytes + 1) * size); // each row: filter 0, then the bits; 0 is black, 1 is white
  for (let y = 0; y < size; y++) {
    const row = modules[Math.floor(y / scale)];
    const at = y * (rowBytes + 1);
    for (let x = 0; x < size; x++) {
      if (!row[Math.floor(x / scale)]) raw[at + 1 + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 1; // bit depth
  ihdr[9] = 0; // greyscale
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // filter method 0
  ihdr[12] = 0; // not interlaced
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The pass code's QR code as a PNG Buffer, or null when it is not a pass code. */
export function passQrPng(code) {
  const modules = passQrModules(code);
  return modules ? pngOf(modules) : null;
}
