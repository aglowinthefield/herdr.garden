import test from "node:test";
import assert from "node:assert/strict";
import { agentTab, boardFor, cardArgs, isEmpty, later } from "./thought.js";

const AWKWARD = "it's \"$HOME\" `id` $(id) \\n\n  second line; é 🐈";

test("a thought reaches pi as one argument, unchanged, in a tab that doesn't take focus", () => {
  const [verb, command, json] = agentTab(AWKWARD);
  assert.deepEqual([verb, command], ["do", "tab.new"]);
  assert.deepEqual(JSON.parse(json), { argv: ["pi", ` ${AWKWARD}`], focus: false });
});

test("a thought that looks like a pi flag, file or command stays text", () => {
  for (const text of ["--help", "@notes.md", "update"]) assert.equal(JSON.parse(agentTab(text)[2]).argv[1], ` ${text}`);
});

test("later: makes a card, titled by its first line, with every word in the body", () => {
  assert.deepEqual(later(` Later: ${AWKWARD}`), { title: AWKWARD.split("\n")[0], body: AWKWARD });
  const long = "word ".repeat(60).trim();
  assert.ok(later(`later: ${long}`).title.length <= 100);
  assert.equal(later(`later: ${long}`).body, long);
  assert.equal(later("do this later: maybe"), null);
});

test("nothing typed is empty, with or without later:", () => {
  for (const text of ["", " \n ", "later:", "later: \n"]) assert.equal(isEmpty(text), true, JSON.stringify(text));
  assert.equal(isEmpty("later: x"), false);
  assert.equal(isEmpty("x"), false);
});

test("a card always waits in Triage", () => {
  assert.deepEqual(cardArgs({ id: "b1" }, { title: "--t", body: "--b" }),
    ["create", "--triage", "--source", "herdr", "--board", "b1", "--title", " --t", "--body", " --b"]);
});

test("a board is found by remote over ssh or https, and never guessed", () => {
  const board = { id: "b1", remoteUrl: "https://github.com/silkcx/silk-remix" };
  for (const url of ["git@github.com:silkcx/silk-remix.git\n", "ssh://git@github.com/silkcx/silk-remix", "https://github.com/Silkcx/silk-remix.git"]) {
    assert.equal(boardFor([board, { id: "b2", remoteUrl: null }], url), board, url);
  }
  assert.equal(boardFor([board], "git@github.com:other/silk-remix.git"), null);
  assert.equal(boardFor([board], "git@gitlab.com:silkcx/silk-remix.git"), null);
  assert.equal(boardFor([{ id: "b2", remoteUrl: null }], ""), null);
  assert.equal(boardFor([board, { ...board, id: "b3" }], board.remoteUrl), null);
});
