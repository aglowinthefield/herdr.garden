# Blocked badge

Herdr's Dock icon shows how many agents are waiting for you, so you can see one from another app. The badge clears when none are blocked.

![Herdr's Dock icon with a red badge reading 2](preview.png)

## What you see

- The system's red badge on Herdr's Dock icon, holding the number of blocked agents. No badge when there are none.
- Nothing in the window. The mod runs in a 0 px block at the bottom.

## How it behaves

- It counts every agent with status `blocked` in `agents()`, on every machine Herdr lists, and updates the badge when that count changes. Working, done and idle agents don't count.
- macOS only. Other platforms ignore the badge.

## Built from

- Layout: one block anywhere in the window, such as the bottom row of the work column:
  `{ "type": "block", "content": { "mod": "blocked-badge" }, "size": { "px": 0 } }`. Herdr adds the block to a personal layout by itself; on a shipped layout, clone it first (`layout.clone`).
- `mods/blocked-badge/`:
  - `mod.json`: `{ "place": "bottom", "size": 0 }`.
  - `main.js`: a view whose `render` counts the blocked agents, calls `setBadge(String(count))` or `setBadge(null)` when the text changes, and returns an empty `div`. It skips the work under `checking()`.
- It runs no programs, reads no files and makes no network requests.

## Watch out

- Count in `render`: it runs whenever agents change, so no timer is needed.
- Call `setBadge` only when the text changes, and always once at start: another mod may have set the badge.
- Tested on macOS with Herdr 0.1.21.

## Done when

- With one agent blocked, Herdr's Dock icon shows `1`; with a second, `2`.
- When the last blocked agent moves on, the badge goes away.
- `herdr-app check mods/blocked-badge` passes.
