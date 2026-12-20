// Draws the pixel backgrounds used by src/index.css (npm run pixels).
// One image pixel = one 4px square on screen; empty pixels are see-through, so
// the card's own background colour shows between them.
import { mkdirSync, writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const OUT = new URL("../src/assets/pixels/", import.meta.url);

// [lighter, deeper] shade of each card colour.
const SHADES = {
  lilac: ["#c6b4f3", "#a88de8"],
  rose: ["#f4bfcd", "#e893ac"],
  mint: ["#b6e0cd", "#86c8a9"],
  butter: ["#ecd488", "#dcb553"],
  card: ["#e7e1f2", "#dcd3ef"],
  "card-dark": ["#292339", "#3a3054"],
  page: ["#f3effc", "#e4daf8"],
  "page-dark": ["#1a1625", "#2a2142"],
};

// Ordered (Bayer) dithering: turns a smooth fade into a tidy dot pattern.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const TAU = Math.PI * 2;
// A wave that repeats exactly every 96 pixels, so strips tile with no seam.
const wave = (x) =>
  0.22 * Math.sin((TAU * 2 * x) / 96 + 1) +
  0.14 * Math.sin((TAU * 5 * x) / 96 + 2);

/** Each shape gives a strength per pixel: 0 = empty, 1 = lighter, 2 = deeper. */
const SHAPES = {
  // Rising from the bottom edge (the big lilac card).
  rise: { w: 96, h: 40, at: (x, y) => (y / 40) * 2.1 - 0.35 + wave(x) * 1.5 },
  // A thin band along the bottom (Stats tiles).
  low: { w: 96, h: 12, at: (x, y) => (y / 12) * 1.7 - 0.3 + wave(x) * 1.2 },
  // Gathered in the top-right corner (every other card).
  corner: {
    w: 36,
    h: 28,
    at: (x, y) => 1.9 - Math.hypot((36 - x) / 30, y / 22) * 1.9 + wave(x + y) * 0.8,
  },
  // Fading down from the top of the page.
  top: { w: 96, h: 32, at: (x, y) => 1.5 - y / 15 + wave(x) * 1.4 },
};

const FILES = [
  ["lilac", "rise"],
  ...["lilac", "rose", "mint", "butter"].flatMap((c) => [[c, "corner"], [c, "low"]]),
  ["card", "corner"],
  ["card-dark", "corner"],
  ["page", "top"],
  ["page-dark", "top"],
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

function png([light, deep], { w, h, at }) {
  const rows = Buffer.alloc((w + 1) * h); // a filter byte + one palette index per pixel
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = Math.max(0, Math.min(2, at(x, y)));
      const dot = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
      rows[y * (w + 1) + 1 + x] = Math.min(2, Math.floor(k) + (k % 1 > dot ? 1 : 0));
    }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 3, 0, 0, 0], 8); // 8-bit palette image
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("PLTE", Buffer.from([0, 0, 0, ...rgb(light), ...rgb(deep)])),
    chunk("tRNS", Buffer.from([0, 255, 255])),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
for (const [colour, shape] of FILES)
  writeFileSync(new URL(`${colour}-${shape}.png`, OUT), png(SHADES[colour], SHAPES[shape]));
console.log(`Drew ${FILES.length} pixel backgrounds.`);
