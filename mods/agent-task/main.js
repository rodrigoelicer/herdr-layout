// Agent task: opens a new tab with an agent already working on a saved first message, from a
// status bar chip, Cmd-Shift-U or the palette ("Run agent task"). Being a normal agent tab,
// it can be asked for changes afterwards. The task, the folder and the agent come from
// agent-task.json in Herdr's home folder, a local file the repository ignores, since they
// name a project:
//   { "label": "Update", "name": "Weekly update", "dir": "~/code/my-app", "task": "/weekly-update" }
// "argv" picks the agent (default ["claude"]). "spaces", if given, names the spaces the chip
// and the shortcut work in; elsewhere the chip is empty. Without the file the chip is empty.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { readTextFile, appHome, home, theme, notify, nextCommand, checking, run, spaces } from "herdr";

export default class AgentTask extends View {
  init(_props, cx) {
    this.config = null;
    if (checking()) return;
    this.load(cx);
    cx.timer.every(30_000, (cx) => this.load(cx));
    cx.spawn(async (cx) => { for (;;) { if ((await nextCommand()) === "run") this.start(cx); } });
  }

  load(cx) {
    cx.spawn(async (cx) => {
      this.config = await readConfig();
      cx.notify();
    });
  }

  start(cx) {
    cx.spawn(async () => {
      const c = this.config ?? (this.config = await readConfig());
      if (!c) {
        notify({ title: "Agent task", body: `No task set: add agent-task.json to ${appHome()}.`, level: "warning" });
        return;
      }
      if (!shownHere(c)) {
        notify({ title: c.name, body: `Set up for ${c.spaces.join(", ")} only.`, level: "warning" });
        return;
      }
      try {
        run("tab.new", { name: c.name, folder: c.dir, argv: c.argv, task: c.task });
      } catch (e) {
        notify({ title: "Agent task not started", body: String(e?.message ?? e), level: "error" });
      }
    });
  }

  render() {
    const t = theme(), c = this.config;
    const bar = h_flex().size_full().min_w(0).px(10).items_center().justify_end().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted);
    if (!c || !shownHere(c)) return bar;
    const tip = `${c.name} (Cmd-Shift-U): opens a tab running ${c.argv.join(" ")} on "${c.task}" in ${c.dir}`;
    return bar.child(h_flex().id("agent-task-chip").gap(5).items_center().cursor_pointer().tooltip(tip).accessibility_label(tip)
      .hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => this.start(cx))
      .child(svg("mods/agent-task/sparkles.svg").size(13).flex_none())
      .child(div().child(c.label)));
  }
}

// Whether the shown space is one the config names; a config naming none works in all of them.
function shownHere(config) {
  return !config.spaces || config.spaces.includes(spaces().find((s) => s.active)?.name);
}

// agent-task.json as { label, name, dir, task, argv, spaces }, `~` expanded; null when missing
// or malformed.
async function readConfig() {
  try {
    const text = await readTextFile(`${appHome()}/agent-task.json`);
    const c = text ? JSON.parse(text) : null;
    const str = (v) => typeof v === "string" && v.trim() !== "";
    const strs = (v) => Array.isArray(v) && v.length && v.every(str);
    const argv = c?.argv ?? ["claude"];
    const ok = c && str(c.dir) && str(c.task) && strs(argv) && (c.spaces === undefined || strs(c.spaces));
    if (!ok) return null;
    const name = str(c.name) ? c.name : c.task;
    return { label: str(c.label) ? c.label : name, name, dir: c.dir.replace(/^~(?=$|\/)/, home()), task: c.task, argv, spaces: c.spaces ?? null };
  } catch { return null; }
}
