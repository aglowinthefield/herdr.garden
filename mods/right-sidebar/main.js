// The tab strip of the right sidebar. The layout gives it the stack it switches (`stack`) and the
// panels to switch between (`panels`: id, title and icon path each); scripts/build-layout.mjs writes both from one list.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, props, run, theme } from "herdr";

const FONT = ".AppleSystemUIFont";

const find = (node, id) => {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const hit = find(child, id);
    if (hit) return hit;
  }
};

export default class RightSidebar extends View {
  render() {
    const t = theme();
    const { stack, panels = [] } = props() ?? {};
    const active = find(layout(), stack)?.active;

    // The open panel's tab names itself; the others are icons with a tooltip.
    const tab = (p) => {
      const on = p.id === active;
      return h_flex().id(`rs-${p.id}`).h(28).px(on ? 9 : 7).gap(6).flex_none().items_center().rounded(8)
        .cursor_pointer().tooltip(p.title)
        .text_size(12).font_medium().text_color(on ? t.foreground : t.dim)
        .when(on, (el) => el.bg(t.selected))
        .when(!on, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .on_click(() => run("layout.select", { stack, child: p.id }))
        .child(svg(p.icon).size(14).flex_none().text_color(on ? t.foreground : t.dim))
        .when(on, (el) => el.child(div().child(p.title)));
    };

    return h_flex().size_full().px(8).gap(2).items_center().font_family(FONT).bg(t.chrome).children(panels.map(tab));
  }
}
