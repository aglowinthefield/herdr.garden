// Turns one GraphQL answer from GitHub into the rows the Pull requests panel draws.

// One request per poll. It asks only for each pull request's combined check state, since
// `gh pr list --json statusCheckRollup` returns every check run (about 200 KB for 50 PRs).
export const QUERY = `query($owner: String!, $name: String!) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 50, orderBy: {field: UPDATED_AT, direction: DESC}) {
      totalCount
      nodes {
        number title url isDraft updatedAt reviewDecision
        author { login }
        reviewRequests(first: 20) { nodes { requestedReviewer { ... on User { login } } } }
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
      }
    }
  }
}`;

// owner and name from a GitHub remote (HTTPS, ssh:// or scp-style), or null for another host.
export function githubRepo(remote) {
  const m = String(remote ?? "").trim().match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/);
  return m ? { owner: m[1], name: m[2] } : null;
}

// How long since a pull request last changed: "<1m", "40m", "5h", "3d".
export function age(since, now) {
  const minutes = Math.floor((now - Date.parse(since)) / 60000);
  if (!Number.isFinite(minutes)) return "";
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`;
}

// What a pull request is waiting on. Failing checks come first because they block a merge whatever
// the reviewers say; a reviewer's request for changes comes before checks that are still running.
export function state(pr) {
  const checks = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state ?? null;
  if (checks === "FAILURE" || checks === "ERROR") return { label: "Checks failing", tone: "failing" };
  if (pr.reviewDecision === "CHANGES_REQUESTED") return { label: "Changes requested", tone: "changes" };
  if (checks === "PENDING" || checks === "EXPECTED") return { label: "Checks running", tone: "running" };
  if (pr.reviewDecision === "APPROVED") return { label: "Approved", tone: "approved" };
  if (checks === "SUCCESS") return { label: "Checks passed", tone: "passed" };
  return { label: "No checks", tone: "none" };
}

// Yours, then those asking for your review, then everyone else's, each newest first as GitHub sends them.
export function sections(data, now) {
  const me = data?.viewer?.login;
  const list = data?.repository?.pullRequests;
  const out = { yours: [], review: [], others: [], total: list?.totalCount ?? 0 };
  for (const pr of list?.nodes ?? []) {
    const author = pr.author?.login ?? "ghost";
    const s = state(pr);
    const row = {
      id: String(pr.number), title: pr.title, url: pr.url, draft: pr.isDraft, author, ...s,
      detail: [`#${pr.number}`, author === me ? null : author, pr.isDraft ? "draft" : null, age(pr.updatedAt, now)].filter(Boolean).join(" · "),
      tip: `${pr.title}\n#${pr.number} by ${author}${pr.isDraft ? " (draft)" : ""} · ${s.label}`,
    };
    if (author === me) out.yours.push(row);
    else if (pr.reviewRequests?.nodes?.some((n) => n.requestedReviewer?.login === me)) out.review.push(row);
    else out.others.push(row);
  }
  return out;
}

// The folder a space is working in now: the first live folder among its shown tab's terminals, else where it was made.
export function spaceFolder(space, panes) {
  if (!space) return null;
  const tab = space.tabs.find((t) => t.active)?.id;
  return panes.find((p) => p.tab === tab && p.cwd)?.cwd ?? (space.folder || null);
}
