# Space tree

Herdr's sidebar lists spaces, then agents grouped by space, so every space with an agent is named twice. Space tree makes it one list: each machine, then its work. A space with one agent is a single row, and a space with several lists them under it. The heading counts the agents that need you, a space with several agents folds them away, and a layout option can shorten the **Needs you** badge to **!** so a long task title keeps its width.

![The space tree with the Needs you badge and with the short ! badge](preview.png)

## What you see

- The sidebar's spaces block, in place of Herdr's separate spaces and agents lists. Everything Herdr's spaces list shows stays: machine groups, space colors or letters, git branch and ahead/behind tails, and drag to reorder.
- Herdr's **Search or run** field is gone, in a window and in fullscreen. The strip above the list holds only the fold button. The command palette still opens with its shortcut (`cmd-shift-p` on macOS).
- The heading reads `Spaces`, then `N needs you` (one) or `N need you` (more) in the theme's `blocked` color when any agent is blocked. Beside **+**, a 26 px button with a chevrons icon collapses every space that has several agents, or expands them all once none is open; its tooltip says Collapse all or Expand all.
- A space with one agent is one row: the space's color mark, the agent's title, the space's name in `dim`, the time and the status mark. When the title matches the space's name, or the agent has no title, the row shows the space's name once and the repo and branch take the `dim` spot. Otherwise the repo and branch are in the `dim` text's tooltip. The row leaves out the program's icon.
- A space with several agents is a heading in 11.5 px medium text, and ends its row with an 11 px chevron (down when open, right when folded). Folded, a status glyph sits before it when one of its agents is blocked or done.
- Under an open space with several agents, one 30 px row per agent, indented 32 px: the program's icon (15 px), the title, the time since its status last changed (`<1m`, `5m`, `3h`, `2d`), and a status mark. An agent's helpers sit under it at 52 px (30 px under a one-agent row), 26 px tall, with tree lines. The tree drops the machine prefix from the title, since the machine header above already names it.
- One row has the `selected` fill. The space's row takes it only when no agent or helper row under it has it: its agents are folded away, or a shell is in front.
- Status marks: a spinning 12 px ring in `working` for working; a 7 px dot in `done` for done; a 7 px ring with a 1.5 px border in `idle` (or `dim`) for idle. Blocked is an 18 px pill with 5 px corners, the `blocked` color at 15% behind 10.5 px semibold `blocked` text: `Needs you` with 6 px padding, or `!` with 4 px.
- On the narrow rail, spaces show as Herdr draws them and agents don't appear.

## How it behaves

- Clicking an agent focuses its pane. On an agent with helpers, clicking its icon or its chevron folds or opens them instead. Clicking a helper focuses its pane, or peeks at it when it has none. Clicking a one-agent row focuses that agent; dragging it and right-clicking it act on the space. Pins have no effect in the tree, so it has no pin button.
- When a second agent starts in a space, its row becomes the heading in the same place, with the same color.
- The chevron on a space folds or opens its agents. Folds are kept across restarts, as is a person's choice to show or fold an agent's helpers. Until they choose, Herdr's Helpers option decides, and a helper that needs you opens the list. A list they folded stays folded, and its count takes the color of its most urgent helper: `blocked` when one needs you.
- An agent seen for the first time takes the core's own `since` time, so one idle for days doesn't read `<1m`.
- Background subagent runs count. Herdr's status reads only the agent's own report, so pi reads done once its turn ends, even while pi-subagents runs keep going. Those runs are the terminal's other OSC 7501 records (`terminals()[i].records`, `subagents/<run>`). A run waiting on you makes the agent blocked. A running one makes an idle or done agent working. The agent row, the heading's needs-you count, and the folded space glyph (in the tree and on the rail) all use this status. Finished runs don't count, since pi-subagents keeps their records.
- The layout option `needs_you` sets the blocked badge: `full` (Needs you, the default) or `short` (!). It shows under Settings > Look > Layout as **Needs you**, and changes apply at once.

## Built from

- Layout: the sidebar-top block's content becomes `{ "mod": "space-tree", "props": { "part": "top" } }`. The spaces block's content becomes `{ "mod": "space-tree", "props": { "part": "tree" } }`, and the agents block is removed from the sidebar lists. For the badge option, add it to the layout's `options`:
  ```json
  "needs_you": {
    "kind": "choice", "label": "Needs you", "description": "How the space tree marks an agent that needs you.", "default": "full",
    "choices": [{ "value": "full", "label": "Needs you" }, { "value": "short", "label": "!" }]
  }
  ```
- `mods/space-tree/` is Herdr 0.1.21's sidebar mod (`sheet-side`) with `agents.js`, `main.js` and `spaces.js` changed; `menus.js` and `sidebar.js` are unchanged. `NOTICE` and `LICENSE` (Apache 2.0) cover the copy.
  - `main.js`: the search field isn't drawn. The `tree` part builds both the space list and the agent list, asks the agent list for rows keyed by space, and draws the heading with the count and the fold-all button.
  - `agents.js`: `rows(t, rail, bySpace)` returns a Map from space id to `{ solo, rows, lit }`, with no headers or pins. `solo` is what a one-agent space's row shows of its agent, `rows` go under the space's row, and `lit` says one of them has the fill. `mark()` reads `layoutOptions().needs_you`. `liveAgents()` is `agents()` with each status raised by its terminal's working or blocked records, and `spaceStatus(space)` is the most urgent of a space's live agents. Rows and `main.js`'s heading counts read `liveAgents()`.
  - `spaces.js`: each space row takes its only agent's title, time and mark, or its agents' rows under it and the fold chevron; folds live in the mod's `localStorage` as `tree.folded`. The folded glyph and the rail glyph use `spaceStatus`.
  - `chevrons-down-up.svg` and `chevrons-up-down.svg` for the fold-all button. Other icons come from the shipped `workspace-chrome` mod.
- `herdr` functions: `agents`, `spaces`, `panes`, `terminals`, `layout`, `layoutOptions`, `shared`, `setShared`, `watchFolder`, and `run` for `pane.focus`, `terminal.peek`, `terminal.pin`, `space.new`, `space.select`, `space.move`, `layout.show`, `layout.hide`, `layout.resize`, `mod.open`, `app.settings` and `app.palette`.
- Programs it runs, as Herdr's own sidebar does: `git rev-parse`, `git symbolic-ref` and `git rev-list` in each space's folder for the branch tail, and `hc machine ls` and `hc label` for machines and pins. It makes no network requests.

## Watch out

- The files are one build for Herdr 0.1.21. A later Herdr may change its sidebar; then build from the shipped `sheet-side` again with the changes above. herdr.garden's `./install.sh space-tree` does this from `tree.patch` and leaves the last working copy when the patch no longer fits.
- One child per space row: the agents must hang inside the space's own element, or the list's scroll-to-active-space index goes wrong.
- Read the helper folds from `localStorage` fresh on each draw. Several copies of the mod share the store, and one must not write over another's click.
- `layoutOptions()` returns only keys the layout declares. Without the `needs_you` option, the badge always reads Needs you.

## Done when

- The sidebar has no search field, in a window or in fullscreen.
- With two agents in one space, the sidebar shows the space once, with both agents under it, and no separate Agents list.
- An agent turning blocked shows the Needs you pill on its row and `1 needs you` in the heading.
- A pi agent that finished its turn with a background subagent still running shows the working ring, and goes back to done or idle when the run finishes.
- With one agent in a space, the sidebar shows one row for both, and clicking it focuses the agent. Starting a second agent there turns the row into a heading with both under it.
- Exactly one row has the `selected` fill.
- Setting Needs you to **!** under Settings > Look > Layout turns that pill into `!` without a reload.
- Clicking a space's chevron hides its agents; with one of them blocked, the folded space shows the blocked glyph. Collapse all folds every space with several agents.
- `herdr-app check mods/space-tree` passes.
