import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const installer = fileURLToPath(new URL("../install.sh", import.meta.url));
const main = () => ({
  id: "root", type: "row", background: "chrome",
  children: [
    { id: "sidebar", type: "column", children: [{ id: "sidebar-lists", type: "column", children: [] }, { id: "sidebar-footer", type: "block" }] },
    { id: "work", type: "column", children: [{ id: "tabs", type: "block" }, { id: "work-bottom", type: "row", size: { px: 8 }, children: [] }] },
  ],
});

test("adds the garden's blocks to Herdr's main layout and follows its next version", (t) => {
  const home = mkdtempSync(join(tmpdir(), "layout-test-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  mkdirSync(join(home, "layouts"));
  const build = (layout) => {
    writeFileSync(join(home, "layouts/main.json"), JSON.stringify(layout));
    return spawnSync(installer, ["layout", "mine"], { env: { ...process.env, HERDR_APP_HOME: home }, encoding: "utf8" });
  };
  const ids = (node) => [node.id, ...(node.children ?? []).flatMap(ids)];

  const first = build(main());
  assert.equal(first.status, 0, first.stderr);
  const out = JSON.parse(readFileSync(join(home, "layouts/mine.json"), "utf8"));
  assert.deepEqual(ids(out), [
    "root", "sidebar", "sidebar-lists", "petdex-pet", "sidebar-footer",
    "work", "tabs", "work-bottom", "tab-names", "blocked-badge", "right-sidebar", "topiary",
  ]);
  assert.equal(out.cloned_from.name, "main");

  const upstream = main();
  upstream.background = "canvas";
  assert.equal(build(upstream).status, 0);
  assert.equal(JSON.parse(readFileSync(join(home, "layouts/mine.json"), "utf8")).background, "canvas");

  const restructured = main();
  restructured.children.pop();
  const broken = build(restructured);
  assert.notEqual(broken.status, 0);
  assert.match(broken.stderr, /structure changed/);

  assert.equal(spawnSync(installer, ["layout", "main"], { env: { ...process.env, HERDR_APP_HOME: home }, encoding: "utf8" }).status, 1);
});
