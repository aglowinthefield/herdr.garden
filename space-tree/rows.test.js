import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

// The mod's real list code on stand-ins for Herdr's modules. An element records its calls.
const ui = `
  const el = (kind) => {
    const calls = [];
    const self = new Proxy({ kind, calls }, { get: (o, k) => k in o ? o[k] : k === 'then' ? undefined : (...args) => {
      if (k === 'when') { if (args[0]) args[1](self); } else calls.push([k, ...args]);
      return self;
    } });
    return self;
  };
  export const div = () => el('div'), svg = (name) => el(name), image = (name) => el(name), h_flex = () => el('h'), v_flex = () => el('v');
`;
const app = `
  const w = globalThis.herdrFake;
  export const agents = () => w.agents, terminals = () => w.terminals, spaces = () => w.spaces, focused = () => w.focused;
  export const panes = () => [], machines = () => [], shared = () => undefined, layoutOptions = () => w.options ?? {}, window = () => null;
  export const run = (...args) => w.ran.push(args), checking = () => true;
  export const hc = () => {}, exec = () => {}, setShared = () => {}, setAgentOrder = () => {}, openOverlay = () => {}, watchFolder = () => {};
`;
const url = (source) => `data:text/javascript,${encodeURIComponent(source)}`;
registerHooks({
  resolve: (name, context, next) => name === 'herdr' ? { url: url(app), shortCircuit: true }
    : name.startsWith('gpui-') ? { url: url(ui), shortCircuit: true } : next(name, context),
});

const store = new Map();
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } });
const fake = globalThis.herdrFake = {};
const { AgentList } = await import('./mods/space-tree/agents.js');
const { SpaceList } = await import('./mods/space-tree/spaces.js');

const agent = (space, name, more) => ({
  address: name, pane: `pane-${name}`, space, space_name: space, tab: `tab-${name}`, title: name, status: 'idle', since: 0, seq: 0, focused: false, pinned: false, ...more,
});

// The list as { id, lit, text } rows, top to bottom. `spaces`: id -> { agents, active, name }.
function draw(spaces, { helpers = [], folded = [], focused = null, choices = {}, options = {} } = {}) {
  store.clear();
  store.set('helpers.folded', JSON.stringify(choices));
  fake.options = options;
  store.set('tree.folded', JSON.stringify(folded));
  fake.ran = [];
  fake.focused = { agent: focused };
  fake.agents = Object.values(spaces).flatMap((s) => s.agents ?? []);
  fake.terminals = helpers.map((h) => ({ state: 'live', status: 'idle', name: h.address, ...h }));
  fake.spaces = Object.entries(spaces).map(([id, s]) => ({
    id, name: s.name ?? id, active: Boolean(s.active), tabs: (s.agents ?? []).map((a) => ({ id: a.tab, name: a.address, named: true })),
  }));
  const list = new SpaceList({}, false);
  list.agentRows = new AgentList({}, false).rows({ blocked: 'red' }, false, true);
  const rows = [], text = (el) => el.calls.filter(([k]) => k === 'child' || k === 'children').flatMap(([, c]) => [c].flat())
    .flatMap((c) => typeof c === 'string' ? [c] : c?.calls ? text(c) : []);
  const visit = (el) => {
    const id = el.calls.find(([k]) => k === 'id')?.[1];
    if (/^(space|agent|helper)-/.test(id)) rows.push({ id, el, lit: el.calls.some(([k]) => k === 'bg'), text: text(el) });
    else for (const [k, c] of el.calls) if (k === 'child' || k === 'children') [c].flat().forEach((c) => c?.calls && visit(c));
  };
  // bg(t.selected) is the only fill a row itself has.
  list.rows({}, false, fake.spaces).forEach(visit);
  return rows;
}
const ids = (rows) => rows.map((r) => r.id);
const lit = (rows) => rows.filter((r) => r.lit).map((r) => r.id);
const click = (row) => {
  const handler = (name) => row.el.calls.find(([k, button]) => k === name && button === 'left')[2];
  handler('on_mouse_down')({}, {});
  handler('on_mouse_up')({}, { notify() {} });
  return fake.ran;
};

test("a space's only agent shares its row, titled by the work, and a click focuses it", () => {
  const rows = draw({ silk: { active: true, agents: [agent('silk', 'Fix login', { focused: true })] } });
  assert.deepEqual(ids(rows), ['space-silk']);
  assert.deepEqual(lit(rows), ['space-silk']);
  assert.deepEqual(rows[0].text.slice(0, 2), ['Fix login', 'silk']);
  assert.deepEqual(click(rows[0]), [['pane.focus', { pane: 'pane-Fix login' }]]);
});

test('an agent named like its space, or not named at all, shows the space name once', () => {
  for (const name of ['desk', '1']) {
    const [row] = draw({ Desk: { agents: [agent('Desk', name)] } });
    assert.equal(row.text.filter((s) => s.toLowerCase() === 'desk').length, 1, name);
    assert.ok(!row.text.includes('1'), name);
  }
});

test('a pinned agent keeps its own title and its place in the tree', () => {
  const rows = draw({ silk: { agents: [agent('silk', 'Secure admin', { pinned: true })] } });
  assert.deepEqual(rows[0].text.slice(0, 2), ['Secure admin', 'silk']);
});

test('several agents hang under their space, and only the focused one is lit', () => {
  const two = { silk: { active: true, agents: [agent('silk', 'a', { focused: true }), agent('silk', 'b')] }, empty: {} };
  const rows = draw(two);
  assert.deepEqual(ids(rows), ['space-silk', 'agent-a', 'agent-b', 'space-empty']);
  assert.deepEqual(lit(rows), ['agent-a']);
  assert.deepEqual(click(rows[0]), [['space.select', { id: 'silk' }]]);
});

test('the space is lit when no row under it can be: agents folded away, or a shell in front', () => {
  const agents = [agent('silk', 'a', { focused: true }), agent('silk', 'b')];
  const folded = draw({ silk: { active: true, agents } }, { folded: ['silk'] });
  assert.deepEqual(ids(folded), ['space-silk']);
  assert.deepEqual(lit(folded), ['space-silk']);
  const shell = draw({ silk: { active: true, agents: agents.map((a) => ({ ...a, focused: false })) } });
  assert.deepEqual(lit(shell), ['space-silk']);
});

test("helpers stay under a shared row, even one folded back when it had several agents", () => {
  const rows = draw({ silk: { active: true, agents: [agent('silk', 'lead')] } },
    { helpers: [{ address: 'kid', parent: 'lead' }], folded: ['silk'], focused: 'kid' });
  assert.deepEqual(ids(rows), ['space-silk', 'helper-lead-kid']);
  assert.deepEqual(lit(rows), ['helper-lead-kid']);
});

// The chevron that folds an agent's helpers, wherever it sits in the drawn rows.
const helperFold = (el) => el.calls.some(([k, id]) => k === 'id' && /^helper-fold-/.test(id)) ? el
  : el.calls.filter(([k]) => k === 'child' || k === 'children').flatMap(([, c]) => [c].flat()).filter((c) => c?.calls).map(helperFold).find(Boolean);

// Both halves of a click must stop at the chevron, or the row under it acts too.
const press = (fold) => {
  let stopped = 0;
  const cx = { stop_propagation() { stopped += 1; }, notify() {} };
  fold.calls.find(([k, button]) => k === 'on_mouse_down' && button === 'left')[2]({}, cx);
  fold.calls.find(([k]) => k === 'on_click')[1]({}, cx);
  assert.equal(stopped, 2);
};

test('helpers fold on a click even while one needs you, and the folded count says so', () => {
  for (const agents of [[agent('silk', 'lead')], [agent('silk', 'lead'), agent('silk', 'other')]]) {
    const at = (rows) => helperFold(rows.find((r) => r.id === (agents.length > 1 ? 'agent-lead' : 'space-silk')).el);
    const show = (choices, options) => draw({ silk: { agents } }, { choices, options, helpers: [
      { address: 'k1', parent: 'lead' }, { address: 'k2', parent: 'lead', status: 'blocked' },
    ] });
    const shown = (rows) => ids(rows).filter((id) => id.startsWith('helper-')).length;

    // Untouched, a helper that needs you opens the list, whatever the layout's option.
    const open = show({}, { helpers: 'folded' });
    assert.equal(shown(open), 2);
    press(at(open));
    const choices = JSON.parse(store.get('helpers.folded'));
    assert.deepEqual(choices, { lead: true });

    const folded = show(choices);
    assert.equal(shown(folded), 0);
    const fold = at(folded);
    assert.ok(fold.calls.some(([k, v]) => k === 'text_color' && v === 'red'));
    assert.ok(fold.calls.some(([k, v]) => k === 'child' && v === '2'));
    press(at(folded));
    assert.deepEqual(JSON.parse(store.get('helpers.folded')), { lead: false });
  }
});

test("the layout's option folds quiet helpers until the person chooses", () => {
  const shown = (choices, helpers) => draw({ silk: { agents: [agent('silk', 'lead')] } }, { choices, options: { helpers }, helpers: [{ address: 'k1', parent: 'lead' }] }).length - 1;
  assert.equal(shown({}, 'folded'), 0);
  assert.equal(shown({ lead: false }, 'folded'), 1);
  assert.equal(shown({}, 'shown'), 1);
  assert.equal(shown({ lead: true }, 'shown'), 0);
});

test('a subagent shows its task, not the run id it is named by', () => {
  const sub = { parent: 'a', name: 'pi-e0a_1a38f51d', labels: { 'pi-subagents.agent': 'pi-e0a_1a38f51d' } };
  const rows = draw({ one: { agents: [agent('one', 'a')] } }, { helpers: [
    { ...sub, address: 'k1', title: 'π - Check login - silk-remix' }, { ...sub, address: 'k2', title: 'π - silk-remix' }, { parent: 'a', address: 'k3', name: 'review' },
  ] });
  assert.deepEqual(rows.filter((r) => r.id.startsWith('helper-')).map((r) => r.text[0]).sort(), ['Check login', 'Subagent', 'review']);
});
