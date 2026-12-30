# herdr.garden

Customizations for the [Herdr](https://herdr.dev) desktop app. Each one installs on its own:

- [Layout](#layout): Herdr's own layout with these mods added.
- [Themes](#themes): 11 terminal colour themes.
- [Tab names](#tab-names): names tabs after what runs in them.
- [Blocked badge](#blocked-badge): shows how many agents are blocked on the Dock icon.
- [Tab plus](#tab-plus): puts the new-tab button next to the last tab.
- [Space tree](#space-tree): puts spaces and their agents in one sidebar list.
- [Petdex pet](#petdex-pet): animates a Petdex pet in the sidebar.
- [Right sidebar](#right-sidebar): a tab strip that switches between panels on the right.
- [Topiary](#topiary): lists what Topiary is running and the cards waiting for you.
- [Pull requests](#pull-requests): lists the open pull requests in the current space's repository.
- [Send a thought](#send-a-thought): a key that hands an idea to pi, or to Topiary, while you keep reading.

```sh
git clone https://github.com/aglowinthefield/herdr.garden
cd herdr.garden
./install.sh themes
```

The install script copies files into `~/.config/herdr-app`, or into `$HERDR_APP_HOME` when it is set. Herdr picks the files up while it runs, so you don't need to restart it.

## Layout

Herdr replaces its shipped layouts on every start, so the mods below can't live in them, and a copy made with `layout.clone` stays on the version you cloned. This builds a personal layout called Garden from the installed Herdr layout and adds the Petdex pet above the sidebar footer, the [right sidebar](#right-sidebar), and the blocks for tab names and the blocked badge:

```sh
./install.sh layout garden
```

Pick it from Herdr's layout switcher. After a Herdr update, run it again to follow the new layout. It overwrites that layout's file, so make your own edits in a separate clone. If Herdr's layout no longer has a block the script adds beside, it stops and changes nothing. Install the mods you want first; a block for a mod you haven't installed shows nothing. Herdr's layout already keeps **+** next to the last tab, so you don't need [Tab plus](#tab-plus) with it. With [Space tree](#space-tree) installed, the layout shows it in place of the spaces and agents lists.

On macOS, the rebuild can happen on its own. Run this from a checkout you keep, because the job runs `install.sh` from there:

```sh
./install.sh autosync garden
```

A launchd job then rebuilds the layout, and Space tree if it's installed, whenever Herdr replaces its own layout. It writes only the files that changed, so Herdr doesn't reload anything when nothing did. If a rebuild fails, you get a notification, and the log is in `~/Library/Logs/herdr-garden-sync.log`. To stop it, run `launchctl bootout gui/$(id -u)/garden.herdr.sync` and delete `~/Library/LaunchAgents/garden.herdr.sync.plist`.

## Themes

Terminal colour themes. After you install them, choose one in the theme picker in Herdr's settings. Herdr works out the sidebar and panel colours from each theme's terminal colours.

<table>
<tr><td align="center"><img src="previews/catppuccin-latte.svg" width="400" alt="catppuccin-latte preview"><br><code>catppuccin-latte</code></td><td align="center"><img src="previews/catppuccin-mocha.svg" width="400" alt="catppuccin-mocha preview"><br><code>catppuccin-mocha</code></td></tr>
<tr><td align="center"><img src="previews/dracula.svg" width="400" alt="dracula preview"><br><code>dracula</code></td><td align="center"><img src="previews/everforest-dark.svg" width="400" alt="everforest-dark preview"><br><code>everforest-dark</code></td></tr>
<tr><td align="center"><img src="previews/gruvbox-dark.svg" width="400" alt="gruvbox-dark preview"><br><code>gruvbox-dark</code></td><td align="center"><img src="previews/kanagawa.svg" width="400" alt="kanagawa preview"><br><code>kanagawa</code></td></tr>
<tr><td align="center"><img src="previews/nord.svg" width="400" alt="nord preview"><br><code>nord</code></td><td align="center"><img src="previews/rose-pine.svg" width="400" alt="rose-pine preview"><br><code>rose-pine</code></td></tr>
<tr><td align="center"><img src="previews/rose-pine-dawn.svg" width="400" alt="rose-pine-dawn preview"><br><code>rose-pine-dawn</code></td><td align="center"><img src="previews/solarized-light.svg" width="400" alt="solarized-light preview"><br><code>solarized-light</code></td></tr>
<tr><td align="center"><img src="previews/tokyo-night.svg" width="400" alt="tokyo-night preview"><br><code>tokyo-night</code></td></tr>
</table>

To install only some themes, name them:

```sh
./install.sh themes nord tokyo-night
```

To follow the system's light or dark mode, set a pair in `~/.config/herdr-app/settings.json`:

```json
"theme": { "light": "catppuccin-latte", "dark": "catppuccin-mocha" }
```

### Where the colours come from

`scripts/build-themes.py` converts the Ghostty files from a pinned commit of [iTerm2-Color-Schemes](https://github.com/mbadolato/iTerm2-Color-Schemes) (MIT) and draws the previews. Each theme belongs to its original authors.

Herdr keeps selected text in its own colour, so a theme whose selection colour is meant for inverted text would hide it. For those themes (Catppuccin, Kanagawa, and Nord) the script uses the theme's own darker selection colour instead.

| File | Source theme |
|---|---|
| `catppuccin-latte` | Catppuccin Latte |
| `catppuccin-mocha` | Catppuccin Mocha |
| `dracula` | Dracula |
| `everforest-dark` | Everforest Dark Med |
| `gruvbox-dark` | Gruvbox Dark |
| `kanagawa` | Kanagawa Wave |
| `nord` | Nord |
| `rose-pine` | Rose Pine |
| `rose-pine-dawn` | Rose Pine Dawn |
| `solarized-light` | iTerm2 Solarized Light |
| `tokyo-night` | TokyoNight |

To add a theme, add a line to `THEMES` in the script and run it:

```sh
scripts/build-themes.py
```

## Tab names

A mod that names each tab after what runs in it, and updates the name as that changes:

- An agent's task, from its terminal title. pi shows its session name there and Claude Code shows its task.
- A program's title, such as `main.rs` for Neovim, or the program's name.
- A shell's folder, when it differs from the space's folder.

<img src="previews/tab-names.png" width="555" alt="Herdr's tab bar with tabs named Fix checkout redirect, main.rs, web, and Approve schema migration">

Otherwise the tab keeps Herdr's automatic name, its position. A name has to hold for 4 seconds before the tab changes, so short-lived titles don't flicker.

Tabs you name yourself stay as you named them. To hand a tab back, rename it to an empty name.

```sh
./install.sh tab-names
```

The mod has no view. It runs in a 0 px block at the bottom of the window. Herdr adds that block by itself only to a personal layout, not to the shipped Herdr, Terminals or Herdr 98 layouts. If you use a shipped layout, clone it first, then install:

```sh
herdr-app do layout.clone --name main --as mine
```

Or add the block to a layout file yourself:

```json
{ "type": "block", "content": { "mod": "tab-names" }, "size": { "px": 0 } }
```

To see what it would do without renaming anything, give the block `"props": { "dry_run": true }`. It then writes its choices to the shared value `tab-names.preview`, in `~/.config/herdr-app/shared.json`.

The naming rules are in `tab-names/mods/tab-names/naming.js`. Run their tests with `node --test tab-names/*.test.js`.

It's also in the [Herdr gallery](https://herdr.dev/mods). To add it from there, tell your agent in Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/aglowinthefield/herdr.garden/tree/main/tab-names
```

[`tab-names/RECIPE.md`](tab-names/RECIPE.md) describes the mod in full.

## Blocked badge

A mod that puts the number of blocked agents on Herdr's Dock icon, so you can see an agent waiting for you from another app. The badge clears when none are blocked. macOS only; other platforms ignore it.

<img src="previews/blocked-badge.png" width="61" alt="Herdr's Dock icon with a red badge reading 1">

```sh
./install.sh blocked-badge
```

Like tab names, it has no view and runs in a 0 px block. Herdr adds the block to a personal layout by itself; on a shipped layout, clone it first (see [Tab names](#tab-names)).

It's also in the [Herdr gallery](https://herdr.dev/mods). To add it from there, tell your agent in Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/aglowinthefield/herdr.garden/tree/main/blocked-badge
```

[`blocked-badge/RECIPE.md`](blocked-badge/RECIPE.md) describes the mod in full.

## Tab plus

Moves the **+** button from the far edge of the tab bar to just after the last tab. When tabs overflow, the strip still scrolls, but no longer draws a scrollbar.

<img src="previews/tab-plus.png" width="330" alt="Herdr tab bar with the new-tab button immediately after the Checkout and Tests tabs">

```sh
./install.sh tab-plus
```

In your personal layout, change the tabs block's `content.mod` from `tabs` to `tab-plus`. If you're using the shipped Herdr layout, [clone it first](#tab-names). Set it back to `tabs` to undo the change.

The installer builds a separate copy from the tab bar in your installed Herdr app. Run it again after a Herdr update. If the patch no longer fits, it leaves your last installed copy in place.

## Space tree

Herdr's sidebar lists spaces, then agents grouped by space, so every space with an agent is named twice. Space tree makes it one list: each machine, then its work. A space with one agent is a single row: the agent's title, with the space's name beside it in grey. A space with several agents is a heading with the agents under it. The heading counts the agents that need you. A pi agent whose background subagents are still running shows as working, or as needing you when one of them asks a question. A space with several agents folds them with the chevron at the end of its row, and while folded, a dot there says one of them needs you or has finished. The button beside **+** collapses or expands them all. To mark an agent that needs you with **!** instead of **Needs you**, set Needs you to **!** under Settings → Look → Layout.

<img src="space-tree/preview.png" width="600" alt="The space tree with the Needs you badge and with the short ! badge">

```sh
./install.sh space-tree
./install.sh layout garden
```

Like [Tab plus](#tab-plus), the installer builds its copy from the sidebar in your installed Herdr app, so run both commands again after a Herdr update, or let [autosync](#layout) do it. If the patch no longer fits, it leaves your last installed copy in place. To edit a layout by hand instead, set the spaces block's content to `{ "mod": "space-tree", "props": { "part": "tree" } }` and remove the agents block. To undo, run `./install.sh layout garden` after deleting `mods/space-tree` from Herdr's folder.

It's also in the [Herdr gallery](https://herdr.dev/mods). To add it from there, tell your agent in Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/aglowinthefield/herdr.garden/tree/main/space-tree
```

The gallery copy is one build for Herdr 0.1.21; on a later Herdr, the installer above follows your version. [`space-tree/RECIPE.md`](space-tree/RECIPE.md) describes the mod in full, including the layout option.

## Petdex pet

A [Petdex](https://petdex.dev) pet that runs while the selected tab works, waits when it needs you, jumps when it's done, and idles otherwise.

<img src="petdex-pet/preview.png?v=3" width="600" alt="Frieren in her idle, working, waiting and done poses, beside the Choose pet dialog with its search, size and animation controls">

Install a pet from Petdex first, then give the installer the folder containing its `pet.json`. The importer needs Python 3 and ImageMagick 7.

```sh
npx petdex install boba
./install.sh petdex-pet ~/.petdex/pets/boba
```

It's also in the [Herdr gallery](https://herdr.dev/mods). To add it from there, tell your agent in Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/aglowinthefield/herdr.garden/tree/main/petdex-pet
```

Then click the pet block, or run **Choose Petdex pet**, to pick a pet. [`petdex-pet/RECIPE.md`](petdex-pet/RECIPE.md) describes the mod in full.

To switch pets, click the pet in the sidebar or run **Choose Petdex pet** from Herdr's command palette. Search by name, then click a result or use the arrow keys and Enter. Herdr remembers your choice.

The picker finds pets in `~/.petdex/pets/` and `~/.codex/pets/` (or `$CODEX_HOME/pets/`). The importer reads standard 1536×1872 and 1536×2288 PNG or WebP sheets. To start with a pet stored elsewhere, pass its folder to the installer.

In a [personal layout](#tab-names), add this block to the sidebar's `children`, just before `sidebar-footer`:

```json
{ "id": "petdex-pet", "type": "block", "content": { "mod": "petdex-pet" }, "size": { "px": 56 } }
```

Drag the **Size** slider or type a height from 32 to 256 pixels and press Enter. The **S**, **M**, **L**, and **XL** anchors jump to 32, 64, 128, and 256 pixels. Turn **Animation** off to change poses only when the tab status changes. Remove the layout block to hide the pet.

## Right sidebar

A column on the right with a tab strip along its top. Each tab shows one panel: the open tab shows its name, the others show their icon. The Garden layout has two: [Topiary](#topiary) and [Pull requests](#pull-requests). Herdr remembers the open tab.

```sh
./install.sh right-sidebar
./install.sh topiary
./install.sh pull-requests
./install.sh layout garden
```

The panels are the `PANELS` list at the top of `scripts/build-layout.mjs`. A panel is a mod, named by its `id`, with a title and the path of its tab icon. To add one, install its mod, add a line to the list, and run `./install.sh layout garden` again.

To show or hide the sidebar, run **Toggle right sidebar** from the command palette, or bind a key in the `global` section of `keys.json`. On macOS:

```json
"cmd-alt-b": "layout.toggle:right-sidebar"
```

On Windows and Linux, Ctrl+Alt is AltGr on many keyboards, so use another chord:

```json
"ctrl-shift-r": "layout.toggle:right-sidebar"
```

## Topiary

The sidebar shows what [Topiary](https://github.com/aglowinthefield/topiary) is running across all boards, then the cards that need you, most urgent first. Cards at the same step sort by repository, then longest waiting. Hover for the full title, issue reference, and status. Click to open the card in the browser. Topiary sends a toast when a card comes to need you.

Expand **Ready** or **Triage** to see cards for your current repository first. Ready cards with unfinished dependencies stay folded under **Waiting on dependencies** until you expand them. The sidebar runs `topiary running --json` every 10 seconds while the window is visible. Topiary servers that omit Ready and Triage from the response show only Running and Needs you.

Below the cards, **Loops** lists the recurring agent jobs Topiary knows about. Each row says when the job last finished and when it runs next, or how long it has been running, or that it failed, missed its run, or has answers waiting for you. A job that is new, switched off or healthy stays grey, and a running one has the growing mark of a running card. The section shows only when Topiary's server lists loops, which you turn on [there](https://github.com/aglowinthefield/topiary/blob/main/docs/server.md#loops). If Topiary can't be reached, it goes.

Above the cards, **Desk** lists what a [pi](https://pi.dev) session named `Desk` says is waiting for you: each item's number, its title, and an icon: a question mark for a decision, an empty box for something to do. Herdr finds the session on any of your machines by the title pi gives its terminal, and reads `~/.local/state/desk/items.json` there with `head` every 10 seconds while the window is visible, so the session has to keep that file current:

```json
{ "terminal": "t9", "written": "2026-12-02T20:50:00Z", "items": [{ "id": "1a", "kind": "decision", "priority": "now", "title": "Keep both export formats?" }] }
```

`terminal` is the session's `$HC_TERMINAL_ID`, and `kind` is `decision` or `do`. `priority` is `now`, `next` or `whenever`: items show in those groups, sorted by number in each, and an item without one comes first. A new session should delete the file first, in case it starts in the same terminal as the last one. If the file can't be read, is over 12 hours old or came from another terminal, the section says so and shows no items. Without a live Desk, it isn't there.

It needs the `topiary` command on your `PATH`, set up to reach your server (`TOPIARY_URL`).

```sh
./install.sh topiary
```

Add it to the [right sidebar](#right-sidebar) as a panel.

`scripts/build-grow.mjs` draws the grow mark's sprite sheets from a port of Topiary's `src/grow.tsx`, in its light and dark colours.

## Pull requests

The panel lists the open pull requests in the GitHub repository of the space you're looking at: yours first, then the ones asking for your review or your team's, then everyone else's (folded until you open them). Each row's mark shows failing checks, requested changes, running checks, an approval, or passing checks, in that order of precedence. Drafts show dimmed. Click a row to open it in the browser.

It runs `git remote get-url origin` in the space's folder, on the space's machine, then asks GitHub through `gh` on this machine, so only this machine needs `gh auth login`. It asks once a minute while the window is visible, with one GraphQL request (one point of GitHub's hourly 5,000) for up to 50 pull requests, and again when you switch to a repository it last asked about more than 15 seconds ago.

```sh
./install.sh pull-requests
```

Add it to the [right sidebar](#right-sidebar) as a panel.

## Send a thought

A small text box over whatever you're reading. Type a thought and press Enter: [pi](https://pi.dev) starts on it in a new tab, in the folder of the pane you're in and on that pane's machine, and you stay where you are. The tab belongs to Herdr, so it keeps running after the box closes. Shift+Enter adds a line. Escape, or Enter in an empty box, does nothing.

Start the thought with `later:` to save it as a [Topiary](https://github.com/aglowinthefield/topiary) card instead. The card goes to Triage, where nothing starts it, on the board whose repository has the same `origin` remote as the folder. If there's no such board, or Topiary can't be reached, the box says so and keeps your text.

```sh
./install.sh thought
```

Then bind a key in the `global` section of `~/.config/herdr-app/keys.json`. On macOS:

```json
"cmd-i": "mod.open:thought"
```

On Windows and Linux, use `ctrl-shift-i`. Herdr picks the key up when you save the file. **Send a thought** in the command palette opens the same box.

It needs `herdr-app` on your `PATH`, `pi` on each machine you start thoughts on, and for `later:`, the `topiary` command on this machine.

## License

MIT. The colour palettes belong to their authors.
