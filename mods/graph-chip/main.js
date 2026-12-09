// Git Graph chip: a status bar chip, Cmd-G and a palette entry ("Toggle Git Graph") that open
// the git graph in a pane to the right of the focused terminal, in the shown tab, and give it
// the keyboard, or, with one open in that tab, close it and give the keyboard back to the
// terminal. In a tab that is the graph alone (its Move to a tab button made it) they do
// nothing: closing that tab is how it goes away.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, theme, nextCommand, checking, panes, focused } from "herdr";

// The graph's pane in the shown tab, and whether that tab is the graph alone.
function graphHere() {
  const tab = focused()?.tab;
  const inTab = tab ? panes().filter((p) => p.tab === tab) : [];
  const pane = inTab.find((p) => p.mod === "git-graph") ?? null;
  return { pane, alone: Boolean(pane) && inTab.every((p) => p.mod === "git-graph") };
}

export default class GraphChip extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async (cx) => { for (;;) { if ((await nextCommand()) === "toggle") this.toggle(cx); } });
  }

  toggle(cx) {
    const { pane, alone } = graphHere();
    if (alone) return;
    // The graph closes its own pane and hands the keyboard back to the pane it was split from.
    if (pane) { run("git-graph.hide"); return; }
    const from = focused()?.pane ?? null;
    run("pane.split", { direction: "right", ...(from ? { pane: from } : {}), mod: "git-graph", props: { beside: from ?? true } });
    // The new pane starts its graph on the next frames: ask once it can hear.
    cx.timer.after(150, () => run("git-graph.focus"));
  }

  render() {
    const t = theme(), { pane, alone } = graphHere(), shown = Boolean(pane);
    const bar = h_flex().size_full().min_w(0).px(10).items_center().justify_end().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted);
    const tip = alone ? "Git Graph is open in this tab" : shown ? "Close Git Graph (Cmd-G)" : "Open Git Graph (Cmd-G)";
    return bar.child(h_flex().id("graph-chip").gap(5).items_center().when(!alone, (s) => s.cursor_pointer()).tooltip(tip).accessibility_label(tip)
      .text_color(shown ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => this.toggle(cx))
      .child(svg("mods/git-graph/icons/graph.svg").size(13).flex_none())
      .child(div().child("Git Graph")));
  }
}
