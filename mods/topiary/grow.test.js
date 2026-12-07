import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GROW } from "./grow.js";

test("each sprite sheet is a square grid that holds every frame", () => {
  const side = GROW.columns * GROW.cell;
  assert.ok(GROW.columns * GROW.columns >= GROW.frames);
  assert.equal(GROW.cell, GROW.size * GROW.scale + 2 * GROW.gutter);
  for (const name of ["light", "dark"]) {
    const png = readFileSync(new URL(`./grow-${name}.png`, import.meta.url));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [side, side], name);
  }
});
