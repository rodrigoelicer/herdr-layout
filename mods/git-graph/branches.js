// The Branches dropdown, opened with props { role: "branches", height, key, current, branches,
// remoteBranches, remotes, ctx }. With the field empty it picks which branches the graph walks,
// kept per repository in shared "git-graph.branches" under `key` (absent: every branch); each
// tick applies at once. Typing turns the list into a branch switcher: the local and remote
// branches that match, and a click or Enter checks one out.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { props, closeOverlay, theme, shared, setShared } from "herdr";
import { icon } from "./menu.js";
import { perform, openDialog } from "./act.js";

export const BRANCHES = "git-graph.branches";
const ROW = 28, SEARCH = 44;
const rowKey = (r) => (r.heading ? `heading-${r.heading}` : r.action ? `switch-${r.label}` : r.ref ?? "all");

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
    this.at = -1; this.shown = []; this.busy = null;
    this.input = InputState.new({ placeholder: "Type a branch to switch to" });
    this.input.on("change", (_e, cx) => { this.at = -1; this.scroll.scroll_to_item(0, "top"); cx.notify(); });
    // Enter switches to the highlighted branch while typing, and ticks it otherwise.
    this.input.on("submit", (_e, cx) => {
      const r = this.shown[this.at] ?? this.shown.find((x) => x.branch);
      if (r && !r.heading) this.choose(r, cx);
      cx.notify();
    });
    this.input.focus();
    cx.timer.after(300, () => this.input.focus());
  }

  query() { return this.input.value().trim().toLowerCase(); }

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

  choose(r, cx) {
    if (r.action) this.switchTo(r, cx); else this.toggle(r.ref);
  }

  // A local branch is checked out here, then the popup closes (closing first would cancel the
  // checkout). A remote branch with no local one opens the dialog that names its local branch.
  switchTo(r, cx) {
    const { overlay, ctx } = props();
    if (this.busy) return;
    if (r.current) return closeOverlay(overlay);
    if (openDialog(r.action, ctx)) return closeOverlay(overlay);
    this.busy = rowKey(r);
    cx.spawn(async (cx) => {
      const result = await perform(r.action, {}, ctx);
      if (result.ok) closeOverlay(overlay);
      else { this.busy = null; cx.notify(); }
    });
  }

  // The tick list: picked is what's ticked now. While some are, All branches says it clears them.
  pickRows(picked) {
    const p = props();
    const rows = [{ ref: null, label: "All branches", note: picked ? "clears the filter" : null }, { ref: "HEAD", label: "Current branch", note: p.current ?? "detached HEAD" }];
    const remote = p.remotes ? p.remoteBranches : [];
    if (p.branches.length) rows.push({ heading: "Local" }, ...p.branches.map((b) => ({ ref: `refs/heads/${b}`, label: b, branch: true, note: b === p.current ? "current" : null })));
    if (remote.length) rows.push({ heading: "Remote" }, ...remote.map((b) => ({ ref: `refs/remotes/${b}`, label: b, branch: true })));
    return rows;
  }

  // The switch list for query q. Remote branches show whether or not Remotes is on, except those
  // whose local branch exists: switching to that one is the local row.
  switchRows(q) {
    const p = props(), match = (name) => name.toLowerCase().includes(q);
    const local = p.branches.filter(match);
    const remote = p.remoteBranches.filter((name) => match(name) && !p.branches.includes(name.slice(name.indexOf("/") + 1)));
    const rows = [];
    if (local.length) rows.push({ heading: "Local" }, ...local.map((b) => ({ label: b, branch: true, current: b === p.current, action: { type: "checkout", name: b } })));
    if (remote.length) rows.push({ heading: "Remote" }, ...remote.map((name) => {
      const slash = name.indexOf("/");
      return { label: name, branch: true, remote: true, action: { type: "checkoutRemote", name, remote: name.slice(0, slash), branch: name.slice(slash + 1) } };
    }));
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
    const base = h_flex().h(ROW).flex_none().mx(5).px(8).gap(9).items_center().rounded(6).cursor_pointer()
      .when(i === this.at, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover));
    if (r.action) {
      const note = this.busy === rowKey(r) ? "Switching…" : r.current ? "current" : i === this.at ? "Enter" : r.remote ? "new local branch" : null;
      return base
        .child(svg(icon(r.remote ? "cloud" : "branch")).size(13).flex_none().text_color(r.current ? t.accent : t.muted))
        .child(div().flex_1().min_w(0).truncate().text_color(r.current ? t.dim : t.foreground).child(r.label))
        .when(Boolean(note), (e) => e.child(div().flex_none().max_w(140).truncate().text_size(11).text_color(t.dim).child(note)));
    }
    // All branches is ticked when nothing is picked, and half-ticked when some are.
    const state = r.ref === null ? (picked ? "some" : true) : Boolean(picked?.includes(r.ref));
    return base
      .child(div().size(15).flex_none().rounded(4).border_1().border_color(state ? t.accent : t.input).when(Boolean(state), (e) => e.bg(t.accent))
        .flex().items_center().justify_center()
        .when(state === true, (e) => e.child(svg(icon("check")).size(11).text_color(t.accent_foreground)))
        .when(state === "some", (e) => e.child(div().w(7).h(2).rounded(1).bg(t.accent_foreground))))
      .child(div().flex_1().min_w(0).truncate().child(r.label))
      .when(Boolean(r.note), (e) => e.child(div().flex_none().max_w(130).truncate().text_size(11).text_color(t.dim).child(r.note)));
  }

  render() {
    const t = theme(), q = this.query(), picked = this.picked(), rows = this.shown = q ? this.switchRows(q) : this.pickRows(picked);
    // While typing, Enter's branch is highlighted from the start: the first match that isn't checked out.
    if (q && !(rows[this.at]?.action)) this.at = Math.max(rows.findIndex((r) => r.action && !r.current), rows.findIndex((r) => r.action));
    const byKey = new Map(rows.map((r) => [rowKey(r), r]));
    // A popup is as tall as its content, and a list that fills the rest has none of its own:
    // without a stated height the popup shrinks to the field and no row shows.
    return v_flex().id("git-graph-branches").w_full().h(props().height).min_h(0).bg(t.popover).text_size(12.8).text_color(t.foreground)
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
            .on_item_click((key, cx) => { const r = byKey.get(key); if (r && !r.heading) { this.choose(r, cx); cx.notify(); } })
            .track_scroll(this.scroll).size_full())
          .child(Scrollbar.vertical(this.listId).viewport_from_layout().absolute().inset_0())
        : div().p(14).text_color(t.dim).child("No branch matches"));
  }
}
