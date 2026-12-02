import test from "node:test";
import assert from "node:assert/strict";
import { elapsed, rows } from "./running.js";

const now = Date.parse("2026-12-02T21:00:00Z");

test("elapsed reads seconds, minutes, then hours and minutes", () => {
  assert.equal(elapsed("2026-12-02T20:59:15Z", now), "45s");
  assert.equal(elapsed("2026-12-02T20:48:00Z", now), "12m");
  assert.equal(elapsed("2026-12-02T18:55:00Z", now), "2h 5m");
  assert.equal(elapsed("not a date", now), "");
});

test("rows lay out running work and cards waiting for you", () => {
  const view = {
    active: [
      { kind: "review", cardId: "c1", boardId: "b1", repo: "/home/me/code/topiary", title: "Publish Alice", startedAt: "2026-12-02T20:38:00Z", tool: "bash", queued: false, continues: true },
      { kind: "pr", cardId: "c2", boardId: "b2", repo: "/home/me/code/silk", title: "Fix login", startedAt: null, tool: "", queued: false, continues: true },
    ],
    waiting: [
      { id: "c3", repo: "/home/me/code/silk", title: "Leave real words alone", status: "review" },
      { id: "c4", repo: "/home/me/code/silk", title: "Flaky test", status: "failed", failureSummary: "Tests failed" },
    ],
    queued: { total: 3, runs: 3, reviews: 0, drafts: 0, prs: 0 },
  };
  assert.deepEqual(rows(view, now), {
    running: [
      { id: "c1", board: "b1", title: "Publish Alice", detail: "Agent review · topiary · 22m · bash" },
      { id: "c2", board: "b2", title: "Fix login", detail: "Opening PR · silk · starting" },
    ],
    waiting: [
      { id: "c3", board: "/home/me/code/silk", title: "Leave real words alone", failed: false, detail: "Your turn · silk" },
      { id: "c4", board: "/home/me/code/silk", title: "Flaky test", failed: true, detail: "Failed · silk · Tests failed" },
    ],
    queued: 3,
  });
});
