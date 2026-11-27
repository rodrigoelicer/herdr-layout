// Git Graph chip: a status bar chip, Cmd-G and a palette entry ("Show Git Graph") that show
// the git graph in its section at the bottom of the window ("graph-section" in the layout)
// and give it the keyboard. With the section already shown they do nothing: only the graph's
// own Hide button closes it.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, run, theme, nextCommand, checking } from "herdr";

const SECTION = "graph-section";
const find = (node, id) => (node?.id === id ? node : (node?.children ?? []).reduce((found, child) => found ?? find(child, id), null));

export default class GraphChip extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async (cx) => { for (;;) { if ((await nextCommand()) === "open") this.open(cx); } });
  }

  open(cx) {
    if (!find(layout(), SECTION)?.hidden) return;
    run("layout.show", { id: SECTION });
    // A section that was hidden starts its graph on the next frames: ask once it can hear.
    cx.timer.after(150, () => run("git-graph.focus"));
  }

  render() {
    const t = theme(), section = find(layout(), SECTION);
    const bar = h_flex().size_full().min_w(0).px(10).items_center().justify_end().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted);
    if (!section) return bar;
    const shown = !section.hidden;
    const tip = shown ? "Git Graph is open below (its own button hides it)" : "Show Git Graph (Cmd-G)";
    return bar.child(h_flex().id("graph-chip").gap(5).items_center().when(!shown, (s) => s.cursor_pointer()).tooltip(tip).accessibility_label(tip)
      .text_color(shown ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => this.open(cx))
      .child(svg("mods/git-graph/icons/graph.svg").size(13).flex_none())
      .child(div().child("Git Graph")));
  }
}
