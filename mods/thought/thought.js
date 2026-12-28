// What a typed thought turns into: a new agent tab, or a Topiary card when it starts with "later:".

const TITLE = 100;

// The card's title and body for a "later:" thought, null for any other. The body keeps every word.
export function later(text) {
  const body = text.match(/^\s*later:([^]*)$/i)?.[1].trim();
  if (body === undefined) return null;
  const line = body.split("\n")[0];
  return { body, title: line.length > TITLE ? `${line.slice(0, TITLE - 1).trimEnd()}…` : line };
}

export const isEmpty = (text) => !(later(text)?.body ?? text).trim();

// The space in front keeps pi from reading the thought as a flag (-x), a file (@x) or a command (update).
export const agentTab = (text) => ["do", "tab.new", JSON.stringify({ argv: ["pi", ` ${text.trim()}`], focus: false })];

// Without --triage a card can start a paid run. The CLI refuses a value that starts with --, hence the spaces.
export const cardArgs = (board, { title, body }) =>
  ["create", "--triage", "--source", "herdr", "--board", board.id, "--title", ` ${title}`, "--body", ` ${body}`];

// host/owner/name from a git remote, over ssh or https.
const repo = (url) => String(url ?? "").trim().toLowerCase()
  .replace(/^\w+:\/\//, "").replace(/^[^@/]*@/, "").replace(":", "/").replace(/(\.git)?\/?$/, "");

// The board for a checkout, by its remote: worktrees and clones on other machines have other paths.
export function boardFor(boards, remote) {
  const here = repo(remote);
  const found = here ? boards.filter((b) => repo(b.remoteUrl) === here) : [];
  return found.length === 1 ? found[0] : null;
}
