// Turns `topiary running --json` into the rows the sidebar draws. Topiary decides which cards belong to each list.

const KINDS = { run: "Run", review: "Agent review", draft: "PR draft", pr: "Opening PR" };

export const repoName = (repo) => String(repo ?? "").split(/[\\/]/).filter(Boolean).at(-1) ?? "";

// GitHub plan task and Silk issue references stay in the full title shown on hover.
export const displayTitle = (title) =>
  title.replace(/^(?:gh-\d+(?:\/t\d+)?\s*:\s*|SIL-\d+:?\s+)(?=\S)/, "");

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

// What a waiting card asks of you, in Topiary's words (reviewActionLabels in its shared/card-state.ts), and its tone:
// `wrong` when something broke, `ready` when only your click is left, `you` when it needs your judgement.
const ACTIONS = {
  pr_ready: ["PR ready", "ready"],
  accept_findings: ["Accept findings", "ready"],
  agent_approved: ["Agent approved", "ready"],
  needs_you: ["Needs you", "you"],
  changes_requested: ["Changes requested", "wrong"],
  review_stopped: ["Review stopped", "wrong"],
};

// Most urgent first: a run that broke, then review blockers, then your judgement, then cards waiting only on your click.
const SEVERITY = ["Failed", "Interrupted", "Review stopped", "CI failing", "PR closed", "Changes requested", "Needs you", "Your review", "Accept findings", "PR ready", "Agent approved"];
const severity = (label) => { const i = SEVERITY.indexOf(label); return i < 0 ? SEVERITY.indexOf("Your review") + 0.5 : i; };

// A Review card has no action while its PR's checks fail or the PR was closed; Topiary still counts it as yours.
export function step(c) {
  if (c.status === "failed") return ["Failed", "wrong"];
  if (c.status === "interrupted") return ["Interrupted", "wrong"];
  if (c.status !== "review") return [c.status, "you"];
  if (ACTIONS[c.reviewAction]) return ACTIONS[c.reviewAction];
  if (c.prState === "CLOSED") return ["PR closed", "wrong"];
  if (c.prChecks === "failing") return ["CI failing", "wrong"];
  return ["Your review", "you"];
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// A local time for a tooltip: "14:05" today, "Nov 11" before.
export function when(iso, now) {
  const d = new Date(iso), today = new Date(now);
  if (Number.isNaN(d.getTime())) return "";
  if (d.toDateString() === today.toDateString()) return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

// Cards in a repository the shown space is in come first; otherwise Topiary's order stands.
const hereFirst = (list) => [...list].sort((a, b) => b.here - a.here);

// `board` is what `topiary open --board` takes: a board id, or the card's repository path.
export function rows(view, now, here = new Set()) {
  const running = (view?.active ?? []).map((w) => ({
    id: w.cardId,
    board: w.boardId,
    title: w.title,
    repo: repoName(w.repo),
    here: here.has(repoName(w.repo)),
    tip: [
      w.title,
      [KINDS[w.kind] ?? w.kind, repoName(w.repo), `card ${w.cardId.slice(0, 8)}`].join(" · "),
      w.startedAt ? `Started ${when(w.startedAt, now)}, ${elapsed(w.startedAt, now)} ago · ${w.tool || "starting"}` : "Starting",
    ].join("\n"),
  }));
  const waiting = (view?.waiting ?? []).map((c) => {
    const [label, tone] = step(c);
    return {
      id: c.id,
      board: c.repo,
      title: c.title,
      repo: repoName(c.repo),
      label,
      tone,
      // A Review card has waited since it reached Review; a failed or interrupted one since it last changed.
      severity: severity(label),
      since: Date.parse(c.reviewSince ?? c.updatedAt),
      tip: [
        c.title,
        [label, repoName(c.repo), `card ${c.id.slice(0, 8)}`].join(" · "),
        c.status === "failed" && c.failureSummary,
        `Waiting since ${when(c.reviewSince ?? c.updatedAt, now)}, ${age(c.reviewSince ?? c.updatedAt, now)}`,
      ].filter(Boolean).join("\n"),
    };
  });
  // Most urgent step first, then by repository, then whoever has waited longest. A step the list doesn't know sorts by name.
  waiting.sort((a, b) => a.severity - b.severity || a.label.localeCompare(b.label) || a.repo.localeCompare(b.repo) || a.since - b.since);
  // Older servers don't report these lanes. Leave their headings out rather than showing a false zero.
  const lane = (cards) => cards ? hereFirst(cards.map((c) => {
    const repo = repoName(c.repo);
    return {
      id: c.id,
      board: c.repo,
      title: c.title,
      repo,
      blocked: c.blocked,
      here: here.has(repo),
      tip: [c.title, `${repo} · card ${c.id.slice(0, 8)}`, c.blocked && "Waiting on dependencies"].filter(Boolean).join("\n"),
    };
  })) : null;
  const ready = lane(view?.ready);
  return {
    running: hereFirst(running),
    waiting,
    ready: ready && {
      available: ready.filter((r) => !r.blocked),
      blocked: ready.filter((r) => r.blocked),
    },
    triage: lane(view?.triage),
    queued: view?.queued?.total ?? 0,
  };
}

// The Loops section, or null when Topiary's server lists none. Topiary judges the loops (server/loops.ts there).
export function loopRows(view) {
  if (!view?.loops) return null;
  const { note, rows } = view.loops;
  return {
    // For the tab: how many need you, or ! when the server couldn't read them. These two notes are its healthy ones.
    badge: note && !["Checking…", "No loops."].includes(note) ? "!" : rows.filter((l) => l.tone !== "quiet").length,
    note: view.loops.note,
    rows: view.loops.rows.map((l) => ({
      id: l.name,
      title: l.name,
      repo: [l.state, l.also].filter(Boolean).join(" · "),
      kind: l.kind,
      tone: l.tone,
      running: l.kind === "running",
      tip: [l.name, ...l.detail].join("\n"),
    })),
  };
}

// Waiting rows that weren't waiting last time. With nothing known yet (the first poll ever), none are new.
export function arrivals(known, waiting) {
  if (!Array.isArray(known)) return [];
  const seen = new Set(known);
  return waiting.filter((r) => !seen.has(r.id));
}
