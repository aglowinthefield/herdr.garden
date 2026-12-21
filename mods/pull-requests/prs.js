// Turns one GraphQL answer from GitHub into the rows the Pull requests panel draws.

// One request per poll, costing one point of GitHub's 5,000 an hour. It asks only for each pull request's combined
// check state, since `gh pr list --json statusCheckRollup` returns every check run (about 200 KB for 50 PRs). The
// search finds review requests the way GitHub does, including those made to a team you're on.
export const QUERY = `query($owner: String!, $name: String!, $asked: String!) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 50, orderBy: {field: UPDATED_AT, direction: DESC}) {
      totalCount
      nodes { number title url isDraft updatedAt reviewDecision author { login } statusCheckRollup { state } }
    }
  }
  asked: search(query: $asked, type: ISSUE, first: 50) { nodes { ... on PullRequest { number } } }
}`;

// The search string for open pull requests in one repository that ask for your review.
// Sorted like the pull request list, so the first 50 of each cover the same pull requests.
export const askedQuery = (slug) => `repo:${slug} is:pr is:open review-requested:@me sort:updated-desc`;

// owner and name from a GitHub remote (HTTPS, ssh:// or scp-style), or null for another host.
const REMOTE = /^(?:(?:https?|ssh|git):\/\/(?:[^@/\s?#]+@)?github\.com(?::\d+)?\/|(?:[^@/\s:]+@)?github\.com:)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i;
export function githubRepo(remote) {
  const m = String(remote ?? "").trim().match(REMOTE);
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
  const checks = pr.statusCheckRollup?.state ?? null;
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
  const asked = new Set((data?.asked?.nodes ?? []).map((n) => n?.number));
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
    else if (asked.has(pr.number)) out.review.push(row);
    else out.others.push(row);
  }
  return out;
}

// The folder a space is working in now: its shown tab's focused terminal's, else the first live one there, else
// where the space was made.
export function spaceFolder(space, panes) {
  if (!space) return null;
  const tab = space.tabs.find((t) => t.active)?.id;
  const live = panes.filter((p) => p.tab === tab && p.cwd);
  return (live.find((p) => p.focused) ?? live[0])?.cwd ?? (space.folder || null);
}

// Runs `make()` unless a call under `key` is already running, and gives every caller that call's promise.
function share(running, key, make) {
  if (!running.has(key)) running.set(key, make().finally(() => running.delete(key)));
  return running.get(key);
}

// The command that reads a folder's origin. The Tracker tells a non-repository from other failures by git's message,
// which follows the locale, so it runs under LC_ALL=C wherever `env` exists: every machine but a Windows one.
export function originCommand(at, platform) {
  const args = ["-C", at.folder, "remote", "get-url", "origin"];
  return !at.machine && platform === "windows" ? ["git", args] : ["env", ["LC_ALL=C", "git", ...args]];
}

// Switching to a repository last asked about longer ago than this asks again.
export const STALE_MS = 15000;

// The shown space's repository and its pull requests. Every answer is kept under its own repository, and the panel
// draws only the selected one's, so a lookup that finishes after you've switched spaces can't show the wrong list.
// `git(at)` resolves to exec's result for `git remote get-url origin`; `gh(slug)` resolves to GraphQL `data`.
export class Tracker {
  constructor({ git, gh, now = Date.now }) {
    Object.assign(this, { git, gh, now });
    // "machine|folder" to "owner/name", or "" when that folder has no GitHub remote. Rechecked on every poll.
    this.repos = new Map();
    // "owner/name" to { data, at }.
    this.answers = new Map();
    // In-flight git lookups by folder key, and GitHub requests by repository.
    this.looking = new Map();
    this.asking = new Map();
    this.at = null;
    this.key = null;
    this.slug = null;
    this.error = null;
    this.gen = 0;
  }

  // Points at where the shown space is working (`{key, machine, folder}` or null) and says whether that changed.
  select(at) {
    const key = at?.key ?? null;
    if (key === this.key) return false;
    Object.assign(this, { at, key, slug: (key && this.repos.get(key)) || null, error: null, gen: this.gen + 1 });
    return true;
  }

  // Finds the repository, then asks GitHub unless a recent answer is kept (or `fresh` insists).
  async refresh(fresh) {
    const { gen, at } = this;
    if (!at) return;
    const current = () => gen === this.gen;
    try {
      const slug = !fresh && this.repos.has(at.key) ? this.repos.get(at.key) : await this.lookup(at);
      if (!current()) return;
      this.slug = slug || null;
      this.error = null;
      const kept = this.answers.get(slug);
      if (slug && (fresh || !kept || this.now() - kept.at >= STALE_MS)) await this.fetch(slug);
    } catch (e) {
      // A failed refresh keeps the selected repository's last answer up, but never another repository's.
      if (current()) this.error = String(e?.message ?? e);
    }
  }

  // One git lookup per folder at a time; a refresh that wants one while it runs waits for the same answer,
  // so an older lookup can never land after a newer one. A missing origin or a folder outside any repository
  // is "", meaning not GitHub; any other git failure rejects and leaves the last known repository in place.
  lookup(at) {
    return share(this.looking, at.key, async () => {
      const r = await this.git(at);
      if (r.code !== 0 && r.code !== 2 && !/not a git repository/i.test(r.stderr ?? "")) {
        throw new Error(String(r.stderr ?? "").trim().split("\n").at(-1) || `git exited ${r.code}`);
      }
      const repo = r.code === 0 ? githubRepo(r.stdout) : null;
      const slug = repo ? `${repo.owner}/${repo.name}` : "";
      this.repos.set(at.key, slug);
      return slug;
    });
  }

  // One GitHub request per repository at a time, shared the same way, so each waiting refresh sees its failure.
  fetch(slug) {
    return share(this.asking, slug, async () => {
      this.answers.set(slug, { data: await this.gh(slug), at: this.now() });
    });
  }

  // The selected repository's last answer, or null.
  get answer() {
    return (this.slug && this.answers.get(this.slug)) || null;
  }
}
