// Draws the pixel backgrounds used by src/index.css (npm run pixels).
// One image pixel = one 4px square on screen; empty pixels are see-through, so
// the card's own background colour shows between them. Kept faint on purpose: one
// soft shade, on the coloured cards only (Sonal found the first version too much).
import { mkdirSync, writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const OUT = new URL("../src/assets/pixels/", import.meta.url);

// One shade per card colour, a step darker than the card itself.
const SHADES = {
  lilac: "#c9b8f4",
  rose: "#f5c4d1",
  mint: "#bee4d3",
  butter: "#eed894",
};

// Ordered (Bayer) dithering: turns a smooth fade into a tidy dot pattern.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const TAU = Math.PI * 2;
// A wave that repeats exactly every 96 pixels, so strips tile with no seam.
const wave = (x) =>
  0.22 * Math.sin((TAU * 2 * x) / 96 + 1) +
  0.14 * Math.sin((TAU * 5 * x) / 96 + 2);

/** Each shape gives a strength per pixel, from 0 (empty) to 1 (filled). */
const SHAPES = {
  // A low band along the bottom edge (the big lilac card).
  rise: { w: 96, h: 16, at: (x, y) => (y / 16) * 0.95 - 0.15 + wave(x) * 0.6 },
  // A few dots in the top-right corner (smaller coloured cards).
  corner: {
    w: 20,
    h: 16,
    at: (x, y) => 0.9 - Math.hypot((20 - x) / 18, y / 14) * 0.95,
  },
};

const FILES = [
  ["lilac", "rise"],
  ...["lilac", "rose", "mint", "butter"].map((c) => [c, "corner"]),
];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function png(shade, { w, h, at }) {
  const rows = Buffer.alloc((w + 1) * h); // a filter byte + one palette index per pixel
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dot = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
      rows[y * (w + 1) + 1 + x] = at(x, y) > dot ? 1 : 0;
    }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 3, 0, 0, 0], 8); // 8-bit palette image
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("PLTE", Buffer.from([0, 0, 0, ...rgb(shade)])),
    chunk("tRNS", Buffer.from([0, 255])),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
for (const [colour, shape] of FILES)
  writeFileSync(new URL(`${colour}-${shape}.png`, OUT), png(SHADES[colour], SHAPES[shape]));
console.log(`Drew ${FILES.length} pixel backgrounds.`);
