// Open pull requests in the GitHub repository of the shown space: yours, those asking for your review, then the rest.
// `git` finds the repository on the space's machine; `gh` on this one asks GitHub, so only this machine needs signing in.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { checking, exec, panes, spaces, theme, window } from "herdr";
import { QUERY, githubRepo, sections, spaceFolder } from "./prs.js";

// Each poll is one GraphQL request; GitHub allows 5,000 an hour.
const POLL_MS = 60000;
// Switching spaces shows the last answer for that repository at once and asks again if it is older than this.
const STALE_MS = 15000;
// How often to look for a space or folder change. It compares two strings and runs nothing unless they differ.
const WATCH_MS = 1000;

const FONT = ".AppleSystemUIFont";

const MARKS = {
  failing: ["mods/pull-requests/circle-x.svg", "blocked"],
  changes: ["mods/pull-requests/message-square-warning.svg", "working"],
  running: ["mods/workspace-chrome/clock.svg", "dim"],
  approved: ["mods/workspace-chrome/circle-check.svg", "done"],
  passed: ["mods/workspace-chrome/check.svg", "done"],
};

const OPEN = { macos: ["open"], linux: ["xdg-open"], windows: ["cmd", "/c", "start", ""] };

// Where the shown space is working: its machine and folder, as one key.
const where = () => {
  const space = spaces().find((s) => s.active);
  const folder = spaceFolder(space, panes());
  return folder ? { key: `${space.machine ?? ""}|${folder}`, machine: space.machine, folder } : null;
};

export default class PullRequests extends View {
  init(_props, cx) {
    // "machine|folder" to "owner/name", or "" when that folder has no GitHub remote.
    this.repos = new Map();
    // "owner/name" to { data, at }.
    this.answers = new Map();
    this.key = null;
    this.slug = null;
    this.error = null;
    this.loading = false;
    this.folded = {
      yours: localStorage.getItem("folded-yours") === "1",
      review: localStorage.getItem("folded-review") === "1",
      others: localStorage.getItem("folded-others") !== "0",
    };
    if (checking()) return;
    this.load(cx, false);
    cx.timer.every(WATCH_MS, (cx) => { if (where()?.key !== this.key) this.load(cx, false); });
    cx.timer.every(POLL_MS, (cx) => { if (window()?.visible !== false) this.load(cx, true); });
  }

  // Finds the shown space's repository, then asks GitHub unless a recent answer is kept (or `fresh` insists).
  load(cx, fresh) {
    if (this.loading) return;
    const at = where();
    this.key = at?.key ?? null;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        if (!at) {
          this.slug = null;
        } else {
          if (!this.repos.has(at.key)) {
            const r = await exec("git", ["-C", at.folder, "remote", "get-url", "origin"], { on: at.machine, timeout: 10000 });
            const repo = r.code === 0 ? githubRepo(r.stdout) : null;
            this.repos.set(at.key, repo ? `${repo.owner}/${repo.name}` : "");
          }
          this.slug = this.repos.get(at.key) || null;
        }
        this.error = null;
        cx.notify();
        const kept = this.slug && this.answers.get(this.slug);
        if (this.slug && (fresh || !kept || Date.now() - kept.at > STALE_MS)) {
          const [owner, name] = this.slug.split("/");
          const r = await exec("gh", ["api", "graphql", "-f", `query=${QUERY}`, "-f", `owner=${owner}`, "-f", `name=${name}`], { timeout: 30000 });
          if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").at(-1) || `gh exited ${r.code}`);
          const answer = JSON.parse(r.stdout);
          if (!answer.data?.repository) throw new Error(answer.errors?.[0]?.message ?? "GitHub returned no repository");
          this.answers.set(this.slug, { data: answer.data, at: Date.now() });
        }
      } catch (e) {
        // Keep the last list up: a dropped connection shouldn't blank the panel.
        this.error = String(e?.message ?? e);
      }
      this.loading = false;
      cx.notify();
    });
  }

  open(url) {
    const [command, ...args] = OPEN[window()?.platform] ?? OPEN.linux;
    exec(command, [...args, url]).catch(() => {});
  }

  render() {
    const t = theme();
    const answer = this.slug ? this.answers.get(this.slug) : null;
    const { yours, review, others, total } = sections(answer?.data, Date.now());

    // The gap above a header is margin, so a foldable header's hover fill stays centred on its label.
    const chevron = (open) => svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none().text_color(t.dim);
    const header = (key, label, count, color) => h_flex()
      .id(`pr-fold-${key}`).px(8).mt(4).h(26).flex_none().gap(6).items_center().text_size(11).font_medium()
      .rounded(8).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => {
        const folded = this.folded[key] = !this.folded[key];
        localStorage.setItem(`folded-${key}`, folded ? "1" : "0");
        cx.notify();
      })
      .child(div().text_color(color).child(label))
      .child(div().text_color(t.muted).child(String(count)))
      .child(div().flex_1().flex().justify_end().child(chevron(!this.folded[key])));

    const mark = (tone) => {
      const [icon, color] = MARKS[tone] ?? [];
      return icon ? svg(icon).size(13).text_color(t[color]) : div().size(9).rounded(5).border_1().border_color(t.dim);
    };

    // Same shape as the Topiary panel's rows: a two-line title, and the number, author and age below.
    const row = (r) => h_flex()
      .id(`pr-${r.id}`).px(8).py(4).gap(8).flex_none().items_start().rounded(8)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip(r.tip)
      .on_click(() => this.open(r.url))
      .child(div().size(16).flex_none().flex().items_center().justify_center().child(mark(r.tone)))
      .child(v_flex().flex_1().min_w(0)
        .child(div().w_full().line_height("16px").max_h(32).overflow_hidden().whitespace_normal()
          .text_color(r.draft ? t.dim : t.foreground).child(r.title))
        .child(div().truncate().text_size(11).line_height("12px").text_color(t.muted).child(r.detail)));

    const section = (key, label, rows, color) => rows.length ? [
      header(key, label, rows.length, color),
      ...(this.folded[key] ? [] : rows.map(row)),
    ] : [];

    const list = answer ? [
      ...section("yours", "Yours", yours, t.foreground),
      ...section("review", "Review requested", review, t.blocked),
      ...section("others", "Others", others, t.foreground),
    ] : [];

    const shown = yours.length + review.length + others.length;
    const status = this.error ? `Can't load pull requests: ${this.error}`
      : !this.key ? "No folder in this space"
      : !this.slug ? (this.repos.has(this.key) ? "Not a GitHub repository" : "Loading…")
      : !answer ? "Loading…"
      : total === 0 ? `No open pull requests in ${this.slug}`
      : total > shown ? `${shown} of ${total} open in ${this.slug}`
      : this.slug;

    return v_flex()
      .size_full().min_h(0).font_family(FONT).bg(t.chrome).border_t(1).border_color(t.border).text_size(13)
      .child(v_flex().id("pr-list").flex_1().min_h(0).px(8).overflow_y_scrollbar().children(list))
      .child(div().px(16).py(6).flex_none().truncate().text_size(11)
        .text_color(this.error ? t.blocked : t.dim).child(status));
  }
}
