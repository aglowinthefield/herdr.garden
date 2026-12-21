import test from "node:test";
import assert from "node:assert/strict";
import { Tracker, age, askedQuery, originCommand, githubRepo, sections, spaceFolder, state } from "./prs.js";

const now = Date.parse("2026-12-20T12:00:00Z");

test("githubRepo reads HTTPS, ssh:// and scp-style remotes, and refuses other hosts", () => {
  const silk = { owner: "silkcx", name: "silk-remix" };
  assert.deepEqual(githubRepo("https://github.com/silkcx/silk-remix.git\n"), silk);
  assert.deepEqual(githubRepo("https://github.com/silkcx/silk-remix"), silk);
  assert.deepEqual(githubRepo("git@github.com:silkcx/silk-remix.git"), silk);
  assert.deepEqual(githubRepo("ssh://git@github.com/silkcx/silk-remix.git"), silk);
  assert.deepEqual(githubRepo("git@github.com:me/herdr.garden.git"), { owner: "me", name: "herdr.garden" });
  assert.deepEqual(githubRepo("https://GitHub.com/silkcx/silk-remix"), silk);
  assert.equal(githubRepo("git@gitlab.com:me/thing.git"), null);
  assert.equal(githubRepo("https://notgithub.com/acme/widget.git"), null);
  assert.equal(githubRepo("https://example.org/github.com/acme/widget.git"), null);
  assert.equal(githubRepo("https://github.com.evil.io/acme/widget.git"), null);
  assert.equal(githubRepo("https://example.org?redirect=@github.com/acme/widget.git"), null);
  assert.equal(githubRepo("example.org:git@github.com:acme/widget.git"), null);
  assert.deepEqual(githubRepo("github.com:silkcx/silk-remix.git"), silk);
  assert.equal(githubRepo(""), null);
});

test("age reads minutes, hours, then days", () => {
  assert.equal(age("2026-12-20T11:59:40Z", now), "<1m");
  assert.equal(age("2026-12-20T11:20:00Z", now), "40m");
  assert.equal(age("2026-12-20T07:00:00Z", now), "5h");
  assert.equal(age("2026-12-17T12:00:00Z", now), "3d");
  assert.equal(age(null, now), "");
});

const checks = (s) => (s ? { state: s } : null);

test("state puts failing checks first, then requested changes, then running checks", () => {
  assert.equal(state({ statusCheckRollup: checks("FAILURE"), reviewDecision: "APPROVED" }).tone, "failing");
  assert.equal(state({ statusCheckRollup: checks("ERROR") }).tone, "failing");
  assert.equal(state({ statusCheckRollup: checks("PENDING"), reviewDecision: "CHANGES_REQUESTED" }).tone, "changes");
  assert.equal(state({ statusCheckRollup: checks("PENDING"), reviewDecision: "APPROVED" }).tone, "running");
  assert.equal(state({ statusCheckRollup: checks("SUCCESS"), reviewDecision: "APPROVED" }).tone, "approved");
  assert.equal(state({ statusCheckRollup: checks("SUCCESS"), reviewDecision: "REVIEW_REQUIRED" }).tone, "passed");
  assert.equal(state({ statusCheckRollup: checks(null) }).tone, "none");
  assert.equal(state({}).tone, "none");
});

test("sections split yours, review requests and the rest, keeping GitHub's order", () => {
  const pr = (number, author, extra = {}) => ({ number, title: `PR ${number}`, url: `https://github.com/o/r/pull/${number}`, isDraft: false, updatedAt: "2026-12-20T09:00:00Z", author: { login: author }, statusCheckRollup: checks("SUCCESS"), ...extra });
  // GitHub's search answers 3 (asked of you or your team) and 4 (your own, which stays under Yours); {} is a non-PR hit.
  const data = { viewer: { login: "me" }, asked: { nodes: [{ number: 3 }, { number: 4 }, {}] }, repository: { pullRequests: { totalCount: 60, nodes: [
    pr(5, "ann"), pr(4, "me", { isDraft: true }), pr(3, "bob"), pr(2, "me"), pr(1, null),
  ] } } };
  const s = sections(data, now);
  assert.deepEqual(s.yours.map((r) => r.id), ["4", "2"]);
  assert.deepEqual(s.review.map((r) => r.id), ["3"]);
  assert.deepEqual(s.others.map((r) => r.id), ["5", "1"]);
  assert.equal(s.total, 60);
  assert.equal(s.yours[0].detail, "#4 · draft · 3h");
  assert.equal(s.review[0].detail, "#3 · bob · 3h");
  assert.equal(s.others[1].author, "ghost");
  assert.equal(s.yours[0].tip, "PR 4\n#4 by me (draft) · Checks passed");
});

test("askedQuery asks GitHub's search for review requests in one repository", () => {
  assert.equal(askedQuery("silkcx/silk-remix"), "repo:silkcx/silk-remix is:pr is:open review-requested:@me sort:updated-desc");
});

test("sections of no answer are empty", () => {
  assert.deepEqual(sections(null, now), { yours: [], review: [], others: [], total: 0 });
});

test("spaceFolder takes the shown tab's focused folder, then its first live one, else where the space was made", () => {
  const space = { folder: "/made", tabs: [{ id: "t1", active: false }, { id: "t2", active: true }] };
  const panes = [{ tab: "t1", cwd: "/other" }, { tab: "t2", cwd: null }, { tab: "t2", cwd: "/here" }];
  assert.equal(spaceFolder(space, panes), "/here");
  assert.equal(spaceFolder(space, [...panes, { tab: "t2", cwd: "/focused", focused: true }]), "/focused");
  assert.equal(spaceFolder(space, [{ tab: "t1", cwd: "/other" }]), "/made");
  assert.equal(spaceFolder({ ...space, folder: "" }, []), null);
  assert.equal(spaceFolder(undefined, panes), null);
});

// A git or gh call the test answers when it chooses, so it can switch spaces in between.
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((y, n) => { resolve = y; reject = n; });
  return { promise, resolve, reject };
};
const A = { key: "|/a", machine: null, folder: "/a" };
const B = { key: "yuzu|/b", machine: "yuzu", folder: "/b" };
const remote = (slug) => ({ code: 0, stdout: `git@github.com:${slug}.git\n` });
const fake = () => {
  const calls = { git: [], gh: [] };
  const tracker = new Tracker({
    git: (at) => { const d = deferred(); calls.git.push({ at, ...d }); return d.promise; },
    gh: (slug) => { const d = deferred(); calls.gh.push({ slug, ...d }); return d.promise; },
    now: () => now,
  });
  return { tracker, calls };
};
const tick = () => new Promise((r) => setImmediate(r));

test("Tracker ignores a git lookup that finishes after you switched spaces", async () => {
  const { tracker, calls } = fake();
  tracker.select(A);
  const first = tracker.refresh(false);
  tracker.select(B);
  const second = tracker.refresh(false);
  calls.git[1].resolve(remote("o/b"));
  await tick();
  calls.git[0].resolve(remote("o/a"));
  await first;
  assert.equal(tracker.slug, "o/b");
  calls.gh.find((c) => c.slug === "o/b").resolve({ n: "b" });
  await second;
  assert.deepEqual(tracker.answer.data, { n: "b" });
});

test("Tracker never shows the last repository's list after switching, even when the new lookup fails", async () => {
  const { tracker, calls } = fake();
  tracker.select(A);
  let run = tracker.refresh(false);
  calls.git[0].resolve(remote("o/a"));
  await tick();
  calls.gh[0].resolve({ n: "a" });
  await run;
  assert.deepEqual(tracker.answer.data, { n: "a" });

  tracker.select(B);
  assert.equal(tracker.answer, null);
  run = tracker.refresh(false);
  calls.git[1].reject(new Error("yuzu is unreachable"));
  await run;
  assert.equal(tracker.answer, null);
  assert.equal(tracker.error, "yuzu is unreachable");

  // Back on A, its kept answer shows at once.
  tracker.select(A);
  assert.deepEqual(tracker.answer.data, { n: "a" });
});

test("Tracker drops an error from a request you switched away from", async () => {
  const { tracker, calls } = fake();
  tracker.select(A);
  const run = tracker.refresh(false);
  calls.git[0].resolve(remote("o/a"));
  await tick();
  tracker.select(B);
  calls.gh[0].reject(new Error("late failure"));
  await run;
  assert.equal(tracker.error, null);
  assert.equal(tracker.slug, null);
});

test("Tracker rechecks a folder without a GitHub remote on the next poll", async () => {
  const { tracker, calls } = fake();
  tracker.select(A);
  let run = tracker.refresh(false);
  calls.git[0].resolve({ code: 2, stdout: "", stderr: "error: No such remote 'origin'" });
  await run;
  assert.equal(tracker.slug, null);
  assert.equal(tracker.repos.get(A.key), "");

  run = tracker.refresh(true);
  calls.git[1].resolve(remote("o/a"));
  await tick();
  assert.equal(tracker.slug, "o/a");
  calls.gh[0].resolve({ n: "a" });
  await run;
  assert.deepEqual(tracker.answer.data, { n: "a" });
});

test("Tracker keeps the last list when a poll fails, and skips GitHub while an answer is fresh", async () => {
  const { tracker, calls } = fake();
  tracker.select(A);
  let run = tracker.refresh(false);
  calls.git[0].resolve(remote("o/a"));
  await tick();
  calls.gh[0].resolve({ n: "a" });
  await run;

  run = tracker.refresh(true);
  calls.git[1].resolve(remote("o/a"));
  await tick();
  calls.gh[1].reject(new Error("gh: HTTP 502"));
  await run;
  assert.deepEqual(tracker.answer.data, { n: "a" });
  assert.equal(tracker.error, "gh: HTTP 502");

  tracker.select(B);
  tracker.select(A);
  await tracker.refresh(false);
  assert.equal(calls.gh.length, 2);
});

test("Tracker runs one git lookup per folder, so an older one can't land after a newer one", async () => {
  const { tracker, calls } = fake();
  tracker.select(A);
  const first = tracker.refresh(false);
  tracker.select(B);
  tracker.select(A);
  const again = tracker.refresh(false);
  const poll = tracker.refresh(true);
  assert.equal(calls.git.filter((c) => c.at === A).length, 1);
  calls.git[0].resolve(remote("o/a"));
  await tick();
  calls.gh[0].resolve({ n: "a" });
  await Promise.all([first, again, poll]);
  assert.equal(calls.gh.length, 1);
  assert.equal(tracker.repos.get(A.key), "o/a");
  assert.deepEqual(tracker.answer.data, { n: "a" });
});

test("Tracker shows a shared GitHub request's failure to every refresh waiting on it", async () => {
  const { tracker, calls } = fake();
  tracker.select(A);
  const first = tracker.refresh(false);
  calls.git[0].resolve(remote("o/a"));
  await tick();
  tracker.select(B);
  tracker.select(A);
  const again = tracker.refresh(false);
  await tick();
  assert.equal(calls.gh.length, 1);
  calls.gh[0].reject(new Error("gh: HTTP 502"));
  await Promise.all([first, again]);
  assert.equal(tracker.error, "gh: HTTP 502");
});

test("Tracker keeps the last list when git fails for another reason than a missing origin", async () => {
  const { tracker, calls } = fake();
  tracker.select(A);
  let run = tracker.refresh(false);
  calls.git[0].resolve(remote("o/a"));
  await tick();
  calls.gh[0].resolve({ n: "a" });
  await run;

  run = tracker.refresh(true);
  calls.git[1].resolve({ code: 128, stdout: "", stderr: "fatal: cannot change to '/a': Permission denied\n" });
  await run;
  assert.equal(tracker.slug, "o/a");
  assert.deepEqual(tracker.answer.data, { n: "a" });
  assert.equal(tracker.error, "fatal: cannot change to '/a': Permission denied");

  run = tracker.refresh(true);
  calls.git[2].resolve({ code: 128, stdout: "", stderr: "fatal: not a git repository (or any of the parent directories): .git" });
  await run;
  assert.equal(tracker.slug, null);
  assert.equal(tracker.repos.get(A.key), "");
});

test("originCommand asks git in English everywhere but on this machine under Windows", () => {
  const args = ["-C", "/a", "remote", "get-url", "origin"];
  assert.deepEqual(originCommand(A, "macos"), ["env", ["LC_ALL=C", "git", ...args]]);
  assert.deepEqual(originCommand({ ...B, folder: "/a" }, "windows"), ["env", ["LC_ALL=C", "git", ...args]]);
  assert.deepEqual(originCommand(A, "windows"), ["git", args]);
});
