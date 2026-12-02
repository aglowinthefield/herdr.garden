import { View, div, image } from "gpui-kit";
import { appHome, checking, props, readTextFile, run, settings, shared, spaces, watchFolder, window } from "herdr";
import { PetPicker, sizeLimits } from "./picker.js";

const labels = { idle: "Idle", working: "Working", blocked: "Waiting for you", done: "Done" };

export default class PetdexPet extends View {
  init(_props, cx) {
    this.state = "idle";
    this.frame = 0;
    const options = props();
    if (checking()) return;
    if (options?.overlay) {
      this.picker = new PetPicker(cx, options.overlay);
      return;
    }
    const dir = `${appHome()}/mods/petdex-pet`;
    cx.spawn(async (cx) => {
      for (;;) {
        const watch = watchFolder(dir);
        try {
          const next = JSON.parse(await readTextFile(`${dir}/selected.json`) ?? "{}");
          if (typeof next.version === "string" && /^[0-9a-f]{32}$/.test(next.version) && next.version !== this.sprite?.version) {
            this.sprite = next;
            this.frame = 0;
            cx.notify();
          }
          if (!(await watch).length) return;
        } catch {
          watch.cancel();
          return;
        }
      }
    });
    this.animateByDefault = options?.animate !== false;
    cx.timer.every(160, (cx) => {
      const clip = this.sprite?.clips?.[this.state];
      if (!clip || !window()?.visible || !this.animated()) return;
      this.frame = (this.frame + 1) % clip[1];
      cx.notify();
    });
  }

  animated() {
    return shared("petdex-pet.animate") ?? this.animateByDefault;
  }

  render() {
    if (this.picker) return this.picker.render();
    const tab = spaces().find((s) => s.active)?.tabs.find((t) => t.active);
    const state = tab?.status ?? "idle";
    if (state !== this.state) {
      this.state = state;
      this.frame = 0;
    }
    const height = this.height ?? sizeLimits.initial;
    const width = height * 192 / 208;
    const frame = this.animated() ? this.frame : 0;
    const clip = this.sprite?.clips?.[state];
    // The viewport shows one frame's 192×208 art; the gutter keeps the
    // texture's edges outside it.
    const gutter = this.sprite?.gutter ?? 0;
    const scale = height / 208;
    const picture = () => image(`mods/petdex-pet/${this.sprite.version}/sprite.png`)
      .absolute().w(6 * (192 + 2 * gutter) * scale).h(4 * (208 + 2 * gutter) * scale)
      .left(-(frame * (192 + 2 * gutter) + gutter) * scale)
      .top(-(clip[0] * (208 + 2 * gutter) + gutter) * scale);

    return div().id("petdex-slot").size_full().flex().items_center().justify_center()
      .on_size_change((size, cx) => {
        const zoom = settings().zoom ?? 1;
        const height = Math.max(0, Math.min(sizeLimits.max, size.height / zoom - sizeLimits.padding, size.width / zoom * 208 / 192));
        if (this.height === height) return;
        this.height = height;
        cx.notify();
      })
      .child(div().id("choose-pet").w(width).h(height).relative().overflow_hidden()
        .cursor_pointer().role("button").accessibility_label("Choose pet")
        .tooltip(`Choose pet · ${labels[state]}`)
        .on_click(() => run("mod.open", { name: "petdex-pet" }))
        .when(Boolean(clip), (el) => el.child(picture())));
  }
}
