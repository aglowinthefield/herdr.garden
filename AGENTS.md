# Herdr garden

- Treat `DESIGN.md` as the source of truth for visual decisions. Load the `house-style` skill for UI work. Lint design changes with `npx -y -p @google/design.md designmd lint DESIGN.md`.
- Run `node --test mods/*/*.test.js */*.test.js` from the repo root (Node.js, Python 3, and ImageMagick 7). Validate desktop mods with `herdr-app check <folder>`.
- A mod listed in the Herdr gallery (herdr.dev/mods) lives in `<name>/mods/<name>/`, beside its `RECIPE.md` and `preview.png`. Keep the recipe true to the files when you change the mod; `~/.config/herdr-app/AGENTS.md` says what a recipe holds.
- `space-tree/tree.patch` is the source of Space tree; `space-tree/mods/space-tree/` is one build of it for the gallery. After changing the patch, rebuild that folder from Herdr's shipped `sheet-side` and the patch; `space-tree/install.test.js` fails until they match.
