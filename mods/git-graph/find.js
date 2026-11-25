// The graph's find bar (Cmd-F or Ctrl-F): highlights the loaded commits that
// match and walks them, Enter to the next, Shift-Enter to the previous, Esc closes.
// Older history isn't searched until it's loaded ("Search older" loads a page).
import { div, svg } from "gpui-kit";
import { h_flex, InputState, Input } from "gpui-base";
import { findMatches } from "./git.js";
import { icon } from "./menu.js";

export class Find {
  // Built in the graph's init: an InputState can't be made while rendering.
  constructor(graph) {
    this.graph = graph; this.open = false; this.typing = false;
    // The current match, by hash, so it survives a reload of the history.
    this.at = null;
    this.cache = { commits: null, query: null, list: [], hashes: new Set() };
    this.input = InputState.new({ placeholder: "Find: message, author, hash or branch" });
    this.input.on("change", (_e, cx) => this.jump(0, cx));
    this.input.on("submit", (e, cx) => this.jump(e.shift ? -1 : 1, cx));
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
  }

  matches() {
    const commits = this.graph.commits, query = this.input.value();
    if (this.cache.commits !== commits || this.cache.query !== query) {
      const list = findMatches(commits, query);
      this.cache = { commits, query, list, hashes: new Set(list.map((i) => commits[i].hash)) };
    }
    return this.cache;
  }

  // How a row reads: "current", "match" or null.
  mark(hash) {
    if (!this.open) return null;
    return hash === this.at ? "current" : this.matches().hashes.has(hash) ? "match" : null;
  }

  show(cx) {
    this.open = true;
    this.input.set_selected_range({ start: 0, end: this.input.value().length });
    this.input.focus();
    this.jump(0, cx);
  }

  hide(cx) {
    this.open = false;
    this.input.blur();
    this.graph.handle.focus();
    cx.notify();
  }

  // step 0 keeps the current match while it still matches, else takes the first.
  jump(step, cx) {
    const { list } = this.matches(), commits = this.graph.commits;
    if (!list.length) { this.at = null; cx.notify(); return; }
    const cur = list.findIndex((i) => commits[i].hash === this.at);
    const k = cur < 0 ? (step < 0 ? list.length - 1 : 0) : (cur + step + list.length) % list.length;
    this.at = commits[list[k]].hash;
    this.graph.listScroll.scroll_to_item(list[k], "center");
    cx.notify();
  }

  bar(t) {
    const { list, query } = this.matches(), commits = this.graph.commits, asked = Boolean(query.trim());
    const cur = list.findIndex((i) => commits[i].hash === this.at);
    const status = !asked ? "" : !list.length ? "No results" : cur < 0 ? `${list.length} matches` : `${cur + 1} of ${list.length}`;
    const button = (id, text, tip, action, off) => div().id(id).tooltip(tip).accessibility_label(tip).h(22).min_w(22).px(5).flex_none().flex().items_center().justify_center()
      .rounded(5).text_size(11.5).text_color(off ? t.dim : t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(text);
    return h_flex().h(34).flex_none().px(10).gap(6).items_center().border_b(1).border_color(t.border)
      .child(svg(icon("search")).size(13).flex_none().text_color(t.muted))
      .child(div().id("graph-find-field").flex_1().min_w(0).h(24).px(8).flex().items_center().rounded(6).border_1()
        .border_color(this.typing ? t.accent : t.input).bg(t.background).cursor_text().on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(Input.new(this.input).h_full().text_size(12).text_color(t.foreground)))
      .child(div().flex_none().text_size(11.5).text_color(asked && !list.length ? t.ansi1 : t.muted).child(status))
      .when(asked && this.graph.hasMore, (e) => e.child(button("graph-find-more", this.graph.loading ? "Loading…" : "Search older", "Load older commits to search them too", (_e, cx) => this.graph.loadMore(cx))))
      .child(button("graph-find-prev", "↑", "Previous match (Shift+Enter)", (_e, cx) => this.jump(-1, cx), !list.length))
      .child(button("graph-find-next", "↓", "Next match (Enter)", (_e, cx) => this.jump(1, cx), !list.length))
      .child(button("graph-find-close", "×", "Close (Esc)", (_e, cx) => this.hide(cx)));
  }
}
