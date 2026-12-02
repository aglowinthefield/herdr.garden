import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const installer = fileURLToPath(new URL("../../install.sh", import.meta.url));

test("lists installed pets, switches sprite layouts, and keeps the last pet on a failed switch", (t) => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "petdex-pet-test-")));
  t.after(() => rmSync(home, { force: true, recursive: true }));
  const folder = join(home, "local pet");
  const next = join(home, ".petdex", "pets", "second-pet");
  const dest = join(home, "mods", "petdex-pet");
  const env = { ...process.env, HOME: home, CODEX_HOME: join(home, "codex"), HERDR_APP_HOME: home };
  const command = (arg) => spawnSync("python3", [join(dest, "import.py"), arg, dest], { env, encoding: "utf8" });
  const selection = () => JSON.parse(readFileSync(join(dest, "selected.json"), "utf8"));
  const library = () => JSON.parse(command("--list").stdout);

  let previous;
  for (const [height, pet] of [[1872, folder], [2288, next]]) {
    mkdirSync(pet, { recursive: true });
    const name = pet === folder ? "Sample pet" : "Second pet";
    writeFileSync(join(pet, "pet.json"), JSON.stringify({ displayName: name, spritesheetPath: "atlas.png" }));
    const sheet = join(pet, "atlas.png");
    execFileSync("magick", ["-size", `1536x${height}`, "xc:red",
      "-fill", "yellow", "-draw", "rectangle 0,832 1535,1039",
      "-fill", "lime", "-draw", "rectangle 0,1248 1535,1455",
      "-fill", "blue", "-draw", "rectangle 0,1456 1535,1663", sheet]);

    if (pet === next) {
      const codex = join(env.CODEX_HOME, "pets", "codex-pet");
      mkdirSync(codex, { recursive: true });
      writeFileSync(join(codex, "pet.json"), "{}");
      writeFileSync(join(codex, "spritesheet.webp"), "");
      mkdirSync(join(env.CODEX_HOME, "pets", "broken-pet"));
      writeFileSync(join(env.CODEX_HOME, "pets", "broken-pet", "pet.json"), "{");
      assert.deepEqual(library(), { selected: folder, pets: [
        { name: "codex-pet", folder: codex, slug: "codex-pet" },
        { name: "Sample pet", folder, slug: "local pet" },
        { name: "Second pet", folder: next, slug: "second-pet" },
      ] });
    }

    const result = pet === folder
      ? spawnSync(installer, ["petdex-pet", folder], { env, encoding: "utf8" })
      : command(next);
    assert.equal(result.status, 0, result.stderr);
    const chosen = selection();
    assert.equal(chosen.folder, pet);
    assert.equal(library().selected, pet);
    const assets = join(dest, chosen.version);
    if (previous) assert.equal(existsSync(previous), false);
    previous = assets;
    const samples = [];
    for (const [state, color, frames] of [
      ["idle", "FF0000", 6], ["working", "0000FF", 6],
      ["blocked", "00FF00", 6], ["done", "FFFF00", 5],
    ]) {
      const [row, count] = chosen.clips[state];
      assert.equal(count, frames);
      const g = chosen.gutter;
      // Both ends of the clip must be present, with an empty border around each frame.
      for (const frame of [0, count - 1]) {
        const x = frame * (192 + 2 * g);
        const y = row * (208 + 2 * g);
        samples.push([x + g, y + g, color], [x + g + 191, y + g + 207, color]);
        for (const [dx, dy] of [[g - 1, 104], [g + 192, 104], [96, g - 1], [96, g + 208]]) {
          samples.push([x + dx, y + dy, "00000000"]);
        }
      }
    }
    const sprite = join(assets, "sprite.png");
    const sample = execFileSync("magick", [sprite, "-format",
      "%wx%h " + samples.map(([x, y]) => `%[hex:p{${x},${y}}]`).join(" "), "info:"], { encoding: "utf8" });
    assert.deepEqual(sample.split(" ").map((value, i) => i ? value.slice(0, value === "00000000" ? 8 : 6) : value),
      [`${6 * (192 + 2 * chosen.gutter)}x${4 * (208 + 2 * chosen.gutter)}`, ...samples.map(([, , color]) => color)]);
  }

  const before = selection();
  const prior = readFileSync(join(previous, "sprite.png"));
  execFileSync("magick", ["-size", "16x16", "xc:red", join(next, "atlas.png")]);
  const bad = command(next);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Petdex spritesheet/);
  assert.deepEqual(selection(), before);
  assert.deepEqual(readFileSync(join(previous, "sprite.png")), prior);
});
