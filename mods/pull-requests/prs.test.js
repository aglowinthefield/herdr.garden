import test from "node:test";
import assert from "node:assert/strict";
import { age, githubRepo, sections, spaceFolder, state } from "./prs.js";

const now = Date.parse("2026-12-20T12:00:00Z");

test("githubRepo reads HTTPS, ssh:// and scp-style remotes, and refuses other hosts", () => {
  const silk = { owner: "silkcx", name: "silk-remix" };
  assert.deepEqual(githubRepo("https://github.com/silkcx/silk-remix.git\n"), silk);
  assert.deepEqual(githubRepo("https://github.com/silkcx/silk-remix"), silk);
  assert.deepEqual(githubRepo("git@github.com:silkcx/silk-remix.git"), silk);
  assert.deepEqual(githubRepo("ssh://git@github.com/silkcx/silk-remix.git"), silk);
  assert.deepEqual(githubRepo("git@github.com:me/herdr.garden.git"), { owner: "me", name: "herdr.garden" });
  assert.equal(githubRepo("git@gitlab.com:me/thing.git"), null);
  assert.equal(githubRepo(""), null);
});

test("age reads minutes, hours, then days", () => {
  assert.equal(age("2026-12-20T11:59:40Z", now), "<1m");
  assert.equal(age("2026-12-20T11:20:00Z", now), "40m");
  assert.equal(age("2026-12-20T07:00:00Z", now), "5h");
  assert.equal(age("2026-12-17T12:00:00Z", now), "3d");
  assert.equal(age(null, now), "");
});

const checks = (s) => ({ nodes: [{ commit: { statusCheckRollup: s ? { state: s } : null } }] });

test("state puts failing checks first, then requested changes, then running checks", () => {
  assert.equal(state({ commits: checks("FAILURE"), reviewDecision: "APPROVED" }).tone, "failing");
  assert.equal(state({ commits: checks("ERROR") }).tone, "failing");
  assert.equal(state({ commits: checks("PENDING"), reviewDecision: "CHANGES_REQUESTED" }).tone, "changes");
  assert.equal(state({ commits: checks("PENDING"), reviewDecision: "APPROVED" }).tone, "running");
  assert.equal(state({ commits: checks("SUCCESS"), reviewDecision: "APPROVED" }).tone, "approved");
  assert.equal(state({ commits: checks("SUCCESS"), reviewDecision: "REVIEW_REQUIRED" }).tone, "passed");
  assert.equal(state({ commits: checks(null) }).tone, "none");
  assert.equal(state({}).tone, "none");
});

test("sections split yours, review requests and the rest, keeping GitHub's order", () => {
  const pr = (number, author, extra = {}) => ({ number, title: `PR ${number}`, url: `https://github.com/o/r/pull/${number}`, isDraft: false, updatedAt: "2026-12-20T09:00:00Z", author: { login: author }, reviewRequests: { nodes: [] }, commits: checks("SUCCESS"), ...extra });
  const asked = { reviewRequests: { nodes: [{ requestedReviewer: { login: "me" } }, { requestedReviewer: {} }] } };
  const data = { viewer: { login: "me" }, repository: { pullRequests: { totalCount: 60, nodes: [
    pr(5, "ann"), pr(4, "me", { isDraft: true }), pr(3, "bob", asked), pr(2, "me"), pr(1, null),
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

test("sections of no answer are empty", () => {
  assert.deepEqual(sections(null, now), { yours: [], review: [], others: [], total: 0 });
});

test("spaceFolder takes the shown tab's first live folder, else where the space was made", () => {
  const space = { folder: "/made", tabs: [{ id: "t1", active: false }, { id: "t2", active: true }] };
  const panes = [{ tab: "t1", cwd: "/other" }, { tab: "t2", cwd: null }, { tab: "t2", cwd: "/here" }];
  assert.equal(spaceFolder(space, panes), "/here");
  assert.equal(spaceFolder(space, [{ tab: "t1", cwd: "/other" }]), "/made");
  assert.equal(spaceFolder({ ...space, folder: "" }, []), null);
  assert.equal(spaceFolder(undefined, panes), null);
});
