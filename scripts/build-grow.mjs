#!/usr/bin/env node
// Draws Topiary's grow mark as two sprite sheets for the topiary mod: mods/topiary/grow-light.png and grow-dark.png.
// A hedge grows, a clip sweeps down it, the clipped shape stands, then drops its leaves and the next one grows.
// The frames are a port of src/grow.tsx in aglowinthefield/topiary (35fee56), and the colours are its
// --grow-* tokens from src/styles/house-topiary.css. Needs ImageMagick 7.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GROW } from "../mods/topiary/grow.js";

const size = 16;
const cx = 7.5;
const at = (x, y) => y * size + x;
const noise = (x, y, seed) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
};
const shade = (dx, dy, edge) => (dx + dy < -edge ? "light" : dx + dy > edge ? "dark" : "mid");

function withTrunk() {
  const pixels = new Map();
  for (let y = 13; y < size; y++) for (const x of [7, 8]) pixels.set(at(x, y), "trunk");
  return pixels;
}

function bush(seed) {
  const pixels = new Map();
  for (let y = 0; y < 13; y++)
    for (let x = 0; x < size; x++) {
      const dx = x - cx, dy = y - 6.6, n = noise(x, y, seed);
      if (Math.hypot(dx, dy) > 6.3 + n * 1.4 - 0.7) continue;
      pixels.set(at(x, y), n > 0.82 ? "light" : n < 0.18 ? "dark" : shade(dx, dy, 5.5));
    }
  return pixels;
}

function ball(pixels, cy, r) {
  for (let y = 0; y < 13; y++)
    for (let x = 0; x < size; x++) {
      const dx = x - cx, dy = y - cy;
      if (Math.hypot(dx, dy) <= r) pixels.set(at(x, y), shade(dx, dy, r * 0.55));
    }
  return pixels;
}

const shapes = [
  () => ball(new Map(), 6.5, 5.6),
  () => {
    const pixels = new Map();
    for (let y = 0; y < 13; y++)
      for (let x = 2; x < 14; x++) {
        const half = 2.75 * (1 - Math.abs(x - cx) / 5.5);
        if (Math.abs(y - 3.75) <= half) pixels.set(at(x, y), "light");
        else if (y > 3.75 + half && y <= 8.75 + half) pixels.set(at(x, y), x < cx ? "mid" : "dark");
      }
    return pixels;
  },
  () => {
    const pixels = new Map();
    for (let y = 1; y < 13; y++)
      for (let x = 0; x < size; x++) {
        const half = ((y - 0.5) / 11.5) * 5.6 + 0.3, dx = x - cx;
        if (Math.abs(dx) <= half) pixels.set(at(x, y), dx < -half * 0.35 ? "light" : dx > half * 0.35 ? "dark" : "mid");
      }
    return pixels;
  },
  () => ball(ball(new Map(), 9, 3.7), 2.9, 2.6),
];

const growing = 16, full = 3, standing = 20, dropping = 8;

function run(shape, seed) {
  const leaves = bush(seed);
  const frames = [];
  const draw = (...layers) => {
    const frame = withTrunk();
    for (const layer of layers) for (const [key, tone] of layer) frame.set(key, tone);
    frames.push(frame);
  };
  const reach = (key) => Math.hypot((key % size) - cx, Math.floor(key / size) - 12) + noise(key, 1, seed) * 2;
  const far = Math.max(...[...leaves.keys()].map(reach));
  let shown = new Map();
  for (let frame = 0; frame < growing; frame++) {
    const next = new Map();
    for (const [key, tone] of leaves)
      if (reach(key) <= far * ((frame + 1) / growing) ** 0.8) next.set(key, shown.has(key) ? tone : "light");
    shown = next;
    draw(shown);
  }
  for (let frame = 0; frame < full; frame++) draw(leaves);

  const rows = [...leaves.keys(), ...shape.keys()].map((key) => Math.floor(key / size));
  const top = Math.min(...rows), bottom = Math.max(...rows);
  const falling = [];
  const clippings = (frame) => {
    const layer = new Map();
    for (const leaf of falling) {
      const fell = frame - leaf.from, y = leaf.y + fell;
      const x = leaf.x + (fell > 1 ? Math.sign(leaf.x - cx) : 0);
      if (fell >= 0 && y < size && fell < 6) layer.set(at(x, y), "mid");
    }
    return layer;
  };
  const start = frames.length;
  for (let row = top; row <= bottom + 1; row++) {
    const frame = frames.length - start;
    const cut = new Map();
    for (const [key, tone] of shape) if (Math.floor(key / size) < row) cut.set(key, tone);
    for (const [key, tone] of leaves) {
      const y = Math.floor(key / size);
      if (y > row) cut.set(key, tone);
      else if (y === row) cut.set(key, shape.has(key) ? shape.get(key) : "light");
      else if (y === row - 1 && !shape.has(key) && noise(key, 2, seed) < 0.4) falling.push({ x: key % size, y, from: frame });
    }
    draw(cut, clippings(frame));
  }
  for (let frame = 0; frame < standing; frame++) draw(shape, clippings(frames.length - start));

  const order = [...shape.keys()].sort((a, b) => noise(a, 3, seed) - noise(b, 3, seed));
  for (let frame = 1; frame <= dropping; frame++) {
    const kept = new Map(shape);
    for (const key of order.slice(0, Math.ceil((order.length * frame) / dropping))) kept.delete(key);
    draw(kept);
  }
  return frames;
}

const frames = shapes.flatMap((shape, index) => run(shape(), index + 1));

const palettes = {
  light: { dark: "#2C5139", mid: "#3F7350", light: "#568C66", trunk: "#869084" },
  dark: { dark: "#5A7148", mid: "#7F9B62", light: "#A7C080", trunk: "#859289" },
};

// Every frame in a grid, drawn 2x with nearest neighbour so the pixels stay square at 16 px on a 2x screen.
// A transparent gutter around each cell keeps a neighbouring frame from bleeding in at fractional zoom.
// The mod steps through the grid itself: Herdr shows only the first frame of a GIF.
if (frames.length !== GROW.frames) throw new Error(`grow.js says ${GROW.frames} frames, the port drew ${frames.length}`);
const { columns, cell, gutter, scale } = GROW;
const side = columns * cell;
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "mods", "topiary");
for (const [name, palette] of Object.entries(palettes)) {
  const rgba = Buffer.alloc(side * side * 4);
  frames.forEach((pixels, frame) => {
    const left = (frame % columns) * cell + gutter, top = Math.floor(frame / columns) * cell + gutter;
    for (const [key, tone] of pixels) {
      const hex = palette[tone];
      const rgb = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
      for (let dy = 0; dy < scale; dy++)
        for (let dx = 0; dx < scale; dx++) {
          const i = ((top + Math.floor(key / size) * scale + dy) * side + left + (key % size) * scale + dx) * 4;
          rgba.set([...rgb, 255], i);
        }
    }
  });
  execFileSync("magick", ["-size", `${side}x${side}`, "-depth", "8", "rgba:-", join(out, `grow-${name}.png`)], { input: rgba });
  console.log(`wrote grow-${name}.png: ${frames.length} frames`);
}
