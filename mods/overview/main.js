// Every agent in every space, grouped by what it needs from you. Click one to go to its terminal.
import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, checking, run, theme, window } from "herdr";

const FONT = ".AppleSystemUIFont";
// Ages only move on the minute, so redraw about that often.
const TICK_MS = 30000;

const SECTIONS = [
  { status: "blocked", label: "Needs you", color: "blocked" },
  { status: "done", label: "Finished", color: "done" },
  { status: "working", label: "Working", color: "working" },
  { status: "idle", label: "Idle", color: "muted" },
];

// A terminal's title leads with a status glyph (and sometimes "[ ! ]"); drop it, as the agents list does.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// "<1m", "40m", "5h", "3d", as the agents list says it.
function age(ms) {
  const minutes = Math.floor(ms / 60000);
  if (!(minutes >= 0)) return "";
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`;
}

export default class Overview extends View {
  init(_props, cx) {
    this.idleOpen = localStorage.getItem("idle-open") === "1";
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => { if (window()?.visible !== false) cx.notify(); });
  }

  render() {
    const t = theme();
    const now = Date.now();
    const all = agents();

    const header = (s, count) => h_flex().px(8).pt(10).h(30).flex_none().gap(6).items_center().text_size(11).font_medium()
      .child(div().text_color(t[s.color]).child(s.label))
      .child(div().text_color(t.muted).child(String(count)));

    const row = (a) => h_flex().id(`ov-${a.pane}`).px(8).py(4).gap(8).flex_none().items_start().rounded(8)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip(a.title)
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .child(div().size(16).flex_none().flex().items_center().justify_center()
        .when(Boolean(a.program?.icon), (el) => el.child(a.program.tint
          ? svg(a.program.icon).size(14).text_color(t.muted)
          : image(a.program.icon).size(14))))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().line_height("16px").text_color(t.foreground).child(a.pane_name || clean(a.title) || a.tab_name))
        .child(div().truncate().text_size(11).line_height("12px").text_color(t.muted).child([a.space_name, a.program.name].join(" · "))))
      .child(div().flex_none().text_size(11.5).text_color(t.dim).child(a.since ? age(now - a.since) : ""));

    const list = SECTIONS.flatMap((s) => {
      const rows = all.filter((a) => a.status === s.status).sort((a, b) => b.seq - a.seq);
      if (!rows.length) return [];
      if (s.status !== "idle") return [header(s, rows.length), ...rows.map(row)];
      return [
        header(s, rows.length).id("ov-idle").rounded(8).cursor_pointer().hover((st) => st.bg(t.hover))
          .on_click((_e, cx) => {
            this.idleOpen = !this.idleOpen;
            localStorage.setItem("idle-open", this.idleOpen ? "1" : "0");
            cx.notify();
          })
          .child(div().flex_1().flex().justify_end()
            .child(svg(`mods/workspace-chrome/chevron-${this.idleOpen ? "down" : "right"}.svg`).size(11).flex_none().text_color(t.dim))),
        ...(this.idleOpen ? rows.map(row) : []),
      ];
    });

    return v_flex().size_full().min_h(0).font_family(FONT).bg(t.chrome).border_t(1).border_color(t.border).text_size(13)
      .child(v_flex().id("ov-list").flex_1().min_h(0).px(8).overflow_y_scrollbar().children(list))
      .when(!all.length, (el) => el.child(div().px(16).py(10).text_size(12).text_color(t.dim).child("No agents running.")));
  }
}
