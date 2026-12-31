import assert from "node:assert/strict";
import { test } from "node:test";
import { deskRows, findDesks, listPath } from "./desk.js";

const now = Date.parse("2026-12-02T21:00:00Z");
const desk = { machine: "attic", terminal: "t9" };
const list = (more) => ({ terminal: "t9", written: "2026-12-02T20:50:00Z", items: [
  { id: "1a", kind: "decision", title: "Keep both export formats?" },
  { id: "4", kind: "do", title: "Try the kiosk build" },
], ...more });
const read = (value, at = now) => ({ at, text: typeof value === "string" ? value : JSON.stringify(value) });

test("a live Desk is found by its session name, on any machine", () => {
  const terminals = [
    { address: "attic/t9", state: "live", title: "π - Desk - shop" }, { address: "t2", state: "live", title: "π - desk - shop" },
    { address: "t3", state: "live", title: "π - Desk lamp - shop" }, { address: "t4", state: "live", title: "π - desk" }, { address: "t7", state: "live", title: "π - Desk - move - shop" },
    { address: "t5", state: "finished", title: "π - Desk - shop" }, { address: "t6", state: "live", title: null },
  ];
  assert.deepEqual(findDesks(terminals), [desk, { machine: null, terminal: "t2" }]);
});

test("the list is read from the home folder, here and on another machine", () => {
  assert.equal(listPath(null, "C:\\Users\\sam"), "C:\\Users\\sam/.local/state/desk/items.json");
  assert.equal(listPath("attic", "C:\\Users\\sam"), ".local/state/desk/items.json");
});

test("each open item shows its number, its title and an icon for what it asks, named in the tooltip", () => {
  const { rows, note } = deskRows(desk, read(list()), now);
  assert.equal(note, null);
  assert.deepEqual(rows.map((r) => [r.id, r.title, r.icon, r.tip.split("\n")[1].split(" · ")[0]]), [
    ["1a", "Keep both export formats?", "mods/topiary/circle-question-mark.svg", "Decision"],
    ["4", "Try the kiosk build", "mods/workspace-chrome/square.svg", "To do"],
  ]);
});

test("items sort by number, then letter, whatever order Desk wrote them in", () => {
  const items = ["28", "2b", "13", "2a", "9", "25b", "2c", "7"].map((id) => ({ id, kind: "do", title: "x" }));
  assert.deepEqual(deskRows(desk, read(list({ items })), now).rows.map((r) => r.id), ["2a", "2b", "2c", "7", "9", "13", "25b", "28"]);
});

test("priority groups come in order, each sorted by number, and an item with no priority comes first", () => {
  const items = [["9", "whenever"], ["13", "now"], ["2b", "next"], ["2a", "whenever"], ["7", "now"], ["1"]]
    .map(([id, priority]) => ({ id, priority, kind: "do", title: "x" }));
  assert.deepEqual(deskRows(desk, read(list({ items })), now).rows.map((r) => [r.group, r.id]),
    [[undefined, "1"], ["Now", "7"], ["Now", "13"], ["Next", "2b"], ["Whenever", "2a"], ["Whenever", "9"]]);
});

test("an empty list says so", () => {
  assert.deepEqual(deskRows(desk, read(list({ items: [] })), now), { rows: [], note: "Nothing waits for you" });
});

test("a list that isn't current shows why and no rows", () => {
  for (const [value, note] of [
    [read(list({ terminal: "t1" })), /hasn't written its list yet/],
    [read(list({ written: "2026-12-01T20:00:00Z" })), /old, from 1d ago/],
    [read(list({ written: "soon" })), /Can't tell how old/],
    [read(list({ written: "2099-01-01T00:00:00Z" })), /Can't tell how old/],
    [read(list({ written: { toString: null } })), /right form/],
    [read(list({ items: [{ id: { toString: 0 }, kind: "do", title: "x" }] })), /right form/],
    [read(list({ items: [{ id: "one", kind: "do", title: "x" }] })), /right form/],
    [read(list({ items: [{ id: "1", kind: "do", title: "x" }, { id: "1", kind: "do", title: "y" }] })), /right form/],
    [read(list({ items: [{ id: "1", kind: "do", title: "x", priority: "soon" }] })), /right form/],
    [read(list({ items: [{ id: "1", kind: "constructor", title: "x" }] })), /right form/],
    [read(list({ items: [{ id: "1", kind: { toString: 0 }, title: "x" }] })), /right form/],
    [read(list(), now - 5 * 60000), /Checking/],
    [null, /Checking/],
    [{ at: now, error: "attic is unreachable" }, /Can't read Desk's list: attic is unreachable/],
    [{ at: now, text: null }, /hasn't written its list yet/],
    [read("{"), /right form/],
    [read({ terminal: "t9" }), /right form/],
    [read(list({ items: [null] })), /right form/],
    [read(list({ items: [{ id: "1", kind: "maybe", title: "x" }] })), /right form/],
  ]) {
    const out = deskRows(desk, value, now);
    assert.deepEqual(out.rows, []);
    assert.match(out.note, note);
  }
});
