// The tabs over the sidebar's Files and Git Changes, which share one section ("sidebar-tools"
// in the layout) and show one at a time. Both blocks stay in the layout, the one not picked at
// 0 px, because Herdr starts a copy only once it shows and a hidden one hears no commands: so
// Git Changes keeps reading its repo and the count on its tab stays current. Pressing the
// picked tab, or the chevron, folds the section to these tabs; pressing a tab while folded
// opens the section on it. Commands (also in the palette): `sidebar-tools.files`,
// `sidebar-tools.changes` (open on that tab) and `sidebar-tools.toggle`.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, run, theme, nextCommand, checking, shared } from "herdr";

// HEAD is also the folded height files-edit and git-changes check: change all three together.
const SECTION = "sidebar-tools", HEAD = 34, OPEN_WEIGHT = 2.5;
const TABS = [
  { id: "sidebar-files", label: "Files", command: "files" },
  { id: "sidebar-changes", label: "Changes", command: "changes" },
];

const find = (node, id) => (node?.id === id ? node : (node?.children ?? []).reduce((found, child) => found ?? find(child, id), null));
const sizeOf = (id) => find(layout(), id)?.size;
const folded = () => { const px = sizeOf(SECTION)?.px; return px !== undefined && px <= HEAD; };
const picked = () => TABS.find((tab) => sizeOf(tab.id)?.px !== 0) ?? TABS[0];
// The sidebar's rail goes by its width, as in the agents and spaces lists.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// Unfolding gives back the size the section had (kept in this copy's localStorage).
function unfold() {
  let size = null;
  try { size = JSON.parse(localStorage.getItem("unfolded") ?? "null"); } catch { size = null; }
  run("layout.resize", { id: SECTION, ...(size?.px > HEAD ? { px: size.px } : { weight: size?.weight ?? OPEN_WEIGHT }) });
}

function fold() {
  try { localStorage.setItem("unfolded", JSON.stringify(sizeOf(SECTION) ?? null)); } catch { /* unfolds to the default */ }
  run("layout.resize", { id: SECTION, px: HEAD });
}

function show(tab) {
  run("layout.resize", { id: tab.id, weight: 1 });
  for (const other of TABS) if (other !== tab) run("layout.resize", { id: other.id, px: 0 });
  if (folded()) unfold();
}

const press = (tab) => (tab === picked() && !folded() ? fold() : show(tab));
const toggle = () => (folded() ? show(picked()) : fold());

export default class SidebarTools extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand(), tab = TABS.find((t) => t.command === command);
        if (tab) show(tab);
        else if (command === "toggle") toggle();
        cx.notify();
      }
    });
  }

  render() {
    const t = theme();
    const bar = h_flex().size_full().min_w(0).px(8).gap(2).items_stretch().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.5);
    if (narrow()) return bar;
    const closed = folded(), current = picked(), count = Number(shared("git-changes.count")) || 0;
    const tab = (entry) => {
      const on = !closed && entry === current;
      return h_flex().id(`tools-${entry.command}`).px(6).gap(5).items_center().cursor_pointer().font_medium()
        .border_b(2).border_color(on ? t.accent : "#00000000")
        .text_color(on ? t.foreground : t.dim).hover((s) => s.text_color(t.foreground))
        .on_click(() => press(entry))
        .child(div().child(entry.label))
        .when(entry.command === "changes" && count > 0, (e) => e.child(
          div().px(5).rounded(8).bg(t.raised).text_size(10.5).text_color(t.muted).child(String(count))));
    };
    const tip = closed ? "Open" : "Fold";
    return bar
      .child(h_flex().id("tools-fold").w(22).flex_none().justify_center().items_center().cursor_pointer()
        .text_color(t.dim).hover((s) => s.text_color(t.foreground)).tooltip(tip).accessibility_label(tip)
        .on_click(() => toggle())
        .child(svg(`mods/sidebar-tools/chevron-${closed ? "right" : "down"}.svg`).size(12)))
      .children(TABS.map(tab));
  }
}
