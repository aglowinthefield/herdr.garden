# Petdex pet

An animated pet from [Petdex](https://petdex.dev) sits in the sidebar above its footer and acts out what the selected tab is doing: it runs while an agent works, waits when one needs you, jumps when one finishes, and idles otherwise. Click it to pick another installed pet, resize it, or turn the animation off.

![Boba the otter in four poses, beside the Choose pet dialog](preview.png)

## What you see

- One block in the sidebar, between the lists and the footer. It is as tall as the layout block (52 px of pet plus 4 px of padding by default) and draws no background, border or controls of its own.
- The pet keeps Petdex's 192:208 frame shape and is centred in the block. It shrinks to fit the block's width when the sidebar is narrow.
- The tooltip reads `Choose pet · <state>`, where the state is Idle, Working, Waiting for you or Done.
- Clicking the pet opens a dialog, 352 × 476, titled "Choose pet":
  - A search field ("Search installed pets"), focused on open.
  - **Size**: a logarithmic slider from 32 to 256 px, with S, M, L and XL anchors at 32, 64, 128 and 256, and a number field followed by "px".
  - **Animation**: On and Off.
  - The installed pets, one 32 px row each, by display name. A pet whose name another shares also shows its folder name. The current pet shows "Current" and is listed first.
  - Status lines in place of the list: "Loading pets…", "Switching to <name>…", "No pets installed.", "No matching pets.", or an error.

## How it behaves

- The pose follows the status of the selected tab in the shown space: `working` plays Petdex's Running row, `blocked` plays Waiting, `done` plays Jumping, and `idle` (or no status) plays Idle. A change of status restarts the pose at its first frame.
- Frames advance every 160 ms while the window is visible. With animation off, the pet holds each pose's first frame and changes only with the status.
- In the dialog, typing filters by name and folder name. Up and Down move the highlight, Enter or a click chooses. Choosing the current pet closes the dialog. Choosing another shows "Switching to <name>…", builds its sprite, and closes the dialog; on failure the old pet stays and the error shows.
- The size slider updates its number during a drag and resizes the block on release. Typing a number and pressing Enter (or leaving the field) applies it, clamped to 32 to 256. The anchors apply at once.
- The animation choice is shared by every copy of the mod. A block can default it off with `"props": { "animate": false }`.
- **Choose Petdex pet** in the command palette opens the same dialog.

## Built from

- Layout: one block in the sidebar column, directly before `sidebar-footer`:
  `{ "id": "petdex-pet", "type": "block", "content": { "mod": "petdex-pet" }, "size": { "px": 56 } }`.
- `mods/petdex-pet/`:
  - `mod.json`: `place: none`, title "Petdex pet", an overlay of kind `dialog` (352 × 476), and a palette entry running `mod.open {name: "petdex-pet"}`.
  - `main.js`: the block. It reads `selected.json` from the mod folder with `readTextFile`, rereads it when `watchFolder` reports a change, and draws one frame of `<version>/sprite.png` by placing the whole image inside a clipped viewport. Status comes from `spaces()`; resizing comes from `on_size_change` and `settings().zoom`. Opened as an overlay (`props().overlay`), it draws the picker instead.
  - `picker.js`: the dialog. It finds the pet block in `layout()` and resizes it with `layout.set`. It lists and switches pets by running `python3 import.py` through `exec` (60 s timeout).
  - `import.py`: `--list` prints the installed pets as JSON. Given a pet folder, it builds the sprite with ImageMagick and writes `selected.json`.
- The sprite: four rows (Idle, Running, Waiting, Jumping, from Petdex rows 0, 7, 6 and 4) of six 192 × 208 cells, each cell with an 8 px transparent border, in one PNG under a fresh random folder name. `selected.json` holds `{folder, version, clips: {state: [row, frames]}, gutter}`.
- Programs it runs: `python3` and ImageMagick 7's `magick`. It reads pets from `~/.petdex/pets/` and `$CODEX_HOME/pets/` (else `~/.codex/pets/`), and writes only inside its own folder. It makes no network requests. Install pets with `npx petdex install <slug>`.

## Watch out

- Herdr draws a faint line along an image's edge. Keep the 8 px transparent border around every cell so the viewport never reaches the texture's edge.
- Images are cached by path. Each sprite goes in a new folder, and `selected.json` changes only after every frame is written, so the block never shows half a sprite or an old one. The previous sprite's folder is deleted after the switch.
- Draw every pose from one texture. Separate images per frame make the block flicker while each new frame decodes.
- Petdex sheets are 1536 × 1872 (v1) or 1536 × 2288 (v2), PNG or WebP, at most 20 MiB, named by `spritesheetPath` in `pet.json` (default `spritesheet.webp`, else `spritesheet.png`). Refuse other sizes and paths outside the pet folder.
- The Waiting row has 6 frames and Jumping has 5; a full Petdex row holds 8.
- Some Petdex pets carry flaws in their own art, such as an empty line of pixels in one frame. The mod shows the art as drawn.
- The picker can only resize a pet block that sits directly in a column.
- Tested on macOS with Herdr 0.1.21.

## Done when

- With a pet chosen, the block shows it at 52 px tall, and an agent starting work in the selected tab switches it to the Running row within a frame.
- The pet plays Waiting while the tab's agent needs you and Jumping when it finishes, then Idle once you look.
- Clicking the pet opens "Choose pet", typing narrows the list, and choosing another pet swaps the sprite without a blank frame.
- Dragging the size slider to XL makes the block 260 px tall on release, and Animation Off freezes the pose.
- `herdr-app check mods/petdex-pet` passes.
