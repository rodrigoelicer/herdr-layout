// Git Graph chip: a status bar chip, Cmd-G and a palette entry ("Toggle Git Graph") that show
// the git graph in its section at the bottom of the window ("graph-section" in the layout) and
// give it the keyboard, or, with it shown, hide it and give the keyboard back to the terminal.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, run, theme, nextCommand, checking } from "herdr";

const SECTION = "graph-section";
const find = (node, id) => (node?.id === id ? node : (node?.children ?? []).reduce((found, child) => found ?? find(child, id), null));

export default class GraphChip extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async (cx) => { for (;;) { if ((await nextCommand()) === "toggle") this.toggle(cx); } });
  }

  toggle(cx) {
    const section = find(layout(), SECTION);
    if (!section) return;
    if (!section.hidden) { run("git-graph.hide"); return; }
    run("layout.show", { id: SECTION });
    // A section that was hidden starts its graph on the next frames: ask once it can hear.
    cx.timer.after(150, () => run("git-graph.focus"));
  }

  render() {
    const t = theme(), section = find(layout(), SECTION);
    const bar = h_flex().size_full().min_w(0).px(10).items_center().justify_end().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted);
    if (!section) return bar;
    const shown = !section.hidden;
    const tip = shown ? "Hide Git Graph (Cmd-G)" : "Show Git Graph (Cmd-G)";
    return bar.child(h_flex().id("graph-chip").gap(5).items_center().cursor_pointer().tooltip(tip).accessibility_label(tip)
      .text_color(shown ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => this.toggle(cx))
      .child(svg("mods/git-graph/icons/graph.svg").size(13).flex_none())
      .child(div().child("Git Graph")));
  }
}
