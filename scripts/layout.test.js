import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildLayout } from "./build-layout.mjs";

const script = fileURLToPath(new URL("../install.sh", import.meta.url));
// Through bash, since Windows can't start a shell script by itself.
const install = (home, ...args) => spawnSync("bash", [script, ...args], { env: { ...process.env, HERDR_APP_HOME: home }, encoding: "utf8" });
const main = () => ({
  id: "root", type: "row", background: "chrome",
  children: [
    { id: "sidebar", type: "column", children: [{ id: "sidebar-lists", type: "column", children: [] }, { id: "sidebar-footer", type: "block" }] },
    { id: "work", type: "column", children: [{ id: "tabs", type: "block" }, { id: "work-body", type: "row", resizable: false, children: [] }, { id: "work-bottom", type: "row", size: { px: 8 }, children: [] }] },
  ],
});

test("adds the garden's blocks to Herdr's main layout and follows its next version", (t) => {
  const home = mkdtempSync(join(tmpdir(), "layout-test-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  mkdirSync(join(home, "layouts"));
  const build = (layout) => {
    writeFileSync(join(home, "layouts/main.json"), JSON.stringify(layout));
    return install(home, "layout", "mine");
  };
  const ids = (node) => [node.id, ...(node.children ?? []).flatMap(ids)];

  const first = build(main());
  assert.equal(first.status, 0, first.stderr);
  const out = JSON.parse(readFileSync(join(home, "layouts/mine.json"), "utf8"));
  assert.deepEqual(ids(out).filter((id) => id !== "work-row").sort(), [
    "root", "sidebar", "sidebar-lists", "petdex-pet", "sidebar-footer",
    "work", "tabs", "work-body", "work-bottom", "tab-names", "blocked-badge", "right-sidebar",
  ].sort());
  const find = (node, id) => ids(node).includes(id) && (node.id === id ? node : node.children.map((c) => find(c, id)).find(Boolean));
  assert.equal(find(out, "right-sidebar").content.mod, "topiary");
  assert.equal(out.title, "Garden");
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

  assert.equal(install(home, "layout", "main").status, 1);
});

test("the right sidebar is a full column on macOS and leaves the tab bar the top right corner elsewhere", () => {
  const ids = (node) => node.children.map((c) => c.id);
  const mac = buildLayout(main(), undefined, { platform: "darwin" });
  assert.deepEqual(ids(mac), ["sidebar", "work", "right-sidebar"]);
  assert.deepEqual(ids(mac.children[1]), ["tabs", "work-body", "work-bottom"]);
  for (const platform of ["win32", "linux"]) {
    const out = buildLayout(main(), undefined, { platform });
    assert.deepEqual(ids(out), ["sidebar", "work"]);
    assert.deepEqual(ids(out.children[1]), ["tabs", "work-row", "work-bottom"]);
    assert.deepEqual(ids(out.children[1].children[1]), ["work-body", "right-sidebar"]);
  }
});

test("with space-tree installed, the spaces block shows the tree, the agents block goes, and a Needs you option joins Herdr's", (t) => {
  const home = mkdtempSync(join(tmpdir(), "layout-test-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  mkdirSync(join(home, "layouts"));
  mkdirSync(join(home, "mods/space-tree"), { recursive: true });
  writeFileSync(join(home, "mods/space-tree/mod.json"), "{}");
  const layout = main();
  layout.children[0].children.unshift({ id: "sidebar-top", type: "block", content: { mod: "sheet-side", props: { part: "top" } } });
  layout.children[0].children[1].children = [
    { id: "spaces", type: "block", content: { mod: "sheet-side", props: { part: "spaces" } } },
    { id: "agents", type: "block", content: { mod: "sheet-side", props: { part: "agents" } } },
  ];
  layout.options = { helpers: { kind: "choice", default: "show" } };
  writeFileSync(join(home, "layouts/main.json"), JSON.stringify(layout));
  const built = install(home, "layout", "mine");
  assert.equal(built.status, 0, built.stderr);
  const out = JSON.parse(readFileSync(join(home, "layouts/mine.json"), "utf8"));
  assert.deepEqual(Object.keys(out.options), ["helpers", "needs_you"]);
  assert.deepEqual(out.options.needs_you.choices.map((c) => c.label), ["Needs you", "!"]);
  assert.deepEqual(out.children[0].children[0].content, { mod: "space-tree", props: { part: "top" } });
  const lists = out.children[0].children[1];
  assert.deepEqual(lists.children, [{ id: "spaces", type: "block", content: { mod: "space-tree", props: { part: "tree" } } }]);
});

test("sync rebuilds the layout and leaves an unchanged one untouched", (t) => {
  const home = mkdtempSync(join(tmpdir(), "layout-test-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  mkdirSync(join(home, "layouts"));
  writeFileSync(join(home, "layouts/main.json"), JSON.stringify(main()));
  const sync = () => install(home, "sync", "mine");
  const file = join(home, "layouts/mine.json");

  assert.equal(sync().status, 0);
  const built = statSync(file).mtimeMs;
  utimesSync(file, new Date(built - 60000), new Date(built - 60000));
  const before = statSync(file).mtimeMs;
  assert.equal(sync().status, 0);
  assert.equal(statSync(file).mtimeMs, before);

  const upstream = main();
  upstream.background = "canvas";
  writeFileSync(join(home, "layouts/main.json"), JSON.stringify(upstream));
  assert.equal(sync().status, 0);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).background, "canvas");
});
