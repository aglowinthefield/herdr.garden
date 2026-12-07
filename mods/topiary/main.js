// What Topiary is running on every board, and the cards waiting for you, from `topiary running --json`.
// The CLI owns the server address (TOPIARY_URL) and the rules for what counts; this mod only draws them.
import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { checking, exec, nextCommand, notify, panes, spaces, theme, window } from "herdr";
import { GROW } from "./grow.js";
import { arrivals, groups, rows, spaceRepos } from "./running.js";

// Each poll starts a node process and reads every card, so poll only as often as a run's tool changes.
const POLL_MS = 10000;
// More cards than this arriving at once (the first poll after a long sleep) get one toast between them.
const TOASTS = 3;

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
    this.folded = localStorage.getItem("folded") === "1";
    try { this.foldedRepos = new Set(JSON.parse(localStorage.getItem("foldedRepos") ?? "[]")); } catch { this.foldedRepos = new Set(); }
    try { this.known = JSON.parse(localStorage.getItem("waiting") ?? "null"); } catch { this.known = null; }
    if (checking()) return;
    // A toast's click comes back as "open <board> <card>", or "open" for the board's home page.
    cx.spawn(async () => {
      for (;;) {
        const open = (await nextCommand()).match(/^open(?: (.+) (\S+))?$/);
        if (open) this.open(open[2] ? { board: open[1], id: open[2] } : null);
      }
    });
    this.load(cx);
    cx.timer.every(POLL_MS, (cx) => { if (window()?.visible !== false) this.load(cx); });
    // Herdr shows only a GIF's first frame, so the grow mark steps through its sprite sheet here.
    // Every tick redraws the window, so it ticks only while a card is running and the window shows.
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
        const r = await exec("topiary", ["running", "--json"], { timeout: POLL_MS - 1000 });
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
    exec("topiary", row ? ["open", row.id, "--board", row.board] : ["open"]).then(
      (r) => { if (r.code !== 0) throw new Error(r.stderr.trim()); },
    ).catch((e) => notify({ title: "Couldn't open the card", body: String(e?.message ?? e), level: "error" }));
  }

  render() {
    const t = theme();
    const space = spaces().find((s) => s.active);
    const tab = space?.tabs.find((tab) => tab.active)?.id;
    const here = spaceRepos(space, panes().filter((p) => p.tab === tab).map((p) => p.cwd));
    const { running, waiting, queued } = rows(this.view, Date.now(), here);
    this.growing = running.length > 0;

    const header = (label, count, color, extra) => h_flex()
      .px(8).pt(10).h(30).flex_none().gap(6).items_center().text_size(11).font_medium()
      .child(div().text_color(color).child(label))
      .child(div().text_color(t.dim).child(String(count)))
      .when(Boolean(extra), (el) => el.child(extra));

    // The mark sits on the title's line, as in Topiary: centered on two lines it falls in the gap between them.
    const row = (r, mark) => v_flex()
      .id(`tp-${r.id}`).px(8).py(4).flex_none().rounded(8)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip(r.tip)
      .on_click(() => this.open(r))
      .child(h_flex().gap(9).items_center()
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(r.title))
        .child(mark))
      .when(Boolean(r.detail), (el) => el.child(div().truncate().text_size(11).text_color(r.tone === "wrong" ? t.blocked : t.dim).child(r.detail)));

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
    // Red when something broke, green when only your click is left, hollow when it needs your judgement.
    const dot = (tone) => tone === "you"
      ? div().size(7).mx(3).flex_none().rounded(4).border_1().border_color(t.dim)
      : div().size(7).mx(3).flex_none().rounded(4).bg(tone === "ready" ? t.done : t.blocked);

    const chevron = (open) => svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none().text_color(t.dim);
    const fold = div().id("tp-fold").flex_1().flex().justify_end()
      .cursor_pointer().hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => {
        this.folded = !this.folded;
        localStorage.setItem("folded", this.folded ? "1" : "0");
        cx.notify();
      })
      .child(chevron(!this.folded));

    // A repository's header folds its cards; the shown space's says so.
    const group = (g) => {
      const open = !this.foldedRepos.has(g.repo);
      return h_flex().id(`tp-repo-${g.repo}`).px(8).pt(8).h(28).flex_none().gap(6).items_center().text_size(11)
        .cursor_pointer().hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => {
          open ? this.foldedRepos.add(g.repo) : this.foldedRepos.delete(g.repo);
          localStorage.setItem("foldedRepos", JSON.stringify([...this.foldedRepos]));
          cx.notify();
        })
        .child(div().font_medium().text_color(g.here ? t.foreground : t.muted).child(g.repo))
        .child(div().text_color(t.dim).child(String(g.rows.length)))
        .when(g.here, (el) => el.child(div().text_color(t.dim).child("· this space")))
        .child(div().flex_1())
        .child(chevron(open));
    };
    const waited = (r) => h_flex().flex_none().gap(6).items_center()
      .child(div().text_size(11).text_color(t.dim).child(r.waited))
      .child(dot(r.tone));

    const list = [
      header("Running", running.length, t.working),
      ...running.map((r) => row(r, grow(r))),
      header("Needs you", waiting.length, t.blocked, fold),
      ...(this.folded ? [] : groups(waiting).flatMap((g) => [
        group(g),
        ...(this.foldedRepos.has(g.repo) ? [] : g.rows.map((r) => row(r, waited(r)))),
      ])),
    ];

    const status = this.error
      ? `Can't reach Topiary: ${this.error}`
      : !this.view ? "Loading…" : queued ? `${queued} queued to start without you` : null;

    return v_flex()
      .size_full().min_h(0).bg(t.chrome).border_t(1).border_color(t.border).text_size(13)
      .child(h_flex().px(16).h(41).pt(14).pb(5).flex_none().items_center()
        .child(div().text_size(11.5).font_medium().text_color(t.dim).child("Topiary")))
      .child(v_flex().id("tp-list").flex_1().min_h(0).px(8).overflow_y_scrollbar().children(list))
      .when(Boolean(status), (el) => el.child(div().px(16).py(6).flex_none().truncate().text_size(11)
        .text_color(this.error ? t.blocked : t.dim).child(status)));
  }
}
