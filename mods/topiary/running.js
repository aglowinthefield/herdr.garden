// Turns `topiary running --json` ({ active, waiting, queued }) into the rows the sidebar draws.
// Which cards count as running or waiting is Topiary's rule; this only lays them out.

const KINDS = { run: "Run", review: "Agent review", draft: "PR draft", pr: "Opening PR" };
const STEPS = { review: "Your turn", failed: "Failed", interrupted: "Interrupted" };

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

// Cards in a repository the shown space is in come first; otherwise Topiary's order stands.
const hereFirst = (list) => [...list].sort((a, b) => b.here - a.here);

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
    here: here.has(repoName(c.repo)),
    failed: c.status === "failed",
    detail: [STEPS[c.status] ?? c.status, repoName(c.repo), c.status === "failed" ? c.failureSummary : ""].filter(Boolean).join(" · "),
  }));
  return { running: hereFirst(running), waiting: hereFirst(waiting), queued: view?.queued?.total ?? 0 };
}

// Waiting rows that weren't waiting last time. With nothing known yet (the first poll ever), none are new.
export function arrivals(known, waiting) {
  if (!Array.isArray(known)) return [];
  const seen = new Set(known);
  return waiting.filter((r) => !seen.has(r.id));
}
