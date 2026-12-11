// A space's project: Copy JWT and its agent task, as chips at the right of the status bar and
// in the palette. Projects come from projects.json in Herdr's home, a local file the repository
// ignores (it names your projects), keyed by space name:
//   { "my-app": {
//       "jwt": { "dir": "~/code/my-app", "command": ["just", "local", "token"] },
//       "task": { "label": "Update", "name": "Weekly update", "dir": "~/code/my-app", "task": "/weekly-update" },
//       "docker": { "compose": "my-app", "groups": [{ "name": "Core", "core": true, "services": ["db"] }] } } }
// Every part is optional, and a space with none shows no chips. The rail offers Docker in a
// space whose project names a compose project (this mod publishes "project.spaces",
// {space: {compose}}); the Docker panel reads "docker" from the same file (its groups).
//
// Copy JWT: runs `jwt.command` in `jwt.dir` and copies its standard output; a line on standard
// error says whose token it is and goes in the toast. The task: a new agent tab (`task.argv`,
// default ["claude"]) with `task.task` as its first message. One copy runs, in the status bar,
// and its block is resized to fit the chips (0 px without any).
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, readTextFile, appHome, home, theme, notify, nextCommand, checking, run, spaces, agents, layout, shared, setShared, window } from "herdr";

const FILE = "projects.json", SPACES = "project.spaces", COPIED_MS = 2000, READ_EVERY = 10_000;
// Its block in the status bar (layouts/main-graph.json).
const BLOCK = "status-project";

const activeSpace = () => spaces().find((s) => s.active)?.name ?? null;
const expand = (dir) => dir.replace(/^~(?=$|\/)/, home());
const str = (v) => typeof v === "string" && v.trim() !== "";
const strs = (v) => Array.isArray(v) && v.length > 0 && v.every(str);
const find = (node, id) => (node?.id === id ? node : (node?.children ?? []).reduce((found, child) => found ?? find(child, id), null));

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
    this.projects = {}; this.error = null; this.jwtState = "idle"; // idle | busy | copied
    if (checking()) return;
    this.load(cx);
    cx.timer.every(READ_EVERY, (cx) => { if (window()?.visible !== false) this.load(cx); });
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "jwt") this.copyJwt(cx);
        else if (command === "task") this.runTask(cx);
      }
    });
  }

  // Redraws only when the file changed: every redraw redraws the whole window.
  load(cx) { cx.spawn(async (cx) => { if (await this.read()) cx.notify(); }); }

  // A broken file keeps the projects last read, and says once what is wrong. True when the file
  // changed since the last read.
  async read() {
    let text = null;
    try { text = await readTextFile(`${appHome()}/${FILE}`); } catch { text = null; }
    if (text === this.text) return false;
    this.text = text;
    let error = null;
    try {
      const raw = text ? JSON.parse(text) : {};
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("expected an object keyed by space name");
      this.projects = Object.fromEntries(Object.entries(raw).map(([space, p]) => [space, parseProject(p)]));
    } catch (e) { error = `${FILE}: ${e?.message ?? e}`; }
    if (error && error !== this.error) notify({ title: "Projects", body: error, level: "warning" });
    this.error = error;
    const published = Object.fromEntries(Object.entries(this.projects).map(([space, p]) => [space, { compose: p.compose }]));
    if (JSON.stringify(shared(SPACES) ?? null) !== JSON.stringify(published)) setShared(SPACES, published);
    return true;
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

  // One task at a time per press: a second press within 2 s (a double-click, the palette
  // entry run twice) does nothing, and while the task's agent from an earlier press still works
  // or waits on you in this space, its tab is shown instead of a second run on your quota.
  runTask(cx) {
    const now = Date.now();
    if (now - (this.taskAt ?? 0) < 2000) return;
    this.taskAt = now;
    cx.spawn(async () => {
      await this.read();
      const space = activeSpace(), task = this.projects[space]?.task;
      if (!task) {
        notify({ title: "Project task", body: `No task for ${space ?? "this space"}: add one to ${FILE} in ${appHome()}.`, level: "warning" });
        return;
      }
      const spaceId = spaces().find((s) => s.active)?.id;
      const running = agents().find((a) => a.space === spaceId && a.tab_name === task.name && (a.status === "working" || a.status === "blocked"));
      if (running) {
        run("tab.select", { id: running.tab });
        notify({ title: `${task.name} is still running`, body: "Showing its tab. Press again once it has finished to start another.", level: "info", timeout: 4000 });
        return;
      }
      try {
        run("tab.new", { name: task.name, folder: task.dir, argv: task.argv, task: task.task });
      } catch (e) {
        notify({ title: `${task.name} not started`, body: String(e?.message ?? e), level: "error" });
      }
    });
  }

  chip(id, glyph, label, tip, action, t, color = null) {
    return h_flex().id(id).h(20).px(6).gap(5).flex_none().items_center().rounded(5).cursor_pointer()
      .text_color(color ?? t.muted).hover((s) => s.bg(t.hover).text_color(color ?? t.foreground))
      .active((s) => s.bg(t.border))
      .tooltip(tip).accessibility_label(tip)
      .on_click((e, cx) => { if ((e.click_count ?? 1) <= 1) action(cx); }) // a double-click's second click does nothing
      .child(svg(`mods/project/${glyph}.svg`).size(12).flex_none())
      .child(div().child(label));
  }

  // Changes the block only when the chips' width does: every resize is saved with the layout.
  fit(width) {
    const want = width > 0 ? Math.ceil(width) + 12 : 0, have = find(layout(), BLOCK)?.size?.px;
    if (have !== undefined && Math.abs(have - want) > 1) run("layout.resize", { id: BLOCK, px: want });
  }

  render() {
    const t = theme(), p = this.projects[activeSpace()];
    const copied = this.jwtState === "copied", busy = this.jwtState === "busy";
    return h_flex().size_full().min_w(0).px(6).items_center().justify_end().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8)
      .child(h_flex().flex_none().gap(2).items_center().on_size_change((size) => this.fit(size.width))
        .when(Boolean(p?.jwt), (e) => e.child(this.chip("project-jwt", copied ? "check" : "key", busy ? "Copying…" : copied ? "Copied" : "JWT",
          `Copy a JWT: runs ${p.jwt.command.join(" ")} in ${p.jwt.dir}`, (cx) => this.copyJwt(cx), t, copied ? t.ansi2 : null)))
        .when(Boolean(p?.task), (e) => e.child(this.chip("project-task", "sparkles", p.task.label,
          `${p.task.name}: opens a tab running ${p.task.argv.join(" ")} on "${p.task.task}" in ${p.task.dir}`, (cx) => this.runTask(cx), t))));
  }
}
