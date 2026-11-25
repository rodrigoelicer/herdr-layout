// The Docker panel: this computer's containers grouped by compose project, each with
// its state, published ports and memory, start / stop / restart, a shell, and its logs.
// Docker is only asked while the panel is on screen.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { exec, layout, run, theme, settings, window } from "herdr";

const FORMAT = ["{{.ID}}", "{{.Names}}", "{{.State}}", "{{.Status}}", "{{.Ports}}",
  '{{.Label "com.docker.compose.project"}}', '{{.Label "com.docker.compose.service"}}', "{{.Image}}"].join("\t");
const PS_EVERY = 3000, STATS_EVERY = 10000, LOGS_EVERY = 2000, LOG_LINES = 500;
// Colors and cursor moves programs write to a terminal mean nothing in a plain list.
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(?:\x07|\x1b\\)/g;
const icon = (name) => `mods/docker/${name}.svg`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
// Exit codes `docker stop` leaves (SIGTERM, then SIGKILL): a stop, not a crash.
const STOPPED = new Set([0, 137, 143]);
const UNITS = { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, KIB: 1024, MIB: 1024 ** 2, GIB: 1024 ** 3, TIB: 1024 ** 4 };
const bytes = (text) => { const m = /^([\d.]+)\s*([A-Za-z]+)$/.exec((text ?? "").trim()); return m ? Number(m[1]) * (UNITS[m[2].toUpperCase()] ?? 1) : 0; };
const size = (n) => n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1024 ** 2))} MB`;

// Whether this panel is on screen: not in a hidden node, nor a stack's other child.
function shown(node) {
  if (!node || node.hidden) return false;
  if (node.content?.mod === "docker") return true;
  let children = node.children ?? [];
  if (node.type === "stack") {
    const visible = children.filter((c) => !c.hidden);
    children = [visible.find((c) => c.id === node.active) ?? visible[0]];
  }
  return children.some(shown);
}

function parseContainers(text) {
  return text.split("\n").filter(Boolean).map((line) => {
    const [id, name, state, status = "", ports = "", project, service, image] = line.split("\t");
    const health = /\(healthy\)/.test(status) ? "healthy" : /\(unhealthy\)/.test(status) ? "unhealthy" : /health: starting/.test(status) ? "starting" : null;
    const exit = /^Exited \((-?\d+)\)/.exec(status)?.[1];
    const published = [...new Set([...ports.matchAll(/:(\d+)->\d+\/tcp/g)].map((m) => Number(m[1])))];
    return { id, name, state, status, project: project || null, service: service || name, image, health, exit: exit === undefined ? null : Number(exit), ports: published };
  });
}

function tone(c, t) {
  if (c.state === "running") return c.health === "unhealthy" ? t.ansi1 : c.health === "starting" ? t.ansi3 : t.ansi2;
  if (c.state === "restarting" || c.state === "paused") return t.ansi3;
  if (c.state === "dead" || (c.exit !== null && !STOPPED.has(c.exit))) return t.ansi1;
  return t.dim;
}

export default class Docker extends View {
  init(_props, cx) {
    this.containers = []; this.state = "loading"; this.error = null; this.note = null;
    this.stats = new Map(); this.busy = new Map(); this.reading = {}; this.at = { ps: 0, stats: 0, logs: 0 };
    this.selected = null; this.logLines = []; this.logText = null; this.logsLongest = 0;
    this.logScroll = VirtualListScrollHandle.new();
    cx.timer.every(1000, (cx) => this.tick(cx));
  }

  // While the window is in the background the panel still updates, five times slower.
  tick(cx) {
    if (!shown(layout())) return;
    const now = Date.now(), slow = window()?.active === false ? 5 : 1;
    if (now - this.at.ps >= PS_EVERY * slow) this.readContainers(cx);
    if (this.state === "ready" && now - this.at.stats >= STATS_EVERY * slow) this.readStats(cx);
    if (this.selected && now - this.at.logs >= LOGS_EVERY * slow) this.readLogs(cx);
  }

  readContainers(cx) {
    if (this.reading.ps) return;
    this.reading.ps = true; this.at.ps = Date.now();
    cx.spawn(async (cx) => {
      try {
        const r = await exec("docker", ["ps", "-a", "--format", FORMAT], { timeout: 15000 });
        if (r.code !== 0) {
          this.state = /cannot connect|daemon|docker\.sock/i.test(r.stderr) ? "down" : "error";
          this.error = r.stderr.trim();
        } else {
          this.containers = parseContainers(r.stdout); this.state = "ready"; this.error = null;
          if (this.selected && !this.containers.some((c) => c.id === this.selected)) this.select(null, cx);
        }
      } catch (e) { this.state = "missing"; this.error = String(e?.message ?? e); }
      finally { this.reading.ps = false; cx.notify(); }
    });
  }

  readStats(cx) {
    if (this.reading.stats || !this.containers.some((c) => c.state === "running")) return;
    this.reading.stats = true; this.at.stats = Date.now();
    cx.spawn(async (cx) => {
      try {
        const r = await exec("docker", ["stats", "--no-stream", "--format", "{{.ID}}\t{{.MemUsage}}"], { timeout: 20000 });
        if (r.code === 0) this.stats = new Map(r.stdout.split("\n").filter(Boolean).map((line) => {
          const [id, mem = ""] = line.split("\t");
          return [id.slice(0, 12), bytes(mem.split("/")[0])];
        }));
      } catch { /* memory is a nicety: the list stands without it */ }
      finally { this.reading.stats = false; cx.notify(); }
    });
  }

  atLogEnd() {
    const o = this.logScroll.offset(), v = this.logScroll.viewport_size(), c = this.logScroll.content_size();
    return o.y + v.height >= c.height - 1;
  }

  // The last LOG_LINES lines, stdout and stderr as the container wrote them; the view
  // stays at the bottom while you're there, and stays put while you scroll back.
  readLogs(cx) {
    const id = this.selected;
    if (!id || this.reading.logs) return;
    this.reading.logs = true; this.at.logs = Date.now();
    cx.spawn(async (cx) => {
      try {
        const r = await exec("sh", ["-c", 'docker logs --tail "$2" "$1" 2>&1', "logs", id, String(LOG_LINES)], { timeout: 15000 });
        if (this.selected !== id) return;
        const text = r.stdout.replace(ANSI, "").replace(/\r/g, "");
        if (text === this.logText) return;
        const follow = this.logText === null || this.atLogEnd();
        const lines = text.split("\n");
        if (lines[lines.length - 1] === "") lines.pop();
        this.logText = text;
        this.logLines = lines.slice(-LOG_LINES).map((l) => (l.length > 2000 ? l.slice(0, 2000) + " …" : l));
        this.logsLongest = this.logLines.reduce((n, l) => Math.max(n, l.length), 0);
        if (follow) this.logScroll.scroll_to_bottom();
      } catch (e) { if (this.selected === id) this.note = `Logs: ${e?.message ?? e}`; }
      finally { this.reading.logs = false; cx.notify(); }
    });
  }

  select(id, cx) {
    this.selected = id; this.logLines = []; this.logText = null; this.logsLongest = 0; this.at.logs = 0;
    if (id) this.readLogs(cx);
    cx.notify();
  }

  // `docker start|stop|restart` on one or more containers, then the list again.
  act(list, verb, cx) {
    const todo = list.filter((c) => !this.busy.has(c.id));
    if (!todo.length) return;
    for (const c of todo) this.busy.set(c.id, verb);
    this.note = null;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("docker", [verb, ...todo.map((c) => c.id)], { timeout: 180000 });
        if (r.code !== 0) this.note = (r.stderr || `docker ${verb} failed`).trim();
      } catch (e) { this.note = String(e?.message ?? e); }
      finally {
        for (const c of todo) this.busy.delete(c.id);
        this.at.ps = 0; this.at.stats = 0; this.readContainers(cx); cx.notify();
      }
    });
    cx.notify();
  }

  // A new tab with a shell inside the container (bash when it has one).
  shell(c) { run("tab.new", { name: `${c.service} shell`, argv: ["docker", "exec", "-it", c.name, "sh", "-c", "command -v bash >/dev/null 2>&1 && exec bash || exec sh"] }); }
  follow(c) { run("tab.new", { name: `${c.service} logs`, argv: ["docker", "logs", "-f", "--tail", "200", c.name] }); }
  browse(port) {
    const platform = window()?.platform, url = `http://localhost:${port}`;
    exec(platform === "macos" ? "open" : platform === "windows" ? "explorer" : "xdg-open", [url]).catch(() => {});
  }

  iconButton(id, glyph, label, action, t) {
    return div().id(id).tooltip(label).accessibility_label(label).size(24).flex_none().flex().items_center().justify_center().rounded(5)
      .cursor_pointer().text_color(t.muted).hover((s) => s.bg(t.selected).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
      .child(svg(icon(glyph)).size(13));
  }

  row(c, t) {
    const busy = this.busy.get(c.id), running = c.state === "running", mem = running ? this.stats.get(c.id) : null;
    // Health and memory first: on a narrow panel the uptime is what gets cut.
    const detail = running ? [c.health, mem ? size(mem) : null, c.status.replace(/\s*\(.*\)$/, "")].filter(Boolean).join(" · ") : c.status;
    return h_flex().id(`dk-${c.id}`).h(40).flex_none().pl(10).pr(4).gap(10).items_center().rounded(7).cursor_pointer()
      .when(this.selected === c.id, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.select(this.selected === c.id ? null : c.id, cx))
      .child(div().size(8).flex_none().rounded(4).bg(tone(c, t)))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().min_w(0).gap(6).items_center()
          .child(div().min_w(0).truncate().text_color(running ? t.foreground : t.muted).child(c.service))
          .children(c.ports.map((p) => div().id(`dk-port-${c.id}-${p}`).tooltip(`Open http://localhost:${p}`).flex_none().px(5).rounded(4)
            .text_size(11).text_color(t.accent).hover((s) => s.bg(t.selected))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => { cx.stop_propagation(); this.browse(p); }).child(`:${p}`))))
        .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(detail)))
      .when(Boolean(busy), (e) => e.child(div().flex_none().pr(6).text_size(11).text_color(t.muted).child(`${busy === "stop" ? "Stopping" : busy === "start" ? "Starting" : "Restarting"}…`)))
      .when(!busy && running, (e) => e
        .child(this.iconButton(`dk-shell-${c.id}`, "terminal", "Open a shell in a new tab", () => this.shell(c), t))
        .child(this.iconButton(`dk-restart-${c.id}`, "restart", "Restart", (cx) => this.act([c], "restart", cx), t))
        .child(this.iconButton(`dk-stop-${c.id}`, "stop", "Stop", (cx) => this.act([c], "stop", cx), t)))
      .when(!busy && !running, (e) => e.child(this.iconButton(`dk-start-${c.id}`, "play", "Start", (cx) => this.act([c], "start", cx), t)));
  }

  groupHeader(name, list, t) {
    const up = list.filter((c) => c.state === "running"), down = list.filter((c) => c.state !== "running"), key = name || "other";
    return h_flex().h(30).flex_none().px(8).pt(4).gap(6).items_center().text_size(11.5).text_color(t.muted)
      .child(div().min_w(0).truncate().font_semibold().child(name || "Other containers"))
      .child(div().flex_none().px(6).rounded(8).bg(t.raised).text_size(10.5).child(`${up.length}/${list.length}`))
      .child(div().flex_1())
      .when(down.length > 0, (e) => e.child(this.iconButton(`dk-start-all-${key}`, "play", "Start all", (cx) => this.act(down, "start", cx), t)))
      .when(up.length > 0, (e) => e
        .child(this.iconButton(`dk-restart-all-${key}`, "restart", "Restart all running", (cx) => this.act(up, "restart", cx), t))
        .child(this.iconButton(`dk-stop-all-${key}`, "stop", "Stop all", (cx) => this.act(up, "stop", cx), t)));
  }

  list(t) {
    const groups = new Map();
    for (const c of [...this.containers].sort((a, b) => a.service.localeCompare(b.service))) {
      const k = c.project ?? "";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(c);
    }
    const ordered = [...groups.entries()].sort(([a], [b]) => (a === "") - (b === "") || a.localeCompare(b));
    return ordered.flatMap(([name, list]) => [this.groupHeader(name, list, t), ...list.map((c) => this.row(c, t))]);
  }

  logs(t) {
    const c = this.containers.find((x) => x.id === this.selected);
    if (!c) return div();
    const fontSize = (settings().font_size ?? 13) - 1, rowH = Math.ceil(fontSize * 1.7), char = fontSize * 0.64;
    const link = (id, label, action) => div().id(id).px(6).py(1).rounded(4).text_color(t.accent).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(action).child(label);
    return v_flex().flex_1().min_h(0)
      .child(h_flex().h(32).flex_none().px(10).gap(6).items_center().border_b(1).border_color(t.border).text_size(11.5)
        .child(div().text_color(t.muted).child("Logs"))
        .child(div().flex_1().min_w(0).truncate().font_semibold().child(c.service))
        .child(link("dk-follow", "Follow in a tab", () => this.follow(c)))
        .child(div().id("dk-logs-close").px(6).py(1).rounded(4).text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.select(null, cx)).child("×")))
      .child(div().flex_1().min_h(0).relative().font_family(settings().font_family ?? "JetBrains Mono").text_size(fontSize)
        .child(div().id("dk-logs-x").size_full().overflow_x_scrollbar()
          .child(div().w_full().min_w(Math.max(300, this.logsLongest * char + 24)).h_full()
            .child(v_virtual_list("dk-logs", this.logLines.length, rowH, (i) => String(i),
              (range) => this.logLines.slice(range.start, range.end).map((line) => div().w_full().h(rowH).flex_none().px(10).truncate().child(line || " ")))
              .track_scroll(this.logScroll).size_full())))
        .child(Scrollbar.vertical("dk-logs").viewport_from_layout().absolute().inset_0())
        .when(!this.logLines.length, (e) => e.child(div().absolute().top(8).px(12).text_size(11).text_color(t.dim).child(this.logText === null ? "Loading logs…" : "No logs yet"))));
  }

  empty(t) {
    const [title, body] = this.state === "missing" ? ["Docker isn't available", "The docker command wasn't found on your PATH."]
      : this.state === "down" ? ["Docker isn't running", "Start Docker Desktop and your containers show here."]
      : this.state === "error" ? ["Can't read containers", this.error]
      : this.state === "loading" ? ["Reading containers…", ""]
      : ["No containers", "Containers you start show here."];
    return v_flex().flex_1().min_h(0).items_center().justify_center().gap(8).px(24).pb(30)
      .child(svg(icon("docker")).size(26).text_color(t.muted))
      .child(div().text_size(14).font_semibold().child(title))
      .when(Boolean(body), (e) => e.child(div().max_w(280).text_center().text_size(12).text_color(t.muted).child(body)))
      .when(this.state === "down" && window()?.platform === "macos", (e) => e.child(div().id("dk-start-docker").mt(4).h(28).px(12).flex().items_center().rounded(7)
        .bg(t.solid).text_color(t.solid_foreground).text_size(12).cursor_pointer().on_click(() => { exec("open", ["-a", "Docker"]).catch(() => {}); }).child("Start Docker Desktop")));
  }

  render(cx) {
    if (Date.now() - this.at.ps > PS_EVERY) this.tick(cx);
    const t = theme(), ready = this.state === "ready" && this.containers.length > 0;
    const running = this.containers.filter((c) => c.state === "running");
    const memory = running.reduce((n, c) => n + (this.stats.get(c.id) ?? 0), 0);
    const groups = new Set(this.containers.map((c) => c.project ?? "")).size;
    return v_flex().id("docker").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(13)
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().font_semibold().child("Docker"))
        .when(ready, (e) => e.child(div().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted).child(`${running.length} of ${plural(this.containers.length, "container")} running`)))
        .child(div().flex_1())
        .when(memory > 0, (e) => e.child(div().id("dk-memory").tooltip("Memory the running containers use").text_size(11).text_color(t.muted).child(`${size(memory)} in use`))))
      .when(!ready, (e) => e.child(this.empty(t)))
      .when(ready, (e) => e.child(div().flex_1().min_h(60).when(Boolean(this.selected), (el) => el.max_h(this.containers.length * 40 + groups * 34 + 12)).relative()
          .when(Boolean(this.selected), (el) => el.border_b(1).border_color(t.border))
          .child(v_flex().id("dk-list").absolute().inset_0().overflow_y_scroll().p(6).children(this.list(t)))
          .child(Scrollbar.vertical("dk-list").absolute().inset_0()))
        .when(Boolean(this.selected), (el) => el.child(this.logs(t))))
      .when(Boolean(this.note), (e) => e.child(div().flex_none().px(12).py(8).border_t(1).border_color(t.border).text_size(11.5).text_color(t.ansi1).child(this.note)));
  }
}
