import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// Each file's hunks from tree.patch, as the shipped sidebar (old side) and the tree (new side).
function sides() {
  const patch = readFileSync(new URL('./tree.patch', import.meta.url), 'utf8');
  const files = {};
  let file;
  for (const line of patch.split('\n')) {
    if (line.startsWith('+++ ')) { file = files[line.slice(4).trim()] = { old: [], new: [] }; continue; }
    if (!file || line.startsWith('--- ')) continue;
    // A hunk at a file's first line must stay there: patch matches it only at the start.
    if (line.startsWith('@@')) { if (file.old.length) { file.old.push('// between hunks'); file.new.push('// between hunks'); } continue; }
    const body = line.slice(1);
    if (line[0] === ' ' || line[0] === '-') file.old.push(body);
    if (line[0] === ' ' || line[0] === '+') file.new.push(body);
  }
  return Object.fromEntries(Object.entries(files).map(([name, f]) => [name, { old: f.old.join('\n') + '\n', new: f.new.join('\n') + '\n' }]));
}

test('the gallery copy holds every change in tree.patch', (t) => {
  const copy = mkdtempSync(join(tmpdir(), 'space-tree-copy-'));
  t.after(() => rmSync(copy, { recursive: true, force: true }));
  for (const name of Object.keys(sides())) {
    writeFileSync(join(copy, name), readFileSync(new URL(`./mods/space-tree/${name}`, import.meta.url)));
  }
  const undo = spawnSync('patch', ['-R', '--dry-run', '-fs', '-F', '0', '-p0', '-i', fileURLToPath(new URL('./tree.patch', import.meta.url))], { cwd: copy, encoding: 'utf8' });
  assert.equal(undo.status, 0, `rebuild mods/space-tree from tree.patch: ${undo.stdout}${undo.stderr}`);
});

test('builds the tree from the shipped sidebar and keeps the last working copy on a mismatch', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'space-tree-test-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const source = join(home, 'mods/sheet-side');
  const dest = join(home, 'mods/space-tree');
  mkdirSync(source, { recursive: true });
  const install = () => spawnSync(fileURLToPath(new URL('../install.sh', import.meta.url)), ['space-tree'], {
    env: { ...process.env, HERDR_APP_HOME: home }, encoding: 'utf8',
  });

  const files = sides();
  assert.deepEqual(Object.keys(files).sort(), ['agents.js', 'main.js', 'spaces.js']);
  for (const [name, f] of Object.entries(files)) writeFileSync(join(source, name), f.old);
  writeFileSync(join(source, 'menus.js'), '// menus\n');

  const first = install();
  assert.equal(first.status, 0, first.stderr);
  for (const [name, f] of Object.entries(files)) {
    assert.equal(readFileSync(join(source, name), 'utf8'), f.old, `${name} in sheet-side is untouched`);
    assert.equal(readFileSync(join(dest, name), 'utf8'), f.new, `${name} is patched`);
  }
  assert.equal(readFileSync(join(dest, 'menus.js'), 'utf8'), '// menus\n');
  assert.match(readFileSync(join(dest, 'mod.json'), 'utf8'), /"Space tree"/);
  for (const icon of ['chevrons-down-up.svg', 'chevrons-up-down.svg']) assert.match(readFileSync(join(dest, icon), 'utf8'), /<svg/);

  writeFileSync(join(source, 'main.js'), files['main.js'].old.replace('this.part === "agents"', 'this.part === "list"'));
  const mismatch = install();
  assert.equal(mismatch.status, 1, mismatch.stderr);
  assert.match(mismatch.stderr, /does not match this version/);
  assert.equal(readFileSync(join(dest, 'main.js'), 'utf8'), files['main.js'].new);
});
