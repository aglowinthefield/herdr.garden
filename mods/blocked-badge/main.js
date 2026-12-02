// Puts the number of blocked agents on the Dock icon, so you see it from other apps.
import { View, div } from "gpui-kit";
import { agents, checking, setBadge } from "herdr";

export default class BlockedBadge extends View {
  init() {
    // The badge doesn't outlive the app, and another mod may have set it: always set it once.
    this.shown = undefined;
  }

  // render runs whenever agents change, so it's the one place to count them.
  render() {
    if (!checking()) {
      const blocked = agents().filter((a) => a.status === "blocked").length;
      const text = blocked ? String(blocked) : null;
      if (text !== this.shown) { this.shown = text; setBadge(text); }
    }
    return div();
  }
}
