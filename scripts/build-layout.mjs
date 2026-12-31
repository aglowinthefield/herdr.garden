// Builds the Garden layout from Herdr's shipped `main` layout plus this repo's blocks:
// the Petdex pet above the sidebar footer, the right sidebar (the topiary mod), and the 0 px
// blocks for tab-names and blocked-badge. With space-tree installed, the spaces block shows
// each space's agents under it, the agents block goes, and a Needs you option can shorten that
// badge to !. Off macOS the right sidebar sits under the tab bar, not beside it. Run again after
// a Herdr update to follow upstream.
//   node scripts/build-layout.mjs <home> <name>
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const find = (node, id) => {
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = find(child, id);
    if (hit) return hit;
  }
};

export function buildLayout(main, version, { spaceTree = false, platform = process.platform } = {}) {
  const layout = structuredClone(main);
  const need = (id) => find(layout, id) ?? (() => { throw new Error(`Herdr's main layout has no "${id}" block; its structure changed`); })();
  const block = (id, mod, size) => ({ id, type: "block", content: { mod }, size: { px: size } });

  const sidebar = need("sidebar").children;
  sidebar.splice(sidebar.findIndex((c) => c.id === "sidebar-footer"), 0, block("petdex-pet", "petdex-pet", 132));

  const right = {
    id: "right-sidebar", type: "block", content: { mod: "topiary" }, size: { px: 279 }, min: 240, max: 480, background: "chrome",
  };
  if (platform === "darwin") {
    const root = need("root").children;
    root.splice(root.indexOf(need("work")) + 1, 0, right);
  } else {
    // The tab bar draws the window buttons at its end and moves the window, so it keeps the top right corner.
    // work-body can't be resized, so the sidebar gets a row of its own around it.
    const work = need("work").children, body = need("work-body");
    work[work.indexOf(body)] = { id: "work-row", type: "row", children: [body, right] };
  }

  if (spaceTree) {
    // The space tree draws the top strip too, without Herdr's search field.
    need("sidebar-top").content = { mod: "space-tree", props: { part: "top" } };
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
