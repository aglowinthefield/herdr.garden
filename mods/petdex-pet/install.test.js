import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const installer = fileURLToPath(new URL("../../install.sh", import.meta.url));

test("imports both sprite layouts and retains the last pet if the next sheet is invalid", (t) => {
  const home = mkdtempSync(join(tmpdir(), "petdex-pet-test-"));
  t.after(() => rmSync(home, { force: true, recursive: true }));
  const folder = join(home, "local pet");
  const sheet = join(folder, "atlas.png");
  const dest = join(home, "mods", "petdex-pet");
  mkdirSync(folder);
  writeFileSync(join(folder, "pet.json"), JSON.stringify({ spritesheetPath: "atlas.png" }));
  const install = () => spawnSync(installer, ["petdex-pet", folder], {
    env: { ...process.env, HERDR_APP_HOME: home }, encoding: "utf8",
  });

  for (const height of [1872, 2288]) {
    execFileSync("magick", ["-size", `1536x${height}`, "xc:red",
      "-fill", "yellow", "-draw", "rectangle 0,832 1535,1039",
      "-fill", "lime", "-draw", "rectangle 0,1248 1535,1455",
      "-fill", "blue", "-draw", "rectangle 0,1456 1535,1663", sheet]);
    const result = install();
    assert.equal(result.status, 0, result.stderr);
    for (const [state, color, frames] of [
      ["idle", "FF0000", 6], ["working", "0000FF", 6],
      ["blocked", "00FF00", 6], ["done", "FFFF00", 5],
    ]) {
      const files = readdirSync(dest).filter((name) => name.startsWith(`${state}-`));
      assert.equal(files.length, frames);
      const frame = join(dest, `${state}-0.png`);
      const sample = execFileSync("magick", [frame, "-format", "%wx%h:%[hex:p{0,0}]", "info:"], { encoding: "utf8" });
      assert.equal(sample.slice(0, 13), `96x104:${color}`);
    }
  }

  const prior = readFileSync(join(dest, "idle-0.png"));
  execFileSync("magick", ["-size", "16x16", "xc:red", sheet]);
  const bad = install();
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Petdex spritesheet/);
  assert.deepEqual(readFileSync(join(dest, "idle-0.png")), prior);
});
