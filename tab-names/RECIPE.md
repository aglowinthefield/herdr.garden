# Tab names

Each tab takes the name of what runs in it and follows it as that changes: an agent's task, a program's title, or a shell's folder. Tabs you name yourself stay as you named them.

![A tab bar with tabs named Fix checkout redirect, main.rs, web and Approve schema migration](preview.png)

## What you see

- Nothing of its own. The mod runs in a 0 px block at the bottom of the window and only renames tabs, so the names show in whatever tab bar the layout has.
- A tab's name comes from the pane that says most about it: a blocked agent first, then a working one, then a done or idle agent, then a program that isn't a shell, then the focused pane.
  - An agent: its task from the terminal title. pi's `π - <session> - <folder>` gives the session name, and Claude Code's title gives its task. Leading spinners and status symbols are dropped. An agent that hasn't named a task leaves Herdr's automatic name.
  - A program: its title with the folder and editor suffix taken off (`main.rs` from `main.rs (~/c/app) - NVIM`), else the program's name.
  - A shell: its folder's name, when that differs from the space's name. A shell in the space's own folder keeps the automatic name.
- Agent names stop at 22 characters and others at 28, cut at a word boundary with `…`.

## How it behaves

- Every 2 seconds it works out each tab's name. A new name has to come out the same on two checks in a row before the tab is renamed, so short-lived titles don't flicker.
- A tab someone renames by hand is theirs: the mod leaves it alone. Renaming it to an empty name hands it back, and the mod names it again.
- When nothing in a tab gives a name any more, a name the mod set goes back to Herdr's automatic one.
- Tabs on a machine that can't be reached are retried on the next check. The mod forgets closed tabs only when every machine's tabs are known.
- With `"props": { "dry_run": true }` on its block, it renames nothing and writes what it would do to the shared value `tab-names.preview`.

## Built from

- Layout: one block anywhere in the window, such as the bottom row of the work column:
  `{ "type": "block", "content": { "mod": "tab-names" }, "size": { "px": 0 } }`. Herdr adds the block to a personal layout by itself; on a shipped layout, clone it first (`layout.clone`).
- `mods/tab-names/`:
  - `mod.json`: `{ "place": "bottom", "size": 0 }`.
  - `main.js`: a view that draws an empty `div`, ticks with `cx.timer.every(2000)`, reads `spaces()`, `panes()` and `machines()`, and renames with `run("tab.rename", { id, name })`. The names it set are kept in the mod's `localStorage` as `mine`, keyed by tab id. Skips all work under `checking()`.
  - `naming.js`: the rules, with no Herdr imports: `taskFromTitle`, `truncate`, `mainPane`, `nameForTab` and `decide`.
- It runs no programs, reads no files and makes no network requests.

## Watch out

- Read the block's props with `props()`. `init`'s first argument is null for layout blocks.
- Tell a person's name from the mod's own by comparing `tab.named` and `tab.name` with the name the mod last set; Herdr doesn't say who named a tab.
- `setShared` redraws every mod, so the dry run writes only when its preview changed.
- Tested on macOS with Herdr 0.1.21.

## Done when

- A pi session named "Fix checkout redirect" in a tab renames that tab to `Fix checkout redirect` within 4 seconds.
- Neovim on `main.rs` names its tab `main.rs`, and a shell in a subfolder `web` names its tab `web`.
- Renaming a tab by hand keeps that name while its agent changes task; renaming it to an empty name hands it back.
- `herdr-app check mods/tab-names` passes, and the herdr.garden tests in `naming.test.js` pass with `node --test`.
