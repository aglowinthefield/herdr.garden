// The right sidebar, in three tabs: what a live pi session named Desk says waits for you (desk.js), the cards on every
// Topiary board, and Topiary's loops. Cards and loops come from `topiary running --json`.
// The CLI owns the server address (TOPIARY_URL) and the rules for what counts; this mod only draws them.
import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { checking, exec, home, nextCommand, notify, panes, spaces, terminals, theme, window } from "herdr";
import { deskRows, FILE, findDesks } from "./desk.js";
import { GROW } from "./grow.js";
import { arrivals, displayTitle, loopRows, rows, spaceRepos } from "./running.js";

// Each poll starts a node process and reads every card, so poll only as often as a run's tool changes.
const POLL_MS = 10000;
// More cards than this arriving at once (the first poll after a long sleep) get one toast between them.
const TOASTS = 3;

// On Windows npm installs the CLI as topiary.cmd, and exec finds a .cmd file only by its full name.
const topiary = (args, options) => exec(window()?.platform === "windows" ? "topiary.cmd" : "topiary", args, options);

// The system's UI font (San Francisco on a Mac), so the list reads like the rest of the OS.
const FONT = ".AppleSystemUIFont";

const MARKS = {
  "Failed": ["circle-x", "blocked"],
  "CI failing": ["triangle-alert", "blocked"],
  "Changes requested": ["message-square-warning", "working"],
  "Review stopped": ["hand", "blocked"],
  "Interrupted": ["unplug", "blocked"],
  "PR closed": ["git-pull-request-closed", "blocked"],
  "Accept findings": ["list-checks", "done"],
  "PR ready": ["git-merge", "done"],
  "Agent approved": ["circle-check", "done"],
};

const light = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 128;
};

export default class Topiary extends View {
  init(_props, cx) {
    this.view = null;
    this.error = null;
    this.loading = false;
    this.frame = 0;
    this.growing = false;
    this.desks = new Map(); // each live Desk's last read
    this.asked = new Map(); // when its newest read started
    this.tab = localStorage.getItem("tab") ?? "desk";
    this.folded = {
      waiting: localStorage.getItem("folded") === "1",
      ready: localStorage.getItem("folded-ready") !== "0",
      dependencies: localStorage.getItem("folded-dependencies") !== "0",
      triage: localStorage.getItem("folded-triage") !== "0",
    };
    try { this.known = JSON.parse(localStorage.getItem("waiting") ?? "null"); } catch { this.known = null; }
    if (checking()) return;
    // A toast's click comes back as "open <board> <card>", or "open" for the board's home page.
    cx.spawn(async () => {
      for (;;) {
        const command = await nextCommand();
        const open = command.match(/^open(?: (.+) (\S+))?$/);
        if (open) this.open(open[2] ? { board: open[1], id: open[2] } : null);
      }
    });
    this.load(cx);
    this.loadDesks(cx);
    cx.timer.every(POLL_MS, (cx) => {
      if (window()?.visible === false) return;
      this.load(cx);
      this.loadDesks(cx);
    });
    // Herdr shows only a GIF's first frame, so the grow mark steps through its sprite sheet here.
    // Every tick redraws the window, so it ticks only while a card or loop is running and the window shows.
    cx.timer.every(GROW.ms, (cx) => {
      if (!this.growing || !window()?.visible) return;
      this.frame = (this.frame + GROW.step) % GROW.frames;
      cx.notify();
    });
  }

  load(cx) {
    if (this.loading) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const r = await topiary(["running", "--json"], { timeout: POLL_MS - 1000 });
        if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").at(-1) || `topiary exited ${r.code}`);
        this.view = JSON.parse(r.stdout);
        this.error = null;
        this.announce(rows(this.view, Date.now()).waiting);
      } catch (e) {
        // Keep the last list up: a dropped connection shouldn't blank the sidebar.
        this.error = String(e?.message ?? e);
      }
      this.loading = false;
      cx.notify();
    });
  }

  // Reads each live Desk's list over the connection Herdr already holds to its machine. Unlike the cards, a failed read
  // replaces the last one: you may have answered an old item already.
  loadDesks(cx) {
    for (const { machine, terminal } of findDesks(terminals())) {
      const key = `${machine}/${terminal}`, at = Date.now();
      this.asked.set(key, at);
      cx.spawn(async (cx) => {
        let read;
        try {
          const r = await exec("head", ["-c", "65536", FILE], { on: machine, cwd: machine ? undefined : home(), timeout: POLL_MS - 1000 });
          read = r.code === 0 ? { text: r.stdout } : { error: r.stderr.trim().split("\n").at(-1) || `head exited ${r.code}` };
        } catch (e) {
          read = { error: String(e?.message ?? e).replace(/^`herdr\.exec`: /, "") };
        }
        // A read held up by sleep can end after a newer one started, or after its Desk closed.
        if (this.asked.get(key) !== at) return;
        this.desks.set(key, { ...read, at });
        cx.notify();
      });
    }
  }

  // Toasts each card that has come to need you since the last poll.
  announce(waiting) {
    const fresh = arrivals(this.known, waiting);
    this.known = waiting.map((r) => r.id);
    localStorage.setItem("waiting", JSON.stringify(this.known));
    if (fresh.length > TOASTS) {
      notify({ title: `${fresh.length} Topiary cards need you`, action: { name: "topiary.open" } });
      return;
    }
    for (const r of fresh) {
      notify({ title: r.title, body: [r.repo, r.detail].join(" · "), action: { name: `topiary.open ${r.board} ${r.id}` } });
    }
  }

  open(row) {
    topiary(row ? ["open", row.id, "--board", row.board] : ["open"]).then(
      (r) => { if (r.code !== 0) throw new Error(r.stderr.trim()); },
    ).catch((e) => notify({ title: "Couldn't open the card", body: String(e?.message ?? e), level: "error" }));
  }

  render() {
    const t = theme();
    const space = spaces().find((s) => s.active);
    const tab = space?.tabs.find((tab) => tab.active)?.id;
    const here = spaceRepos(space, panes().filter((p) => p.tab === tab).map((p) => p.cwd));
    const { running, waiting, ready, triage, queued } = rows(this.view, Date.now(), here);

    // The gap above a header is margin, so a foldable header's hover fill stays centred on its label.
    const header = (label, count, color) => h_flex()
      .px(8).mt(4).h(26).flex_none().gap(6).items_center().text_size(11).font_medium()
      .child(div().text_color(color).child(label))
      .child(div().text_color(t.muted).child(String(count)));

    // The title can use two full-width lines, or all it needs in Desk's list, where it can end in a deadline. The repo sits below, except in Desk's list, where an icon at the end says what the item asks; the tooltip keeps the full title and status.
    const row = (section, r, mark) => h_flex()
      .id(`tp-${section}-${r.id}`).px(8).py(4).gap(8).flex_none().items_start().rounded(8)
      .when(Boolean(r.board), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => this.open(r)))
      .tooltip(r.tip)
      .child(div().size(16).flex_none().flex().items_center().justify_center().child(mark))
      .child(v_flex().flex_1().min_w(0)
        .child(div().w_full().line_height("16px").whitespace_normal().when(section !== "desk", (el) => el.max_h(32).overflow_hidden())
          .text_color(t.foreground).child(displayTitle(r.title)))
        .when(Boolean(r.repo), (el) => el.child(div().truncate().text_size(11).line_height("12px").text_color(t.muted).child(r.repo))))
      .when(Boolean(r.icon), (el) => el.child(div().h(16).flex_none().flex().items_center().child(svg(r.icon).size(12).text_color(t.muted))));

    // Topiary's grow mark, drawn by scripts/build-grow.mjs, in the palette that suits the sidebar.
    // A GROW.size window onto the sheet, scaled down so one art pixel is one layout pixel.
    // Each card starts at its own frame, from its id, so the marks don't grow in step and stay put when the list reorders.
    const grow = (r) => {
      const k = 1 / GROW.scale;
      const { cell, gutter, columns } = GROW;
      const at = (this.frame + [...r.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)) % GROW.frames;
      return div().size(GROW.size).flex_none().relative().overflow_hidden()
        .child(image(`mods/topiary/grow-${light(t.chrome) ? "light" : "dark"}.png`)
          .absolute().w(columns * cell * k).h(columns * cell * k)
          .left(-((at % columns) * cell + gutter) * k)
          .top(-(Math.floor(at / columns) * cell + gutter) * k));
    };
    // A shape for each way a card can be stuck, so a glance says which. Red is broken, yellow is a reviewer waiting on edits, blue is only your click left.
    // An unlisted broken step gets the cross, an unlisted one needing only your click a check, and one needing your judgement a ring.
    const mark = ({ label, tone }) => {
      const [icon, color] = MARKS[label] ?? (tone === "wrong" ? ["circle-x", "blocked"] : [tone === "ready" ? "check" : null, "done"]);
      if (!icon) return div().size(9).rounded(5).border_1().border_color(t.dim);
      return svg(icon === "check" ? "mods/workspace-chrome/check.svg" : `mods/topiary/${icon}.svg`).size(13).text_color(t[color]);
    };

    const chevron = (open) => svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none().text_color(t.dim);
    const foldHeader = (key, label, count, color) => header(label, count, color).id(`tp-fold-${key}`)
      .rounded(8).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => {
        const folded = this.folded[key] = !this.folded[key];
        localStorage.setItem(key === "waiting" ? "folded" : `folded-${key}`, folded ? "1" : "0");
        cx.notify();
      })
      .child(div().flex_1().flex().justify_end().child(chevron(!this.folded[key])));
    const section = (key, label, cards, color, drawMark) => cards ? [
      foldHeader(key, label, cards.length, color)
        .when(key === "dependencies", (el) => el.pl(32).mt(2).h(24)),
      ...(this.folded[key] ? [] : cards.map((r) => row(key, r, drawMark(r)))),
    ] : [];
    const laneMark = (r) => r.blocked
      ? svg("mods/workspace-chrome/clock.svg").size(13).text_color(t.dim)
      : mark(r);

    // A loop that needs nothing gets the dim clock. A failed one gets a failed card's cross, an outage the plug, a missed run the triangle.
    // One that is running grows like a running card.
    const loopMark = (r) => {
      if (r.running) return grow(r);
      if (r.tone === "quiet") return laneMark({ blocked: true });
      return mark({ label: { failed: "Failed", down: "Interrupted", missed: "CI failing" }[r.kind], tone: r.tone });
    };
    // Unlike the cards, loops go when Topiary can't be reached: an old "finished" would pass for a healthy loop.
    const loops = this.error ? null : loopRows(this.view);
    this.growing = this.tab === "topiary" ? running.length > 0 : Boolean(this.tab === "loops" && loops?.rows.some((r) => r.running));

    const noted = (note) => div().px(8).py(6).flex_none().whitespace_normal().text_size(11).line_height("14px").text_color(t.muted).child(note);
    // The number is what you answer with, so it takes the mark's place.
    const number = (r) => div().text_size(11).text_color(t.muted).child(r.id);
    const live = findDesks(terminals());
    // A new Desk can open in the terminal of one that closed, and must not start with its list.
    for (const key of this.asked.keys()) {
      if (live.some(({ machine, terminal }) => key === `${machine}/${terminal}`)) continue;
      this.asked.delete(key);
      this.desks.delete(key);
    }
    const desks = live.map(({ machine, terminal }) => {
      const key = `${machine}/${terminal}`;
      return { key, machine, ...deskRows({ terminal }, this.desks.get(key), Date.now()) };
    });
    // Each Desk's rows sit under its own id, since two Desks can both have an item 1.
    const deskList = () => !desks.length ? [noted("No Desk is open")] : desks.map((d) => v_flex().id(`tp-desk-${d.key}`).flex_none()
      .when(desks.length > 1, (el) => el.child(noted(`Desk on ${d.machine ?? "this computer"}`)))
      .children(d.note ? [noted(d.note)] : d.rows.flatMap((r, i) => [
        ...(r.group && r.group !== d.rows[i - 1]?.group ? [header(r.group, d.rows.filter((o) => o.group === r.group).length, t.foreground)] : []),
        row("desk", r, number(r)),
      ])));

    const cardList = () => [
      header("Running", running.length, t.working),
      ...running.map((r) => row("running", r, grow(r))),
      ...section("waiting", "Needs you", waiting, t.blocked, mark),
      ...(ready ? [foldHeader("ready", "Ready", ready.available.length + ready.blocked.length, t.foreground)] : []),
      ...(ready && !this.folded.ready ? [
        ...ready.available.map((r) => row("ready", r, laneMark(r))),
        ...section("dependencies", "Waiting on dependencies", ready.blocked.length ? ready.blocked : null, t.muted, laneMark),
      ] : []),
      ...section("triage", "Triage", triage, t.foreground, laneMark),
    ];

    const loopList = () => loops ? [...(loops.note ? [noted(loops.note)] : []), ...loops.rows.map((r) => row("loops", r, loopMark(r)))]
      : this.view && !this.error ? [noted("Topiary's server lists no loops")] : [];

    // Every tab shows an icon, the open one its name too, and a count of what waits for you there, or ! when Topiary or its loops can't be
    // read, so a closed tab can't hide a broken loop or a lost connection.
    const tabButton = (id, name, icon, count, color) => h_flex().id(`tp-tab-${id}`).h(28).px(9).gap(5).flex_none().items_center().rounded(8)
      .cursor_pointer().text_size(12).font_medium()
      .when(id === this.tab, (el) => el.bg(t.selected).text_color(t.foreground))
      .when(id !== this.tab, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .on_click((_e, cx) => {
        localStorage.setItem("tab", this.tab = id);
        cx.notify();
      })
      .child(svg(`mods/topiary/${icon}.svg`).size(14).flex_none().text_color(id === this.tab ? t.foreground : t.muted))
      .when(id === this.tab, (el) => el.child(name))
      .when(id !== this.tab, (el) => el.tooltip(name))
      .when(Boolean(count), (el) => el.child(div().text_size(11).text_color(color).child(String(count))));
    const tabs = h_flex().h(36).px(8).gap(2).flex_none().items_center().children([
      tabButton("desk", "Desk", "inbox", desks.reduce((n, d) => n + d.rows.length, 0), t.muted),
      tabButton("topiary", "Topiary", "sprout", this.error ? "!" : waiting.length, t.blocked),
      tabButton("loops", "Loops", "repeat", this.error ? "!" : loops?.badge, t.blocked),
    ]);
    const list = { desk: deskList, topiary: cardList, loops: loopList }[this.tab]();

    const status = this.tab === "desk" ? null : this.error
      ? `Can't reach Topiary: ${this.error}`
      : !this.view ? "Loading…" : queued && this.tab === "topiary" ? `${queued} queued to start without you` : null;

    return v_flex()
      .size_full().min_h(0).font_family(FONT).bg(t.chrome).text_size(13)
      .child(tabs)
      .child(v_flex().id(`tp-list-${this.tab}`).border_t(1).border_color(t.border).flex_1().min_h(0).px(8).overflow_y_scrollbar().children(list))
      .when(Boolean(status), (el) => el.child(div().px(16).py(6).flex_none().truncate().text_size(11)
        .text_color(this.error ? t.blocked : t.dim).child(status)));
  }
}
