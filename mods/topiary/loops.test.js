process.env.TZ = "UTC";
import test from "node:test";
import assert from "node:assert/strict";
import { loopRows } from "./loops.js";

const now = Date.parse("2026-12-02T12:00:00Z");
// A nightly loop that ran at 03:00 and finished at 03:10.
const nightly = (fields) => ({
  name: "tidy", half: "", enabled: true, off: false, running: null, queued: false, failed: null, down: null, started: "2026-11-01T00:00:00Z", open: 0, error: null,
  last: "2026-12-02T03:00:00Z", next: "2026-12-03T03:00:00Z", finished: "2026-12-02T03:10:00Z", written: "2026-11-01T00:00:00Z", ...fields,
});
const read = (...loops) => loopRows({ at: now, loops }, now);
const row = (...loops) => read(...loops).rows[0];
const shows = (r) => [r.kind, r.tone, r.repo];

test("a healthy loop is quiet and says when it finished and runs next", () => {
  const r = row(nightly());
  assert.deepEqual(shows(r), ["ok", "quiet", "Finished 8h ago · next in 15h"]);
  assert.equal(r.tip, "tidy\nFinished 8h ago · last finished 03:10 · next Dec 3");
});

test("a failed run stays failed until a later run finishes", () => {
  const failed = "2026-12-02T03:20:00Z";
  assert.deepEqual(shows(row(nightly({ failed, finished: "2026-12-01T03:10:00Z" }))), ["failed", "wrong", "Failed 8h ago · next in 15h"]);
  // It recorded its result, then the service failed anyway.
  assert.equal(row(nightly({ failed })).kind, "failed");
  assert.equal(row(nightly({ failed, finished: "2026-12-02T05:00:00Z" })).kind, "ok");
});

test("a due run with no finish is missed, once it has had time to start", () => {
  const finished = "2026-12-01T03:10:00Z";
  assert.deepEqual(shows(row(nightly({ finished }))), ["missed", "wrong", "Missed its run 9h ago · next in 15h"]);
  assert.equal(row(nightly({ finished, last: "2026-12-02T11:58:00Z" })).kind, "ok");
  assert.equal(row(nightly({ finished, running: "2026-12-02T11:50:00Z" })).kind, "running");
  assert.equal(row(nightly({ next: "2026-12-02T09:00:00Z" })).kind, "missed", "the timer is stuck in the past");
  assert.equal(row(nightly({ finished, started: "2026-12-02T08:00:00Z" })).kind, "ok", "it was off for that run and resumed since");
  // Enabling the timer stamped it as fired, a second after the link was made.
  assert.equal(row(nightly({ finished, started: "2026-12-02T02:59:59Z" })).kind, "ok");
});

test("a run in progress says how long it has been going, whoever started it", () => {
  const running = "2026-12-02T11:20:00Z";
  assert.deepEqual(shows(row(nightly({ running }))), ["running", "quiet", "Running for 40m · next in 15h"]);
  assert.equal(row(nightly({ running, enabled: false, next: null })).repo, "Running for 40m", "by hand, with its timer off");
  assert.equal(row(nightly({ running, open: 2 })).repo, "Running for 40m · 2 waiting for you");
  assert.equal(row(nightly({ running, failed: "2026-12-02T03:20:00Z" })).kind, "running", "a new run replaces the last failure");
});

test("a run names its half, and the half waiting its turn is neither missed nor finished", () => {
  const running = "2026-12-02T11:20:00Z", old = "2026-12-01T03:10:00Z";
  const web = (fields) => nightly({ half: "Web", ...fields }), mail = (fields) => nightly({ half: "Mail", ...fields });
  const first = row(web({ running }), mail({ queued: true, finished: old }));
  assert.equal(first.repo, "Web: running for 40m · next in 15h");
  assert.match(first.tip, /Mail: waiting its turn/);
  assert.deepEqual(shows(row(web(), mail({ queued: true, finished: old }))), ["queued", "quiet", "Mail: waiting its turn · next in 15h"]);
  assert.equal(row(web(), mail({ running, finished: old })).repo, "Mail: running for 40m · next in 15h");
  // A handover caught mid-read: both halves look as if they are running.
  assert.equal(row(web({ running }), mail({ running: "2026-12-02T11:59:00Z" })).repo, "Mail: running for 1m · next in 15h");
  assert.equal(row(web({ enabled: false, next: null }), mail({ enabled: false, next: null, queued: true })).repo, "Mail: waiting its turn");
  assert.equal(row(web({ running }), mail({ failed: "2026-12-02T03:20:00Z" })).repo, "Mail: failed 8h ago · Web running for 40m");
});

test("an outage is its own state, even when the run around it finished", () => {
  const down = "2026-12-01T03:05:00Z";
  assert.deepEqual(shows(row(nightly(), nightly({ half: "mail", down }))), ["down", "wrong", "Mail: can't run, down for 1d · next in 15h"]);
  assert.equal(row(nightly({ down, off: true })).kind, "off");
});

test("a loop that never ran is quiet until a run of its own is due", () => {
  const fresh = { finished: null, last: null };
  assert.deepEqual(shows(row(nightly(fresh))), ["never", "quiet", "Hasn't run yet · next in 15h"]);
  // Its timer fired for the other half, before this half existed.
  assert.equal(row(nightly({ finished: null, written: "2026-12-02T10:00:00Z" })).kind, "never");
  assert.equal(row(nightly({ finished: null })).kind, "missed");
  // The first run was started by hand, so the timer has never fired.
  assert.equal(row(nightly({ last: null })).kind, "ok");
});

test("a loop that is off is quiet, whatever its last run did", () => {
  const old = { finished: "2026-11-01T03:10:00Z", failed: "2026-11-02T03:10:00Z" };
  assert.deepEqual(shows(row(nightly({ ...old, enabled: false, next: null }))), ["off", "quiet", "Switched off"]);
  assert.deepEqual(shows(row(nightly({ ...old, off: true }))), ["off", "quiet", "Stopped by its off rule"]);
});

test("open answers wait for you, and don't hide a failure", () => {
  assert.deepEqual(shows(row(nightly({ open: 2 }))), ["ok", "you", "Finished 8h ago · 2 waiting for you"]);
  assert.deepEqual(shows(row(nightly({ open: 2, failed: "2026-12-02T03:20:00Z" }))), ["failed", "wrong", "Failed 8h ago · 2 waiting for you"]);
  assert.equal(row(nightly({ open: 1, off: true })).tone, "you");
});

test("two halves share a row that speaks for the worst one", () => {
  const half = (fields) => nightly({ half: "mail", ...fields });
  assert.equal(read(nightly(), half()).rows.length, 1);
  const failed = row(nightly(), half({ failed: "2026-12-02T03:20:00Z" }));
  assert.deepEqual(shows(failed), ["failed", "wrong", "Mail: failed 8h ago · next in 15h"]);
  assert.match(failed.tip, /\nFinished 8h ago.*\nMail: failed 8h ago/);
  const fresh = row(nightly(), half({ finished: null, last: null }));
  assert.equal(fresh.repo, "Finished 8h ago · next in 15h");
  assert.match(fresh.tip, /Mail: hasn't run yet/);
  assert.equal(row(nightly(), half({ finished: "2026-12-02T04:30:00Z" })).repo, "Finished 7h ago · next in 15h");
  assert.equal(row(nightly({ off: true }), half()).repo, "Mail: finished 8h ago · next in 15h");
});

test("a loop whose gate or ledger can't be read is never healthy", () => {
  assert.deepEqual(shows(row(nightly({ error: "gate: exit 255" }))), ["unknown", "wrong", "Can't check, gate: exit 255 · next in 15h"]);
});

test("an unreachable machine or an old reading shows a note and no rows", () => {
  assert.deepEqual(loopRows({ at: now, error: "Can't reach box: timed out" }, now), { rows: [], note: "Can't reach box: timed out" });
  assert.deepEqual(loopRows({ at: now - 4 * 60000, loops: [nightly()] }, now), { rows: [], note: "Checking…" });
  for (const loops of [undefined, null, [null]]) assert.throws(() => loopRows({ at: now, loops }, now), "the poll reports it as unreadable");
  assert.deepEqual(loopRows(null, now), { rows: [], note: "Checking…" });
});
