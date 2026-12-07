process.env.TZ = "UTC";
import test from "node:test";
import assert from "node:assert/strict";
import { age, arrivals, elapsed, groups, rows, spaceRepos, step, when } from "./running.js";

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
      { id: "c3", repo: "/home/me/code/silk", title: "Leave real words alone", status: "review", reviewAction: "pr_ready", reviewSince: "2026-11-29T20:00:00Z", updatedAt: "2026-12-02T20:00:00Z" },
      { id: "c4", repo: "/home/me/code/silk", title: "Flaky test", status: "failed", failureSummary: "Tests failed", reviewSince: null, updatedAt: "2026-12-02T16:30:00Z" },
    ],
    queued: { total: 3, runs: 3, reviews: 0, drafts: 0, prs: 0 },
  };
  assert.deepEqual(rows(view, now), {
    running: [
      { id: "c1", board: "b1", title: "Publish Alice", here: false, detail: "Agent review · topiary · 22m · bash", tip: "Publish Alice\nAgent review · topiary · card c1\nStarted 20:38, 22m ago · bash" },
      { id: "c2", board: "b2", title: "Fix login", here: false, detail: "Opening PR · silk · starting", tip: "Fix login\nOpening PR · silk · card c2\nStarting" },
    ],
    waiting: [
      { id: "c3", board: "/home/me/code/silk", title: "Leave real words alone", repo: "silk", here: false, tone: "ready", waited: "3d", detail: "PR ready", tip: "Leave real words alone\nPR ready · silk · card c3\nWaiting since Nov 29, 3d" },
      { id: "c4", board: "/home/me/code/silk", title: "Flaky test", repo: "silk", here: false, tone: "wrong", waited: "4h", detail: "Failed · Tests failed", tip: "Flaky test\nFailed · silk · card c4\nTests failed\nWaiting since 16:30, 4h" },
    ],
    queued: 3,
  });
});

test("each waiting card names its step: broken, only your click left, or your judgement", () => {
  const review = (fields) => step({ status: "review", reviewAction: null, prState: null, prChecks: null, ...fields });
  assert.deepEqual(review({ reviewAction: "changes_requested" }), ["Changes requested", "wrong"]);
  assert.deepEqual(review({ reviewAction: "review_stopped" }), ["Review stopped", "wrong"]);
  assert.deepEqual(review({ reviewAction: "accept_findings" }), ["Accept findings", "ready"]);
  assert.deepEqual(review({ reviewAction: "agent_approved" }), ["Agent approved", "ready"]);
  assert.deepEqual(review({ reviewAction: "needs_you" }), ["Needs you", "you"]);
  assert.deepEqual(review({ prState: "OPEN", prChecks: "failing" }), ["CI failing", "wrong"]);
  assert.deepEqual(review({ prState: "CLOSED", prChecks: "failing" }), ["PR closed", "wrong"]);
  // A server older than the PR fields leaves them out, and the card is still yours.
  assert.deepEqual(step({ status: "review", reviewAction: null }), ["Your review", "you"]);
  assert.deepEqual(step({ status: "interrupted" }), ["Interrupted", "wrong"]);
});

test("ages read minutes, hours, then days", () => {
  assert.equal(age("2026-12-02T20:59:30Z", now), "<1m");
  assert.equal(age("2026-12-02T20:20:00Z", now), "40m");
  assert.equal(age("2026-12-02T15:00:00Z", now), "6h");
  assert.equal(age("2026-11-25T21:00:00Z", now), "7d");
  assert.equal(age(undefined, now), "");
});

test("waiting cards group by repository, the shown space's first, then the one whose card comes first", () => {
  const card = (id, repo) => ({ id, repo, title: id, status: "review" });
  const view = { waiting: [card("a", "/srv/code/topiary"), card("b", "/srv/code/silk"), card("c", "/srv/code/topiary"), card("d", "/srv/code/silk")] };
  const order = (space, cwds) => groups(rows(view, now, spaceRepos(space, cwds)).waiting).map((g) => `${g.repo}:${g.rows.map((r) => r.id).join("")}`);
  assert.deepEqual(order({ name: "api" }, ["/Users/me/code/silk/.worktrees/fix", null]), ["silk:bd", "topiary:ac"]);
  assert.deepEqual(order({ name: "notes" }, ["/Users/me/notes"]), ["topiary:ac", "silk:bd"]);
  assert.deepEqual(order(undefined), ["topiary:ac", "silk:bd"]);
});

test("arrivals are the cards that weren't waiting last time, and none on the first poll", () => {
  const waiting = [{ id: "a" }, { id: "b" }];
  assert.deepEqual(arrivals(null, waiting), []);
  assert.deepEqual(arrivals(["a"], waiting), [{ id: "b" }]);
  assert.deepEqual(arrivals(["a", "b", "gone"], waiting), []);
});
