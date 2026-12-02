import { View, div, image } from "gpui-kit";
import { checking, props, spaces, window } from "herdr";

const labels = { idle: "Idle", working: "Working", blocked: "Waiting for you", done: "Done" };

export default class PetdexPet extends View {
  init(_props, cx) {
    this.state = "idle";
    this.frame = 0;
    if (checking() || props()?.animate === false) return;
    cx.timer.every(160, (cx) => {
      if (!window()?.visible) return;
      this.frame = (this.frame + 1) % (this.state === "done" ? 5 : 6);
      cx.notify();
    });
  }

  render() {
    const tab = spaces().find((s) => s.active)?.tabs.find((t) => t.active);
    const state = tab?.status ?? "idle";
    if (state !== this.state) {
      this.state = state;
      this.frame = 0;
    }
    return div().size_full().flex().items_center().justify_center()
      .child(div().tooltip(labels[state])
        .child(image(`mods/petdex-pet/${state}-${this.frame}.png`).w(48).h(52)));
  }
}
