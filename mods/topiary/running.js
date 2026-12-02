// Turns `topiary running --json` ({ active, waiting, queued }) into the rows the sidebar draws.
// Which cards count as running or waiting is Topiary's rule; this only lays them out.

const KINDS = { run: "Run", review: "Agent review", draft: "PR draft", pr: "Opening PR" };
// Under "Needs you", a Review card goes without saying; only a failed or interrupted one needs a word.
const STEPS = { review: "", failed: "Failed", interrupted: "Interrupted" };

export const repoName = (repo) => String(repo ?? "").split(/[\\/]/).filter(Boolean).at(-1) ?? "";

export function elapsed(since, now) {
  const seconds = Math.floor((now - Date.parse(since)) / 1000);
  if (!Number.isFinite(seconds)) return "";
  if (seconds < 60) return `${Math.max(0, seconds)}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor(seconds / 60) % 60}m`;
}

// The repository names the shown Herdr space could be working in: its name (an unnamed space is called after its
// first terminal's repository) and every folder on its terminals' live paths, since a worktree sits inside its
// repository's folder or in a folder named after it. `space.folder` is where it was made, not where it is now.
export function spaceRepos(space, cwds = []) {
  if (!space) return new Set();
  return new Set([space.name, ...cwds.flatMap((cwd) => String(cwd ?? "").split(/[\\/]/))].filter(Boolean));
}

// How long a card has waited, as the agents list says it: "<1m", "40m", "5h", "3d".
export function age(since, now) {
  const minutes = Math.floor((now - Date.parse(since)) / 60000);
  if (!Number.isFinite(minutes)) return "";
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`;
}

// Cards in a repository the shown space is in come first; otherwise Topiary's order stands.
const hereFirst = (list) => [...list].sort((a, b) => b.here - a.here);

// Waiting rows by repository: the shown space's first, then each in the order its first card comes in Topiary's
// list, so the repository holding the longest wait leads. Rows keep Topiary's order inside their group.
export function groups(waiting) {
  const byRepo = new Map();
  for (const r of waiting) {
    if (!byRepo.has(r.repo)) byRepo.set(r.repo, { repo: r.repo, here: r.here, rows: [] });
    byRepo.get(r.repo).rows.push(r);
  }
  return hereFirst([...byRepo.values()]);
}

// `board` is what `topiary open --board` takes: a board id, or the card's repository path.
export function rows(view, now, here = new Set()) {
  const running = (view?.active ?? []).map((w) => ({
    id: w.cardId,
    board: w.boardId,
    title: w.title,
    here: here.has(repoName(w.repo)),
    detail: [KINDS[w.kind] ?? w.kind, repoName(w.repo), w.startedAt ? elapsed(w.startedAt, now) : "", w.tool || "starting"].filter(Boolean).join(" · "),
  }));
  const waiting = (view?.waiting ?? []).map((c) => ({
    id: c.id,
    board: c.repo,
    title: c.title,
    repo: repoName(c.repo),
    here: here.has(repoName(c.repo)),
    failed: c.status === "failed",
    // A Review card has waited since it reached Review; a failed or interrupted one since it last changed.
    waited: age(c.reviewSince ?? c.updatedAt, now),
    detail: [STEPS[c.status] ?? c.status, c.status === "failed" ? c.failureSummary : ""].filter(Boolean).join(" · "),
  }));
  return { running: hereFirst(running), waiting, queued: view?.queued?.total ?? 0 };
}

// Waiting rows that weren't waiting last time. With nothing known yet (the first poll ever), none are new.
export function arrivals(known, waiting) {
  if (!Array.isArray(known)) return [];
  const seen = new Set(known);
  return waiting.filter((r) => !seen.has(r.id));
}
