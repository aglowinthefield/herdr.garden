import { div } from "gpui-kit";
import { Button, h_flex, v_flex, Input, InputState, ScrollHandle, Slider, SliderIndicator, SliderState, SliderThumb, SliderTrack } from "gpui-base";
import { appHome, closeOverlay, exec, layout, run, setShared, shared, theme } from "herdr";

export const sizeLimits = { min: 32, max: 256, initial: 52, padding: 4 };
const anchors = [["S", sizeLimits.min], ["M", 64], ["L", 128], ["XL", sizeLimits.max]];
const boundedHeight = (height) => Math.max(sizeLimits.min, Math.min(sizeLimits.max, Math.round(height)));

function sidebarPet(node) {
  if (node?.type === "column") {
    const pet = node.children?.find((child) => child.content?.mod === "petdex-pet");
    if (pet) return pet;
  }
  for (const child of node?.children ?? []) {
    const pet = sidebarPet(child);
    if (pet) return pet;
  }
  return null;
}

function choice(t, label, selected, activate) {
  return Button.new(label).selected(selected).h(28).px(8).rounded(6)
    .cursor_pointer().hover((el) => el.bg(t.hover))
    .when(selected, (el) => el.bg(t.hover).font_semibold())
    .on_click(activate).child(label);
}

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
    const px = sidebarPet(layout())?.size?.px;
    this.size = SliderState.new({
      min: sizeLimits.min,
      max: sizeLimits.max,
      step: 1,
      scale: "logarithmic",
      value: px === undefined ? sizeLimits.initial : boundedHeight(px - sizeLimits.padding),
    });
    this.sizeInput = InputState.new({ value: String(this.size.value()) });
    this.sizeInput.on("submit", (_event, cx) => this.applyTypedSize(cx));
    this.sizeInput.on("blur", (_event, cx) => this.applyTypedSize(cx));
    this.size.on("change", (value, cx) => {
      this.sizeInput.set_value(String(value));
      cx.notify();
    });
    this.size.on("release", (value) => this.resize(value));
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

  resize(height) {
    const px = height + sizeLimits.padding;
    const tree = layout();
    const pet = sidebarPet(tree);
    if (!pet || pet.size?.px === px) return;
    pet.size = { px };
    run("layout.set", { layout: tree });
  }

  applyTypedSize(cx) {
    const text = this.sizeInput.value().trim();
    const value = Number(text);
    if (text && Number.isFinite(value) && boundedHeight(value) !== this.size.value()) {
      this.selectSize(boundedHeight(value), cx);
    } else {
      this.sizeInput.set_value(String(this.size.value()));
    }
  }

  selectSize(height, cx) {
    this.size.set_value(height);
    this.sizeInput.set_value(String(height));
    this.resize(height);
    cx.notify();
  }

  sizeControl(t) {
    const value = this.size.value();
    const track = SliderTrack.new(this.size).flex().items_center().h(28).w_full().px(12).child(
      SliderIndicator.new(this.size).relative().w_full().h(4).rounded(2).bg(t.dim)
        .range_style((fill) => fill.rounded(2).bg(t.foreground))
        .child(SliderThumb.new(this.size).size(12).rounded(6).bg(t.foreground).ml(-6).mt(-4)),
    );
    return h_flex().gap(4).items_start()
      .child(div().w(68).h(28).flex().items_center().child("Size"))
      .child(v_flex().flex_1().min_w(0)
        .child(Slider.new(this.size).child(track))
        .child(h_flex().justify_between().children(anchors.map(([label, height]) =>
          choice(t, label, height === value, (_event, cx) => this.selectSize(height, cx))
            .w(24).px(0).tooltip(`${height} px`)))))
      .child(h_flex().h(28).gap(4).items_center()
        .child(div().w(44).h(26).px(5).rounded(5).border_1().border_color(t.border).bg(t.background)
          .child(Input.new(this.sizeInput).size_full()))
        .child(div().child("px")));
  }

  render() {
    const t = theme();
    const pet = sidebarPet(layout());
    const animated = shared("petdex-pet.animate") ?? (pet?.content.props?.animate !== false);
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
      .when(Boolean(pet), (el) => el.child(this.sizeControl(t)))
      .child(h_flex().gap(4).items_center().child(div().w(68).child("Animation"))
        .child(choice(t, "On", animated, () => setShared("petdex-pet.animate", true)))
        .child(choice(t, "Off", !animated, () => setShared("petdex-pet.animate", false))))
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
