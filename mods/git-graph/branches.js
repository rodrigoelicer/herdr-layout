// The Branches dropdown, opened with props { role: "branches", key, current, branches,
// remoteBranches, remotes }: which branches the graph walks, kept per repository in
// shared "git-graph.branches" under `key` (absent: every branch). Each tick applies at once.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { props, closeOverlay, theme, shared, setShared } from "herdr";
import { icon } from "./menu.js";

export const BRANCHES = "git-graph.branches";
const ROW = 28, SEARCH = 44;
const rowKey = (r) => (r.heading ? `heading-${r.heading}` : r.ref ?? "all");

// The popup's height for this many branches: every row, up to 460.
export function branchesHeight(local, remote) {
  const rows = 2 + local + remote + (local ? 1 : 0) + (remote ? 1 : 0);
  return Math.min(460, SEARCH + rows * ROW + 10);
}

export class Branches {
  init(cx) {
    const p = props();
    this.listId = `graph-branches-${Math.random().toString(36).slice(2)}`;
    this.scroll = VirtualListScrollHandle.new();
    this.exists = new Set([...p.branches.map((b) => `refs/heads/${b}`), ...p.remoteBranches.map((b) => `refs/remotes/${b}`)]);
    this.at = -1; this.shown = [];
    this.input = InputState.new({ placeholder: "Filter branches" });
    this.input.on("change", (_e, cx) => { this.at = -1; cx.notify(); });
    // Enter ticks the highlighted row, else the first branch the filter left.
    this.input.on("submit", (_e, cx) => {
      const r = this.shown[this.at] ?? this.shown.find((x) => x.branch);
      if (r && !r.heading) this.toggle(r.ref);
      cx.notify();
    });
    this.input.focus();
    cx.timer.after(300, () => this.input.focus());
  }

  // What's ticked: the saved picks that still exist, or null for every branch.
  picked() {
    const saved = (shared(BRANCHES) ?? {})[props().key];
    if (!Array.isArray(saved)) return null;
    const live = saved.filter((r) => r === "HEAD" || this.exists.has(r));
    return live.length ? live : null;
  }

  save(next) {
    const all = { ...(shared(BRANCHES) ?? {}) };
    if (next) all[props().key] = next; else delete all[props().key];
    setShared(BRANCHES, all);
  }

  // null is All branches, which clears the picks; unticking the last pick shows every branch again.
  toggle(ref) {
    const picked = this.picked();
    if (ref === null) return this.save(null);
    if (!picked) return this.save([ref]);
    const next = picked.includes(ref) ? picked.filter((r) => r !== ref) : [...picked, ref];
    this.save(next.length ? next : null);
  }

  // picked: what's ticked now. While some are, All branches says it clears them.
  rows(picked) {
    const p = props(), q = this.input.value().trim().toLowerCase(), match = (name) => !q || name.toLowerCase().includes(q);
    const rows = [];
    if (!q) rows.push({ ref: null, label: "All branches", note: picked ? "clears the filter" : null }, { ref: "HEAD", label: "Current branch", note: p.current ?? "detached HEAD" });
    const local = p.branches.filter(match), remote = p.remotes ? p.remoteBranches.filter(match) : [];
    if (local.length) rows.push({ heading: "Local" }, ...local.map((b) => ({ ref: `refs/heads/${b}`, label: b, branch: true, note: b === p.current ? "current" : null })));
    if (remote.length) rows.push({ heading: "Remote" }, ...remote.map((b) => ({ ref: `refs/remotes/${b}`, label: b, branch: true })));
    return rows;
  }

  move(step) {
    for (let i = this.at + step; i >= 0 && i < this.shown.length; i += step) {
      if (this.shown[i].heading) continue;
      this.at = i;
      this.scroll.scroll_to_item(i, "top");
      return;
    }
  }

  row(r, i, picked, t) {
    if (r.heading) return div().h(ROW).flex_none().px(13).pt(10).text_size(11).text_color(t.dim).child(r.heading);
    // All branches is ticked when nothing is picked, and half-ticked when some are.
    const state = r.ref === null ? (picked ? "some" : true) : Boolean(picked?.includes(r.ref));
    return h_flex().h(ROW).flex_none().mx(5).px(8).gap(9).items_center().rounded(6).cursor_pointer()
      .when(i === this.at, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
      .child(div().size(15).flex_none().rounded(4).border_1().border_color(state ? t.accent : t.input).when(Boolean(state), (e) => e.bg(t.accent))
        .flex().items_center().justify_center()
        .when(state === true, (e) => e.child(svg(icon("check")).size(11).text_color(t.accent_foreground)))
        .when(state === "some", (e) => e.child(div().w(7).h(2).rounded(1).bg(t.accent_foreground))))
      .child(div().flex_1().min_w(0).truncate().child(r.label))
      .when(Boolean(r.note), (e) => e.child(div().flex_none().max_w(130).truncate().text_size(11).text_color(t.dim).child(r.note)));
  }

  render() {
    const t = theme(), picked = this.picked(), rows = this.shown = this.rows(picked);
    const byKey = new Map(rows.map((r) => [rowKey(r), r]));
    return v_flex().id("git-graph-branches").size_full().min_h(0).bg(t.popover).text_size(12.8).text_color(t.foreground)
      .on_key_down((e, cx) => {
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (e.key === "down" || e.key === "up") this.move(e.key === "down" ? 1 : -1);
        else return;
        cx.stop_propagation(); cx.notify();
      })
      .child(h_flex().h(SEARCH).flex_none().px(10).gap(8).items_center().border_b(1).border_color(t.border)
        .child(svg(icon("search")).size(13).flex_none().text_color(t.muted))
        .child(div().flex_1().min_w(0).h(28).px(8).flex().items_center().rounded(7).border_1().border_color(t.accent).bg(t.background)
          .child(Input.new(this.input).h_full().text_size(12.5).text_color(t.foreground))))
      .child(rows.length
        ? div().flex_1().min_h(0).relative().py(4)
          .child(v_virtual_list(this.listId, rows.length, ROW, (i) => rowKey(rows[i]),
            (range) => rows.slice(range.start, range.end).map((r, k) => this.row(r, range.start + k, picked, t)))
            .on_item_click((key, cx) => { const r = byKey.get(key); if (r && !r.heading) { this.toggle(r.ref); cx.notify(); } })
            .track_scroll(this.scroll).size_full())
          .child(Scrollbar.vertical(this.listId).viewport_from_layout().absolute().inset_0())
        : div().p(14).text_color(t.dim).child("No branch matches"));
  }
}
