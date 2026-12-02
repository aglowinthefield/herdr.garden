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

// `board` is what `topiary open --board` takes: a board id, or the card's repository path.
export function rows(view, now) {
  const running = (view?.active ?? []).map((w) => ({
    id: w.cardId,
    board: w.boardId,
    title: w.title,
    detail: [KINDS[w.kind] ?? w.kind, repoName(w.repo), w.startedAt ? elapsed(w.startedAt, now) : "", w.tool || "starting"].filter(Boolean).join(" · "),
  }));
  const waiting = (view?.waiting ?? []).map((c) => ({
    id: c.id,
    board: c.repo,
    title: c.title,
    failed: c.status === "failed",
    detail: [STEPS[c.status] ?? c.status, repoName(c.repo), c.status === "failed" ? c.failureSummary : ""].filter(Boolean).join(" · "),
  }));
  return { running, waiting, queued: view?.queued?.total ?? 0 };
}
