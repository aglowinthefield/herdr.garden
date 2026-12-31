// The Desk section: what waits for you, as the pi session named Desk last wrote it on its own machine.
import { age, when } from "./running.js";

// In the home folder. { terminal, written, items: [{ id, kind: "decision" | "do", priority?: "now" | "next" | "whenever", title }] }
const FILE = ".local/state/desk/items.json";
// Herdr starts a relative path in the home folder on another machine. Here, the path names it.
export const listPath = (machine, home) => machine ? FILE : `${home}/${FILE}`;
// A Desk lasts one sitting, so a list older than this has been forgotten.
const STALE_MS = 12 * 3600000;
// A read older than this says nothing about now, such as after the Mac slept.
const READ_MS = 60000;
// How far ahead another machine's clock may run. A list from further in the future would never get old.
const SKEW_MS = 5 * 60000;
const KINDS = new Map([
  ["decision", { name: "Decision", icon: "mods/topiary/circle-question-mark.svg" }],
  ["do", { name: "To do", icon: "mods/workspace-chrome/square.svg" }],
]);
// In the order they show. A list from before priorities has none, and shows without groups.
const PRIORITIES = [undefined, "now", "next", "whenever"];
const GROUPS = [undefined, "Now", "Next", "Whenever"];
const rank = (i) => PRIORITIES.indexOf(i.priority);
const isItem = (i) => KINDS.has(i?.kind) && rank(i) >= 0 && typeof i.id === "string" && /^\d+[a-z]?$/.test(i.id)
  && typeof i.title === "string" && i.title.trim();

// The live Desks, as { machine, terminal }. pi's title is "π - <session> - <folder>".
export const findDesks = (terminals) => terminals
  .filter((k) => k.state === "live" && /^π - desk - (?!.* - )/i.test(k.title ?? ""))
  .map(({ address }) => address.includes("/")
    ? { machine: address.split("/")[0], terminal: address.split("/")[1] }
    : { machine: null, terminal: address });

// `read` is the last read: when it started (`at`), and the file's `text` (null when there is no file) or an `error`.
// Rows appear only for a list this Desk wrote lately; otherwise `note` says why there are none, so an old list never passes
// for the current one.
export function deskRows(desk, read, now) {
  const none = (note) => ({ rows: [], note });
  if (!read || now - read.at > READ_MS) return none("Checking…");
  if (read.error) return none(`Can't read Desk's list: ${read.error}`);
  if (read.text === null) return none("Desk hasn't written its list yet");
  let list;
  try { list = JSON.parse(read.text); } catch {}
  if (!Array.isArray(list?.items) || typeof list.written !== "string" || !list.items.every(isItem)
    // You answer by number, so two items can't share one.
    || new Set(list.items.map((i) => i.id)).size < list.items.length) {
    return none("Can't read Desk's list: it isn't in the right form");
  }
  if (list.terminal !== desk.terminal) return none("Desk hasn't written its list yet");
  const old = now - Date.parse(list.written);
  if (!(old > -SKEW_MS)) return none("Can't tell how old Desk's list is");
  if (old > STALE_MS) return none(`Desk's list is old, from ${age(list.written, now)} ago`);
  return {
    note: list.items.length ? null : "Nothing waits for you",
    rows: list.items.sort((a, b) => rank(a) - rank(b) || parseInt(a.id, 10) - parseInt(b.id, 10) || (a.id < b.id ? -1 : 1)).map((i) => ({
      id: i.id,
      group: GROUPS[rank(i)],
      title: i.title,
      icon: KINDS.get(i.kind).icon,
      tip: [`${i.id}. ${i.title}`, `${KINDS.get(i.kind).name} · list written ${when(list.written, now)}`].join("\n"),
    })),
  };
}
