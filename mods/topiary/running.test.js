process.env.TZ = "UTC";
import test from "node:test";
import assert from "node:assert/strict";
import { age, arrivals, displayTitle, elapsed, loopRows, rows, spaceRepos, step, when } from "./running.js";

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
  const out = rows(view, now);
  assert.deepEqual(out.running, [
    { id: "c1", board: "b1", title: "Publish Alice", repo: "topiary", here: false, tip: "Publish Alice\nAgent review · topiary · card c1\nStarted 20:38, 22m ago · bash" },
    { id: "c2", board: "b2", title: "Fix login", repo: "silk", here: false, tip: "Fix login\nOpening PR · silk · card c2\nStarting" },
  ]);
  // The failed run comes before the PR that's only waiting on a click.
  assert.deepEqual(out.waiting.map((r) => [r.id, r.repo, r.label, r.tone]), [["c4", "silk", "Failed", "wrong"], ["c3", "silk", "PR ready", "ready"]]);
  assert.equal(out.waiting[0].tip, "Flaky test\nFailed · silk · card c4\nTests failed\nWaiting since 16:30, 4h");
  assert.equal(out.queued, 3);
});

test("card rows leave issue references out of the visible title", () => {
  for (const [title, visible] of [
    ["gh-7702/t1: Add stale-row sweeps", "Add stale-row sweeps"],
    ["gh-7702: Improve import retries", "Improve import retries"],
    ["SIL-981 Render rich text", "Render rich text"],
    ["SIL-825: Console product analytics", "Console product analytics"],
    ["Lifecycle m3: Move comments", "Lifecycle m3: Move comments"],
    ["SIL-981", "SIL-981"],
    ["SIL-981:  ", "SIL-981:  "],
    ["Fix SIL-981 in the editor", "Fix SIL-981 in the editor"],
  ]) assert.equal(displayTitle(title), visible);
});

test("Ready separates dependency-blocked cards and keeps the current repository first in each group", () => {
  const card = (id, repo, blocked = false) => ({ id, title: id, repo: `/srv/code/${repo}`, blocked });
  const view = {
    ready: [card("Add filter", "silk"), card("Backfill tags", "silk", true), card("Write docs", "api", true), card("Add test", "api")],
    triage: [card("Investigate spike", "silk", true)],
  };
  const out = rows(view, now, new Set(["api"]));
  assert.deepEqual(out.ready.available.map(r => r.title), ["Add test", "Add filter"]);
  assert.deepEqual(out.ready.blocked.map(r => r.title), ["Write docs", "Backfill tags"]);
  assert.deepEqual(out.triage.map(r => r.title), ["Investigate spike"]);
  assert.equal(out.ready.blocked[0].board, "/srv/code/api");
  assert.match(out.ready.blocked[0].tip, /Waiting on dependencies/);
  assert.doesNotMatch(out.ready.available[0].tip, /Waiting on dependencies/);
  assert.deepEqual(arrivals([], out.waiting), []);
  assert.equal(rows({ active: [], waiting: [] }, now).ready, null, "an older server does not report an empty lane");
});

test("waiting cards run most urgent step first, then by repository, then longest waiting", () => {
  const card = (id, fields) => ({ id, repo: "/srv/code/silk", title: id, status: "review", reviewSince: "2026-12-02T12:00:00Z", ...fields });
  const view = { waiting: [
    card("agent-approved", { reviewAction: "agent_approved" }),
    card("ci-silk-new", { prChecks: "failing", reviewSince: "2026-12-02T20:00:00Z" }),
    card("failed", { status: "failed", reviewSince: null, updatedAt: "2026-12-02T20:30:00Z" }),
    card("ci-silk-old", { prChecks: "failing" }),
    card("ci-api", { prChecks: "failing", repo: "/srv/code/api", reviewSince: "2026-12-02T20:00:00Z" }),
    card("your-review", {}),
    card("changes", { reviewAction: "changes_requested" }),
  ] };
  assert.deepEqual(rows(view, now).waiting.map((r) => r.id),
    ["failed", "ci-api", "ci-silk-old", "ci-silk-new", "changes", "your-review", "agent-approved"]);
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

test("arrivals are the cards that weren't waiting last time, and none on the first poll", () => {
  const waiting = [{ id: "a" }, { id: "b" }];
  assert.deepEqual(arrivals(null, waiting), []);
  assert.deepEqual(arrivals(["a"], waiting), [{ id: "b" }]);
  assert.deepEqual(arrivals(["a", "b", "gone"], waiting), []);
});

test("loops come as Topiary judged them, and none without its list", () => {
  assert.equal(loopRows(null), null);
  assert.equal(loopRows({ active: [] }), null);
  const loops = { note: "", rows: [{ name: "tidy", kind: "running", tone: "quiet", state: "Mail: running for 4m", also: "2 waiting for you", detail: ["Finished 8h ago", "Mail: running for 4m", "2 waiting for you"] }] };
  assert.deepEqual(loopRows({ loops }), { badge: 0, note: "", rows: [
    { id: "tidy", title: "tidy", repo: "Mail: running for 4m · 2 waiting for you", kind: "running", tone: "quiet", running: true, tip: "tidy\nFinished 8h ago\nMail: running for 4m\n2 waiting for you" },
  ] });
});

test("a tab counts the loops that broke or wait for answers, and marks only a failed read", () => {
  const badge = (note, ...tones) => loopRows({ loops: { note, rows: tones.map((tone, i) => ({ name: `l${i}`, kind: "ok", tone, state: "", also: "", detail: [] })) } }).badge;
  assert.equal(badge("", "wrong", "you", "quiet"), 2);
  for (const note of ["", "Checking…", "No loops."]) assert.equal(badge(note), 0);
  assert.equal(badge("The loops command timed out"), "!");
});
