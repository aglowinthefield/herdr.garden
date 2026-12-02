import { div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, ScrollHandle } from "gpui-base";
import { appHome, closeOverlay, exec, theme } from "herdr";

async function petCommand(arg) {
  const mod = `${appHome()}/mods/petdex-pet`;
  const result = await exec("python3", [`${mod}/import.py`, arg, mod], { timeout: 60_000 });
  if (result.code !== 0) throw new Error(result.stderr.trim().replace(/^Petdex pet: /, "").split("\n")[0].slice(0, 160));
  return result.stdout;
}

export class PetPicker {
  constructor(cx, overlay) {
    this.overlay = overlay;
    this.view = { phase: "loading" };
    this.at = 0;
    this.scroll = ScrollHandle.new();
    this.focus = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Search installed pets" });
    this.input.on("change", (_e, cx) => {
      this.at = 0;
      this.scroll.scroll_to_item(0);
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.choose(this.results()[this.at], cx));
    this.input.focus();
    cx.spawn(async (cx) => {
      try {
        const { selected, pets } = JSON.parse(await petCommand("--list"));
        pets.sort((a, b) => Number(b.folder === selected) - Number(a.folder === selected));
        const counts = new Map();
        for (const { name } of pets) counts.set(name, (counts.get(name) ?? 0) + 1);
        this.view = { phase: "ready", selected, pets, counts };
      } catch {
        this.view = { phase: "error", error: "Couldn't read installed pets." };
      }
      cx.notify();
    });
  }

  results() {
    const query = this.input.value().trim().toLowerCase();
    return (this.view.pets ?? []).filter(({ name, slug }) => `${name} ${slug}`.toLowerCase().includes(query));
  }

  choose(pet, cx) {
    const ready = this.view;
    if (!pet || ready.phase !== "ready") return;
    if (pet.folder === ready.selected) {
      closeOverlay(this.overlay);
      return;
    }
    this.view = { ...ready, phase: "switching", name: pet.name, error: null };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await petCommand(pet.folder);
        closeOverlay(this.overlay);
      } catch (error) {
        this.view = { ...ready, error: error.message || "Couldn't switch pets." };
        cx.notify();
      }
    });
  }

  render() {
    const t = theme();
    const view = this.view;
    const pets = this.results();
    const message = view.error ?? (view.phase === "loading" ? "Loading pets…" :
      view.phase === "switching" ? `Switching to ${view.name}…` :
      !view.pets.length ? "No pets installed." : !pets.length ? "No matching pets." : null);
    return v_flex().id("pet-picker").track_focus(this.focus).size_full().p(16).gap(8)
      .bg(t.popover).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => {
        const direction = e.key === "down" ? 1 : e.key === "up" ? -1 : 0;
        if (!direction || !pets.length || view.phase !== "ready") return;
        this.at = Math.max(0, Math.min(pets.length - 1, this.at + direction));
        this.scroll.scroll_to_item(this.at);
        cx.stop_propagation();
        cx.notify();
      })
      .child(div().font_semibold().text_size(15).child("Choose pet"))
      .child(div().h(34).flex_none().px(8).rounded(6).border_1().border_color(t.border).bg(t.background)
        .child(Input.new(this.input).size_full()))
      .when(Boolean(message), (el) => el.child(div().child(message)))
      .child(v_flex().id("pet-options").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll)
        .children(pets.map((pet, index) => h_flex().id(pet.folder).h(32).flex_none().px(8).gap(8).items_center()
          .rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
          .when(index === this.at, (el) => el.bg(t.hover))
          .on_click((_e, cx) => this.choose(pet, cx))
          .child(div().flex_1().truncate().child(pet.name))
          .when(view.counts?.get(pet.name) > 1, (el) => el.child(div().text_size(11).child(pet.slug)))
          .when(pet.folder === view.selected, (el) => el.child(div().text_size(11).child("Current"))))));
  }
}
