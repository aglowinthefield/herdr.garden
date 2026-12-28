// Turns `sched --loops` facts into the Loops section: one row per recurring agent loop, whose halves share it.
import { age, when } from "./running.js";

// A timer that just fired gets this long to start its run before the run counts as missed.
const GRACE_MS = 5 * 60000;
// Enabling a timer can stamp it as fired in the same moment, so a run due within this of its start isn't owed.
const START_MS = 60000;
// Facts older than this say nothing about now, such as after the Mac slept.
const STALE_MS = 3 * 60000;

// A row speaks for its worst half. A half that is off or new stays behind a healthy one, in the tooltip.
const WORST = ["unknown", "failed", "down", "missed", "running", "queued", "ok", "never", "off"];
const WRONG = ["unknown", "failed", "down", "missed"];

const time = (iso) => Date.parse(iso ?? "");

// A half's state and how to say it.
function state(l, now) {
  if (l.error) return ["unknown", `can't check, ${l.error}`];
  // A run started by hand counts, even with the timer off.
  if (l.running) return ["running", `running for ${age(l.running, now)}`];
  if (l.off) return ["off", "stopped by its off rule"];
  if (l.queued) return ["queued", "waiting its turn"];
  if (!l.enabled) return ["off", "switched off"];
  if (l.failed && !(time(l.finished) > time(l.failed))) return ["failed", `failed ${age(l.failed, now)} ago`];
  if (l.down) return ["down", `can't run, down for ${age(l.down, now)}`];
  // Runs are owed from the last finish, or for a loop with none from when it was written, and only once it was started.
  const since = Math.max(time(l.finished ?? l.written) || 0, (time(l.started) || 0) + START_MS);
  const due = [l.next, l.last].find((at) => time(at) < now - GRACE_MS && time(at) > since);
  if (due) return ["missed", `missed its run ${age(due, now)} ago`];
  if (!l.finished) return ["never", "hasn't run yet"];
  return ["ok", `finished ${age(l.finished, now)} ago`];
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// `read` is the last poll: when it ended (`at`), and its `loops` or its `error`. Rows appear only while it is fresh and
// worked, so old facts never pass for healthy ones; otherwise `note` says why there are none.
export function loopRows(read, now) {
  if (!read || now - read.at > STALE_MS) return { rows: [], note: "Checking…" };
  if (read.error) return { rows: [], note: read.error };
  const rows = [...new Set(read.loops.map((l) => l.name))].map((name) => {
    const halves = read.loops.filter((l) => l.name === name).map((l) => {
      const [kind, text] = state(l, now);
      const ahead = kind !== "off" && time(l.next) > now;
      return {
        kind,
        since: time(l.running ?? l.finished) || 0,
        text,
        half: l.half,
        next: ahead ? `next in ${age(new Date(now).toISOString(), time(l.next))}` : "",
        tip: [capital(l.half ? `${l.half}: ${text}` : text), l.finished && `last finished ${when(l.finished, now)}`, ahead && `next ${when(l.next, now)}`]
          .filter(Boolean).join(" · "),
      };
    });
    // Between equals, the later half speaks: the last to finish, or the one that just took over the run.
    const worst = halves.reduce((a, b) => ((WORST.indexOf(b.kind) - WORST.indexOf(a.kind) || a.since - b.since) < 0 ? b : a));
    // The half is named when it is running, or when the other one is in a different state.
    const named = worst.half && (worst.kind === "running" || halves.some((h) => h.kind !== worst.kind));
    const open = read.loops.filter((l) => l.name === name).reduce((n, l) => n + l.open, 0);
    // A broken half keeps the row, and a run of the other half comes second.
    const active = worst.kind === "running" ? null : halves.find((h) => h.kind === "running");
    const wrong = WRONG.includes(worst.kind);
    const waiting = open ? `${open} waiting for you` : "";
    return {
      id: name,
      title: name,
      // The line holds two facts: a run in progress, then what needs you, come before when it runs next.
      repo: [capital(named ? `${worst.half}: ${worst.text}` : worst.text), active ? `${active.half} ${active.text}` : waiting || worst.next].filter(Boolean).join(" · "),
      kind: worst.kind,
      running: worst.kind === "running",
      tone: wrong ? "wrong" : open ? "you" : "quiet",
      tip: [name, ...halves.map((h) => h.tip), waiting].filter(Boolean).join("\n"),
    };
  });
  return { rows, note: rows.length ? null : "No loops" };
}
