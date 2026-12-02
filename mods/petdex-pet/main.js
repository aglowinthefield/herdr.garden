import { View, div, image } from "gpui-kit";
import { appHome, checking, props, readTextFile, run, spaces, watchFolder, window } from "herdr";
import { PetPicker } from "./picker.js";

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
          const next = JSON.parse(await readTextFile(`${dir}/selected.json`) ?? "{}").version;
          if (typeof next === "string" && /^[0-9a-f]{32}$/.test(next) && next !== this.version) {
            this.version = next;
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
    if (options?.animate === false) return;
    cx.timer.every(160, (cx) => {
      if (!window()?.visible) return;
      this.frame = (this.frame + 1) % (this.state === "done" ? 5 : 6);
      cx.notify();
    });
  }

  render() {
    if (this.picker) return this.picker.render();
    const tab = spaces().find((s) => s.active)?.tabs.find((t) => t.active);
    const state = tab?.status ?? "idle";
    if (state !== this.state) {
      this.state = state;
      this.frame = 0;
    }
    return div().size_full().flex().items_center().justify_center()
      .child(div().id("choose-pet").w(48).h(52).cursor_pointer().role("button").accessibility_label("Choose pet")
        .tooltip(`Choose pet · ${labels[state]}`)
        .on_click(() => run("mod.open", { name: "petdex-pet" }))
        .when(Boolean(this.version), (el) => el.child(image(`mods/petdex-pet/${this.version}/${state}-${this.frame}.png`).size_full())));
  }
}
