import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const shipped = `      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel(e => this.wheel(e))
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(3).overflow_x_scrollbar().track_scroll(this.scroll)
        .on_size_change((_size, cx) => { if (active >= 0) { this.scroll.scroll_to_item(active); cx.notify(); } })
        .children(shown.map(item)))
      .child(button("tab-new", "+", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })))
      .when(enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/files/file.svg")))
      .when(enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
`;

test('installs from the shipped tab bar, refreshes it, and keeps the last working copy on a mismatch', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'tab-plus-test-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const source = join(home, 'mods/tabs/main.js');
  const installed = join(home, 'mods/tab-plus/main.js');
  mkdirSync(join(home, 'mods/tabs'), { recursive: true });
  const install = () => spawnSync(fileURLToPath(new URL('../../install.sh', import.meta.url)), ['tab-plus'], {
    env: { ...process.env, HERDR_APP_HOME: home }, encoding: 'utf8',
  });

  writeFileSync(source, shipped);
  const first = install();
  assert.equal(first.status, 0, first.stderr);
  assert.equal(readFileSync(source, 'utf8'), shipped);
  const initial = readFileSync(installed, 'utf8');
  assert.match(initial, /id\("tab-scroll"\)\.flex_initial\(\).*\.overflow_x_scroll\(\)/);
  assert.match(initial, /button\("tab-new"[^\n]+\n\s*\.child\(div\(\)\.flex_1\(\)\.h_full\(\)\)/);

  writeFileSync(source, '// upstream update\n' + shipped);
  const refresh = install();
  assert.equal(refresh.status, 0, refresh.stderr);
  const updated = readFileSync(installed, 'utf8');
  assert.equal(updated, '// upstream update\n' + initial);

  writeFileSync(source, shipped.replace('overflow_x_scrollbar()', 'custom_scroll()'));
  const mismatch = install();
  assert.equal(mismatch.status, 1, mismatch.stderr);
  assert.match(mismatch.stderr, /does not match this version/);
  assert.equal(readFileSync(installed, 'utf8'), updated);
});
