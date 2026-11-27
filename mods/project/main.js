// A space's project: the right drawer's head (the space's name and branch, Copy JWT, its agent
// task), over whichever tool the rail picked, and the palette commands for both. Projects come
// from projects.json in Herdr's home, a local file the repository ignores (it names your projects), keyed by space name:
//   { "my-app": {
//       "jwt": { "dir": "~/code/my-app", "command": ["just", "local", "token"] },
//       "task": { "label": "Update", "name": "Weekly update", "dir": "~/code/my-app", "task": "/weekly-update" },
//       "docker": { "compose": "my-app", "groups": [{ "name": "Core", "core": true, "services": ["db"] }] } } }
// Every part is optional, and a space with none still gets its name and branch in the head. The
// rail offers Docker in a space whose project names a compose project; the Docker panel reads
// "docker" from the same file (its groups).
//
// Copy JWT (button, palette): runs `jwt.command` in `jwt.dir` and copies its standard
// output; a line on standard error says whose token it is and goes in the toast. The task
// (button, palette): a new agent tab (`task.argv`, default ["claude"]) with `task.task` as
// its first message.
//
// Two copies run: the drawer's head, and one in the status bar (props {view: "commands"}, 0 px
// wide) that is always shown, since a hidden copy hears no commands. Only that one answers the
// palette's commands, so one never runs twice while the panel is open, and it publishes
// "project.spaces" ({space: {compose}}) for the rail.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, readTextFile, appHome, home, theme, notify, nextCommand, checking, run, spaces, props, shared, setShared } from "herdr";

const FILE = "projects.json", SPACES = "project.spaces", COPIED_MS = 2000, READ_EVERY = 10_000;

const activeSpace = () => spaces().find((s) => s.active)?.name ?? null;
const expand = (dir) => dir.replace(/^~(?=$|\/)/, home());
const str = (v) => typeof v === "string" && v.trim() !== "";
const strs = (v) => Array.isArray(v) && v.length > 0 && v.every(str);

// One project's parts, each null when missing or malformed.
function parseProject(p) {
  const jwt = str(p?.jwt?.dir) && strs(p.jwt.command) ? { dir: expand(p.jwt.dir), command: p.jwt.command } : null;
  const t = p?.task, argv = t?.argv ?? ["claude"];
  const name = str(t?.name) ? t.name : t?.task;
  const task = str(t?.dir) && str(t.task) && strs(argv)
    ? { name, label: str(t.label) ? t.label : name, dir: expand(t.dir), task: t.task, argv } : null;
  return { jwt, task, compose: str(p?.docker?.compose) ? p.docker.compose : null };
}

export default class Project extends View {
  init(_props, cx) {
    this.commands = props()?.view === "commands";
    this.projects = {}; this.error = null; this.jwtState = "idle"; // idle | busy | copied
    if (checking()) return;
    this.load(cx);
    cx.timer.every(READ_EVERY, (cx) => this.load(cx));
    if (this.commands) cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "jwt") this.copyJwt(cx);
        else if (command === "task") this.runTask(cx);
      }
    });
  }

  load(cx) { cx.spawn(async (cx) => { await this.read(); cx.notify(); }); }

  // A broken file keeps the projects last read, and the commands copy says once what is wrong.
  async read() {
    let text = null;
    try { text = await readTextFile(`${appHome()}/${FILE}`); } catch { text = null; }
    let error = null;
    try {
      const raw = text ? JSON.parse(text) : {};
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("expected an object keyed by space name");
      this.projects = Object.fromEntries(Object.entries(raw).map(([space, p]) => [space, parseProject(p)]));
    } catch (e) { error = `${FILE}: ${e?.message ?? e}`; }
    if (!this.commands) { this.error = error; return; }
    if (error && error !== this.error) notify({ title: "Projects", body: error, level: "warning" });
    this.error = error;
    const published = Object.fromEntries(Object.entries(this.projects).map(([space, p]) => [space, { compose: p.compose }]));
    if (JSON.stringify(shared(SPACES) ?? null) !== JSON.stringify(published)) setShared(SPACES, published);
  }

  // The file is read again first, so an edit counts at once.
  copyJwt(cx) {
    if (this.jwtState === "busy") return;
    cx.spawn(async (cx) => {
      await this.read();
      const space = activeSpace(), jwt = this.projects[space]?.jwt;
      if (!jwt) {
        notify({ title: "JWT", body: `No JWT command for ${space ?? "this space"}: add one to ${FILE} in ${appHome()}.`, level: "warning" });
        return;
      }
      this.jwtState = "busy";
      cx.notify();
      try {
        const [command, ...args] = jwt.command;
        const r = await exec(command, args, { cwd: jwt.dir });
        const token = r.stdout.trim();
        // just adds its own "error: recipe ... failed" line; the recipe's reason is the rest.
        const said = r.stderr.split("\n").map((l) => l.trim()).filter((l) => l && !/^error: recipe/.test(l)).join("\n");
        if (r.code !== 0 || !token) throw new Error(said || `${jwt.command.join(" ")} exited ${r.code}`);
        cx.write_to_clipboard(token);
        notify({ title: "JWT copied", body: said || undefined, level: "success", timeout: 4000 });
        this.jwtState = "copied";
        cx.timer.after(COPIED_MS, (cx) => { this.jwtState = "idle"; cx.notify(); });
      } catch (e) {
        this.jwtState = "idle";
        notify({ title: "JWT not copied", body: String(e?.message ?? e), level: "error" });
      }
      cx.notify();
    });
  }

  runTask(cx) {
    cx.spawn(async () => {
      await this.read();
      const space = activeSpace(), task = this.projects[space]?.task;
      if (!task) {
        notify({ title: "Project task", body: `No task for ${space ?? "this space"}: add one to ${FILE} in ${appHome()}.`, level: "warning" });
        return;
      }
      try {
        run("tab.new", { name: task.name, folder: task.dir, argv: task.argv, task: task.task });
      } catch (e) {
        notify({ title: `${task.name} not started`, body: String(e?.message ?? e), level: "error" });
      }
    });
  }

  button(id, glyph, label, tip, action, t, done = false) {
    return h_flex().id(id).h(28).px(9).gap(6).flex_none().items_center().rounded(7).cursor_pointer()
      .bg(t.raised).text_size(12).text_color(done ? t.done : t.foreground).hover((s) => s.bg(t.hover))
      .tooltip(tip).accessibility_label(tip)
      .on_click((_e, cx) => action(cx))
      .child(svg(`mods/project/${glyph}.svg`).size(13).flex_none())
      .child(div().child(label));
  }

  render() {
    if (this.commands) return div();
    const t = theme(), shown = spaces().find((s) => s.active), space = shown?.name ?? null, p = this.projects[space];
    const copied = this.jwtState === "copied", busy = this.jwtState === "busy";
    return h_flex().size_full().min_w(0).px(12).gap(6).items_center().bg(t.chrome).border_b(1).border_color(t.border).text_size(13).text_color(t.foreground)
      .child(v_flex().id("project-name").flex_1().min_w(0)
        .when(Boolean(this.error), (e) => e.tooltip(this.error))
        .child(div().truncate().font_semibold().text_color(this.error ? t.ansi3 : t.foreground).child(space ?? "No space"))
        .when(Boolean(shown?.branch), (e) => e.child(div().truncate().text_size(11).text_color(t.dim).child(shown.branch))))
      .when(Boolean(p?.jwt), (e) => e.child(this.button("project-jwt", copied ? "check" : "key", busy ? "Copying…" : copied ? "Copied" : "Copy JWT",
        `Copy a JWT: runs ${p.jwt.command.join(" ")} in ${p.jwt.dir}`, (cx) => this.copyJwt(cx), t, copied)))
      .when(Boolean(p?.task), (e) => e.child(this.button("project-task", "sparkles", p.task.label,
        `${p.task.name}: opens a tab running ${p.task.argv.join(" ")} on "${p.task.task}" in ${p.task.dir}`, (cx) => this.runTask(cx), t)));
  }
}
