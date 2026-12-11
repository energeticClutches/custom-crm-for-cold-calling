// Draws the app icon (a lead funnel on a blue tile) and writes assets/icon.ico.
// Run with `node scripts/make-icon.mjs` after changing the design.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIZES = [16, 24, 32, 48, 64, 128, 256];

// Shapes on a 256-unit canvas, painted in order: [x, y, width, height, corner radius, colour].
const SHAPES = [
  [8, 8, 240, 240, 52, [37, 83, 224]],
  [52, 60, 152, 34, 17, [255, 255, 255]],
  [74, 111, 108, 34, 17, [191, 211, 254]],
  [96, 162, 64, 34, 17, [255, 255, 255]],
];

function inside(px, py, [x, y, w, h, r]) {
  const dx = Math.max(x + r - px, 0, px - (x + w - r));
  const dy = Math.max(y + r - py, 0, py - (y + h - r));
  return dx * dx + dy * dy <= r * r;
}

/** RGBA pixels, smoothed by sampling each pixel 4 x 4 times. */
function draw(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const samples = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0];
      let hits = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = ((x + (sx + 0.5) / samples) * 256) / size;
          const py = ((y + (sy + 0.5) / samples) * 256) / size;
          const shape = SHAPES.findLast((s) => inside(px, py, s));
          if (!shape) continue;
          hits++;
          shape[5].forEach((c, i) => (sum[i] += c));
        }
      }
      const at = (y * size + x) * 4;
      if (hits) sum.forEach((c, i) => (pixels[at + i] = Math.round(c / hits)));
      pixels[at + 3] = Math.round((hits / (samples * samples)) * 255);
    }
  }
  return pixels;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(zlib.crc32(body), body.length + 4);
  return out;
}

function png(size) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8); // 8 bits per channel, RGBA
  const pixels = draw(size);
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** An .ico file: a directory followed by one PNG per size. */
function ico(sizes) {
  const images = sizes.map(png);
  const directory = Buffer.alloc(6 + sizes.length * 16);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(sizes.length, 4);
  let offset = directory.length;
  sizes.forEach((size, i) => {
    const at = 6 + i * 16;
    directory[at] = size % 256;
    directory[at + 1] = size % 256;
    directory.writeUInt16LE(1, at + 4);
    directory.writeUInt16LE(32, at + 6);
    directory.writeUInt32LE(images[i].length, at + 8);
    directory.writeUInt32LE(offset, at + 12);
    offset += images[i].length;
  });
  return Buffer.concat([directory, ...images]);
}

fs.writeFileSync(path.join(root, 'assets', 'icon.ico'), ico(SIZES));
fs.writeFileSync(path.join(root, 'assets', 'icon.png'), png(256));
console.log('Wrote assets/icon.ico and assets/icon.png');
