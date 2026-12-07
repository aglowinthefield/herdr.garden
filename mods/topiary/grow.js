// The grow mark's sprite sheets (grow-light.png, grow-dark.png), drawn by scripts/build-grow.mjs.
// Frames run left to right, top to bottom. `scale` is the 16 px art's size in the sheet; `gutter` is
// transparent padding on each side of a cell. `step` frames every `ms` play at Topiary's 12.5 fps.
export const GROW = { frames: 243, columns: 16, scale: 2, gutter: 2, cell: 36, size: 16, step: 2, ms: 160 };
