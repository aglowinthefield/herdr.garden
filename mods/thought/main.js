// A small box for a thought. Enter starts pi on it in a background tab; "later:" saves it as a Topiary card instead.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, Textarea, TextareaState } from "gpui-base";
import { closeOverlay, exec, focused, notify, props, spaces, theme, window } from "herdr";
import { agentTab, boardFor, cardArgs, isEmpty, later } from "./thought.js";

// On Windows npm installs the CLI as topiary.cmd, and exec finds a .cmd file only by its full name.
const topiary = (args) => exec(window()?.platform === "windows" ? "topiary.cmd" : "topiary", args);

const output = (r) => {
  if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").at(-1) || JSON.parse(r.stdout || "{}").error || `exited ${r.code}`);
  return r.stdout;
};

// The folder being read, and its machine: the focused terminal's, or the space's when no terminal has focus.
function where() {
  const at = focused();
  const space = spaces().find((s) => s.active);
  const terminal = at?.terminal ?? null;
  if (!terminal || !at.cwd) return { folder: space?.folder, machine: space?.machine };
  return { folder: at.cwd, machine: terminal.includes("/") ? terminal.split("/")[0] : null };
}

export default class Thought extends View {
  init() {
    this.at = where();
    this.text = "";
    this.before = "";
    this.sending = false;
    this.error = null;
    this.input = TextareaState.new({ placeholder: "Ask or tell pi something. Start with later: to save a card.", rows: 3 });
    this.input.set_auto_grow(3, 12);
    this.input.on("change", (_e, cx) => {
      this.before = this.text;
      this.text = this.input.value();
      cx.notify();
    });
    // The text area has already put Enter's line break in, so a plain Enter sends the text from before it.
    this.input.on("submit", (e, cx) => { if (!e.shift) this.send(this.before, cx); });
    this.input.focus();
  }

  close() { closeOverlay(props().overlay); }

  send(text, cx) {
    this.input.set_value(text);
    this.input.set_selected_range({ start: text.length, end: text.length });
    this.text = text;
    if (this.sending) return;
    if (isEmpty(text)) return this.close();
    this.sending = true;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const card = later(text);
        if (card) await this.save(card);
        else output(await exec("herdr-app", agentTab(text), { timeout: 60000 }));
        this.close();
      } catch (e) {
        this.error = String(e?.message ?? e);
        this.sending = false;
        this.input.focus();
        cx.notify();
      }
    });
  }

  async save(card) {
    const { folder, machine } = this.at;
    const remote = await exec("git", ["-C", folder ?? ".", "remote", "get-url", "origin"], { on: machine });
    const board = boardFor(JSON.parse(output(await topiary(["boards", "--json"]))), remote.stdout);
    if (!board) throw new Error(`Not saved: ${folder ?? "this folder"} isn't on a Topiary board.`);
    output(await topiary(cardArgs(board, card)));
    notify({ title: "Saved to Triage", body: card.title, level: "success" });
  }

  render() {
    const t = theme();
    const hint = this.sending ? "Sending…" : later(this.text) ? "Enter saves a card" : "Enter starts pi";
    // While it sends, the text is only shown, so nothing typed late is lost when the box closes.
    const box = this.sending ? div().min_h(66).whitespace_normal().text_color(t.muted).child(this.text) : Textarea.new(this.input);
    return v_flex().id("thought").w_full().p(12).gap(8).bg(t.popover).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => { if (e.key === "escape") { this.close(); cx.stop_propagation(); } })
      .child(box.w_full().p(8).rounded(8).border_1().border_color(t.input).bg(t.background))
      .when(Boolean(this.error), (el) => el.child(div().whitespace_normal().text_color(t.blocked).child(this.error)))
      .child(h_flex().justify_between().text_size(11).text_color(t.muted)
        .child(hint).child("Shift+Enter for a new line"));
  }
}
