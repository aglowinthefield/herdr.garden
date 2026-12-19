// Builds the Garden layout from Herdr's shipped `main` layout plus this repo's blocks:
// the Petdex pet above the sidebar footer, the right sidebar (a tab strip over its panels), and the 0 px
// blocks for tab-names and blocked-badge. With space-tree installed, the spaces block shows
// each space's agents under it, the agents block goes, and a Needs you option can shorten that
// badge to !. Run again after a Herdr update
// to follow upstream.
//   node scripts/build-layout.mjs <home> <name>
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// The right sidebar's tabs, in order. Each is a mod that fills the panel, with the icon its tab draws.
// Add a panel here (and install its mod) to give the sidebar another tab.
const PANELS = [
  { id: "topiary", title: "Topiary", icon: "mods/topiary/list-checks.svg" },
  { id: "pull-requests", title: "Pull requests", icon: "mods/pull-requests/git-pull-request.svg" },
];

const find = (node, id) => {
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = find(child, id);
    if (hit) return hit;
  }
};

export function buildLayout(main, version, { spaceTree = false } = {}) {
  const layout = structuredClone(main);
  const need = (id) => find(layout, id) ?? (() => { throw new Error(`Herdr's main layout has no "${id}" block; its structure changed`); })();
  const block = (id, mod, size) => ({ id, type: "block", content: { mod }, size: { px: size } });

  const sidebar = need("sidebar").children;
  sidebar.splice(sidebar.findIndex((c) => c.id === "sidebar-footer"), 0, block("petdex-pet", "petdex-pet", 132));

  const root = need("root").children;
  root.splice(root.findIndex((c) => c.id === "work") + 1, 0, {
    id: "right-sidebar", type: "column", size: { px: 279 }, min: 200, max: 480, background: "chrome",
    children: [
      { id: "right-sidebar-tabs", type: "block", size: { px: 36 }, content: { mod: "right-sidebar", props: { stack: "right-sidebar-body", panels: PANELS } } },
      {
        id: "right-sidebar-body", type: "stack", active: PANELS[0].id,
        children: PANELS.map(({ id }) => ({ id, type: "block", content: { mod: id } })),
      },
    ],
  });

  if (spaceTree) {
    need("spaces").content = { mod: "space-tree", props: { part: "tree" } };
    const lists = need("sidebar-lists");
    need("agents");
    lists.children = lists.children.filter((c) => c.id !== "agents");
    layout.options = {
      ...layout.options,
      needs_you: {
        kind: "choice", label: "Needs you", description: "How the space tree marks an agent that needs you.", default: "full",
        choices: [{ value: "full", label: "Needs you" }, { value: "short", label: "!" }],
      },
    };
  }

  need("work-bottom").children.push(block("tab-names", "tab-names", 0), block("blocked-badge", "blocked-badge", 0));

  layout.title = "Garden";
  layout.cloned_from = { name: "main", ...(version && { version }) };
  return layout;
}

// fileURLToPath, not URL.pathname: on Windows the pathname is /C:/... and never matches argv.
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [home, name] = process.argv.slice(2);
  let version;
  try { version = execFileSync("herdr-app", ["--version"], { encoding: "utf8" }).trim().split(" ").pop(); } catch {}
  const main = JSON.parse(readFileSync(join(home, "layouts/main.json"), "utf8"));
  const spaceTree = existsSync(join(home, "mods/space-tree/mod.json"));
  const file = join(home, "layouts", `${name}.json`);
  const out = JSON.stringify(buildLayout(main, version, { spaceTree }), null, 2) + "\n";
  // Unchanged, leave it alone: Herdr reloads the layout on every write.
  if (!existsSync(file) || readFileSync(file, "utf8") !== out) writeFileSync(file, out);
}
