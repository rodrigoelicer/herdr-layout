// The Docker panel, one of the right drawer's tools (the rail mod picks them), under the space's
// head (the project mod): this computer's containers grouped by compose project, the shown
// space's project first, each with its state, published ports and memory, start / stop /
// restart, a shell, and its logs. Docker is asked every few seconds while the panel is on screen.
//
// A second copy sits in the status bar (props {view: "health"}, 0 px wide) and, while the
// panel is off screen, reads the containers every HEALTH_EVERY to publish "docker.health":
// each compose project's worst state and how many of its containers run, for the dot on the
// rail's Docker button.
//
// A compose project can be split further into named groups, read from projects.json in
// Herdr's home (not tracked by this repo: project and service names are your own), under a
// space's project (see the project mod):
//   { "my-app": { "docker": { "compose": "<compose project>", "groups": [
//       { "name": "Core", "core": true, "services": ["db", "cache"] },
//       { "name": "Shop", "services": ["shop-api", "shop-web"] } ] } } }
// Groups show in that order, core ones first, and a project's unlisted containers go under
// "Other". A core group holds what the others need: starting anything else in the project
// brings its core containers up first (healthy, where they have a healthcheck).
// A compose container starts through `docker compose up --no-build --no-recreate`, never a
// bare `docker start`, so its depends_on order and conditions hold (an API starts only once
// its database is healthy) and containers are reused as they were created. Update runs
// `docker compose up --build` in a tab, which also creates missing containers and rebuilds
// and recreates changed ones.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { appHome, exec, layout, props, readTextFile, run, setShared, shared, spaces, theme, settings, window } from "herdr";

const FORMAT = ["{{.ID}}", "{{.Names}}", "{{.State}}", "{{.Status}}", "{{.Ports}}",
  '{{.Label "com.docker.compose.project"}}', '{{.Label "com.docker.compose.service"}}', "{{.Image}}",
  '{{.Label "com.docker.compose.project.working_dir"}}', '{{.Label "com.docker.compose.project.config_files"}}'].join("\t");
const PS_EVERY = 3000, STATS_EVERY = 10000, LOGS_EVERY = 2000, LOG_LINES = 500, HEALTH_EVERY = 10000;
// How long a start waits for its project's core containers to be up before giving up.
const CORE_WAIT = 90000;
// Runs a command in a tab and keeps its output on screen after it ends.
const IN_TAB = 'printf "$ %s\\n\\n" "$*"; "$@"; s=$?; echo; if [ $s -eq 0 ]; then echo Done.; else echo "Failed (exit $s)."; fi; printf "Press Enter to close this tab. "; read _';
// Folded groups, as "<project>/<group>" keys.
const FOLDED = "docker.folded";
// Published for the rail: { "<compose project>": { state, up, total } }, state as STATES names it.
const HEALTH = "docker.health";
// Colors and cursor moves programs write to a terminal mean nothing in a plain list.
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(?:\x07|\x1b\\)/g;
const icon = (name) => `mods/docker/${name}.svg`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
// Exit codes `docker stop` leaves (SIGTERM, then SIGKILL): a stop, not a crash.
const STOPPED = new Set([0, 137, 143]);
const UNITS = { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, KIB: 1024, MIB: 1024 ** 2, GIB: 1024 ** 3, TIB: 1024 ** 4 };
const bytes = (text) => { const m = /^([\d.]+)\s*([A-Za-z]+)$/.exec((text ?? "").trim()); return m ? Number(m[1]) * (UNITS[m[2].toUpperCase()] ?? 1) : 0; };
const size = (n) => n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1024 ** 2))} MB`;

// Whether the panel copy (the one with no view) is on screen: not in a hidden or 0 px node (the
// closed drawer, another tool picked), nor a stack's other child.
function shown(node) {
  if (!node || node.hidden || node.size?.px === 0) return false;
  if (node.content?.mod === "docker" && !node.content.props?.view) return true;
  let children = node.children ?? [];
  if (node.type === "stack") {
    const visible = children.filter((c) => !c.hidden);
    children = [visible.find((c) => c.id === node.active) ?? visible[0]];
  }
  return children.some(shown);
}

function parseContainers(text) {
  return text.split("\n").filter(Boolean).map((line) => {
    const [id, name, state, status = "", ports = "", project, service, image, dir = "", files = ""] = line.split("\t");
    const health = /\(healthy\)/.test(status) ? "healthy" : /\(unhealthy\)/.test(status) ? "unhealthy" : /health: starting/.test(status) ? "starting" : null;
    const exit = /^Exited \((-?\d+)\)/.exec(status)?.[1];
    const published = [...new Set([...ports.matchAll(/:(\d+)->\d+\/tcp/g)].map((m) => Number(m[1])))];
    return { id, name, state, status, project: project || null, service: service || name, image, health, exit: exit === undefined ? null : Number(exit), ports: published,
      dir: dir || null, files: files ? files.split(",") : [] };
  });
}

// `docker compose` for the project that created a container, from its labels; null when
// compose didn't create it.
const composeOf = (c) => c.project && c.dir && c.files.length ? ["compose", "-p", c.project, ...c.files.flatMap((f) => ["-f", f])] : null;

// The services a compose file defines, every profile's included.
async function composeServices(base, dir) {
  const r = await exec("docker", [...base, "--profile", "*", "config", "--services"], { cwd: dir, timeout: 30000 });
  if (r.code !== 0) throw new Error((r.stderr || "docker compose config failed").trim());
  return new Set(r.stdout.split("\n").filter(Boolean));
}

// The end of a compose error: its progress lines come first, the reason last.
const lastLines = (text, n = 3) => (text ?? "").replace(ANSI, "").split("\n").map((l) => l.trim()).filter(Boolean).slice(-n).join("\n");

// projects.json's groups as { "<compose project>": [{ name, core, services }] }, or the reason
// they can't be read.
function parseGroups(text) {
  if (text === null) return { groups: {} };
  try {
    const groups = {};
    for (const [space, project] of Object.entries(JSON.parse(text) ?? {})) {
      const docker = project?.docker;
      if (!docker?.groups) continue;
      if (typeof docker.compose !== "string" || !Array.isArray(docker.groups)) throw new Error(`"${space}": docker needs a compose project and a list of groups`);
      groups[docker.compose] = docker.groups.map((g, i) => {
        if (!g?.name || !Array.isArray(g.services)) throw new Error(`group ${i + 1} of "${space}" needs a name and a list of services`);
        return { name: String(g.name), core: g.core === true, services: g.services.map(String) };
      });
    }
    return { groups };
  } catch (e) { return { error: `projects.json: ${e?.message ?? e}` }; }
}

// One project's containers in its configured groups (core first, each in the order its
// services are listed), then the rest under "Other". A configured group shows even with no
// containers yet, so Update can create them; "Other" only when something is in it.
function sections(list, config) {
  const taken = new Set();
  const out = [...config].sort((a, b) => b.core - a.core).map((g) => {
    const members = g.services.flatMap((s) => list.filter((c) => c.service === s && !taken.has(c.id)));
    for (const c of members) taken.add(c.id);
    return { ...g, list: members };
  });
  const rest = list.filter((c) => !taken.has(c.id)).sort((a, b) => a.service.localeCompare(b.service));
  if (rest.length) out.push({ name: "Other", core: false, services: rest.map((c) => c.service), list: rest });
  return out;
}

// A container's state, most urgent first: crashed or unhealthy, on its way up (or paused),
// running, stopped. The rail's dot reads the same names, so keep them in step.
const STATES = ["failing", "starting", "running", "stopped"];
function state(c) {
  if (c.state === "running") return c.health === "unhealthy" ? "failing" : c.health === "starting" ? "starting" : "running";
  if (c.state === "restarting" || c.state === "paused") return "starting";
  if (c.state === "dead" || (c.exit !== null && !STOPPED.has(c.exit))) return "failing";
  return "stopped";
}
const COLORS = { failing: "ansi1", starting: "ansi3", running: "ansi2", stopped: "dim" };
const tone = (c, t) => t[COLORS[state(c)]];

// The most urgent state among some containers.
function worstState(list) {
  const states = new Set(list.map(state));
  return STATES.find((x) => states.has(x)) ?? "stopped";
}
const worst = (list, t) => t[COLORS[worstState(list)]];

// Each compose project's state for the rail's dot, and how many of its containers run. Only
// groups in use (one of their containers runs) count: an old crash in a group nobody started
// since would keep the dot red for days. Without groups the whole project is one group.
function healthOf(containers, groups) {
  const byProject = {};
  for (const c of containers) if (c.project) (byProject[c.project] ??= []).push(c);
  return Object.fromEntries(Object.entries(byProject).map(([project, list]) => {
    const units = groups[project] ? sections(list, groups[project]).map((s) => s.list) : [list];
    const inUse = units.filter((u) => u.some((c) => c.state === "running")).flat();
    return [project, { state: worstState(inUse), up: list.filter((c) => c.state === "running").length, total: list.length }];
  }));
}

// The shown space's compose project, from what the project mod publishes; null without one.
const ownProject = () => shared("project.spaces")?.[spaces().find((s) => s.active)?.name]?.compose ?? null;

export default class Docker extends View {
  init(_props, cx) {
    this.containers = []; this.state = "loading"; this.error = null; this.note = null;
    this.stats = new Map(); this.busy = new Map(); this.reading = {}; this.at = { ps: 0, stats: 0, logs: 0 };
    this.selected = null; this.logLines = []; this.logText = null; this.logsLongest = 0;
    this.logScroll = VirtualListScrollHandle.new();
    this.configPath = `${appHome()}/projects.json`; this.configText = null; this.groups = {}; this.configError = null; this.listHeight = 0; this.sectionKeys = [];
    this.health = props()?.view === "health";
    if (this.health) cx.timer.every(HEALTH_EVERY, (cx) => { if (!shown(layout())) this.readContainers(cx); });
    else cx.timer.every(1000, (cx) => this.tick(cx));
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
        await this.readConfig();
        const r = await exec("docker", ["ps", "-a", "--format", FORMAT], { timeout: 15000 });
        if (r.code !== 0) {
          this.state = /cannot connect|daemon|docker\.sock/i.test(r.stderr) ? "down" : "error";
          this.error = r.stderr.trim();
        } else {
          this.containers = parseContainers(r.stdout); this.state = "ready"; this.error = null;
          if (this.selected && !this.containers.some((c) => c.id === this.selected)) this.select(null, cx);
        }
        // Written only when it changes: every write redraws every mod.
        const now = this.state === "ready" ? healthOf(this.containers, this.groups) : {};
        if (JSON.stringify(shared(HEALTH) ?? null) !== JSON.stringify(now)) setShared(HEALTH, now);
      } catch (e) { this.state = "missing"; this.error = String(e?.message ?? e); }
      finally { this.reading.ps = false; cx.notify(); }
    });
  }

  // A broken file keeps the groups it last had, so a half-typed edit doesn't flatten the list.
  async readConfig() {
    const text = await readTextFile(this.configPath).catch(() => null);
    if (text === this.configText) return;
    this.configText = text;
    const parsed = parseGroups(text);
    this.configError = parsed.error ?? null;
    if (parsed.groups) this.groups = parsed.groups;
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

  // Starts, stops or restarts one or more containers, then reads the list again. `core`
  // comes up first, and the rest only once it is. Core containers another click is already
  // starting are waited on too, so a second start can't run ahead of the first one's core.
  act(list, verb, cx, core = []) {
    const coreIds = new Set(core.map((c) => c.id));
    const todo = list.filter((c) => !this.busy.has(c.id) && !coreIds.has(c.id));
    if (!todo.length && core.every((c) => this.busy.has(c.id))) return;
    const mine = [...core, ...todo].filter((c) => !this.busy.has(c.id));
    for (const c of mine) this.busy.set(c.id, verb);
    this.note = null;
    cx.spawn(async (cx) => {
      try {
        if (core.length && !(await this.start(core, true))) {
          this.note = `${this.coreName(core[0].project)} isn't up, so the rest wasn't started. ${this.note}`;
          return;
        }
        if (!todo.length) return;
        if (verb === "start") { await this.start(todo, false); return; }
        const r = await exec("docker", [verb, ...todo.map((c) => c.id)], { timeout: 180000 });
        if (r.code !== 0) this.note = (r.stderr || `docker ${verb} failed`).trim();
      } catch (e) { this.note = String(e?.message ?? e); }
      finally {
        for (const c of mine) this.busy.delete(c.id);
        this.at.ps = 0; this.at.stats = 0; this.readContainers(cx); cx.notify();
      }
    });
    cx.notify();
  }

  // Starts containers through their compose project, so each dependency is up (healthy,
  // where depends_on asks for it) before what needs it; with `wait`, until every one is
  // running and healthy. A container compose doesn't know (no compose labels, or a service
  // the compose file no longer has) gets a plain `docker start`. False, with a note, on failure.
  async start(list, wait) {
    const projects = new Map(), plain = [];
    for (const c of list) {
      const base = composeOf(c);
      if (!base) { plain.push(c); continue; }
      const key = JSON.stringify([base, c.dir]);
      if (!projects.has(key)) projects.set(key, { base, dir: c.dir, list: [] });
      projects.get(key).list.push(c);
    }
    for (const p of projects.values()) {
      const known = await composeServices(p.base, p.dir);
      plain.push(...p.list.filter((c) => !known.has(c.service)));
      const services = [...new Set(p.list.filter((c) => known.has(c.service)).map((c) => c.service))];
      if (!services.length) continue;
      const waitArgs = wait ? ["--wait", "--wait-timeout", String(CORE_WAIT / 1000)] : [];
      const r = await exec("docker", [...p.base, "up", "-d", "--no-build", "--no-recreate", ...waitArgs, ...services], { cwd: p.dir, timeout: CORE_WAIT + 90000 });
      if (r.code !== 0) { this.note = lastLines(r.stderr) || "docker compose up failed."; return false; }
    }
    if (plain.length) {
      const r = await exec("docker", ["start", ...plain.map((c) => c.id)], { timeout: 180000 });
      if (r.code !== 0) { this.note = (r.stderr || "docker start failed").trim(); return false; }
    }
    return true;
  }

  coreName(project) { return (this.groups[project] ?? []).find((g) => g.core)?.name ?? "core"; }

  // The project's core containers that aren't up yet (stopped, or running with their health
  // check still starting). None when `list` holds a core container itself: compose's
  // depends_on brings up what a core service needs, and nothing more.
  coreDown(project, list) {
    const core = new Set((this.groups[project] ?? []).filter((g) => g.core).flatMap((g) => g.services));
    if (list.some((c) => core.has(c.service))) return [];
    return this.containers.filter((c) => c.project === project && core.has(c.service) && (c.state !== "running" || c.health === "starting"));
  }

  // What a start button says: plain, or naming the core group it starts first.
  startLabel(project, label, core) {
    if (!core.length) return label;
    return `${label} (${this.coreName(project)} first)`;
  }

  // `docker compose up -d --build -V` in a new tab, as the project's own `up` recipes run it,
  // for some of its services (every one when `services` is null). Names compose doesn't know
  // (an orphan container's) are left out.
  update(project, services, label, cx) {
    const c = this.containers.find((x) => x.project === project && composeOf(x));
    if (!c) { this.note = `No container of ${project} says where its compose file is.`; cx.notify(); return; }
    const base = composeOf(c);
    this.note = null;
    cx.spawn(async (cx) => {
      try {
        let names = [];
        if (services) {
          const known = await composeServices(base, c.dir);
          names = [...new Set(services)].filter((s) => known.has(s));
          if (!names.length) { this.note = `The compose file has none of ${label}'s services.`; return; }
        }
        run("tab.new", { name: `${label} update`, folder: c.dir, argv: ["sh", "-c", IN_TAB, "update", "docker", ...base, "up", "-d", "--build", "-V", ...names] });
      } catch (e) { this.note = String(e?.message ?? e); }
      finally { cx.notify(); }
    });
  }

  // A group's services for Update, with the project's core services that aren't running in
  // front, so a module comes up with what it needs.
  updateServices(project, s) {
    if (s.core) return s.services;
    const core = (this.groups[project] ?? []).filter((g) => g.core).flatMap((g) => g.services);
    const up = new Set(this.containers.filter((c) => c.project === project && c.state === "running").map((c) => c.service));
    return [...core.filter((name) => !up.has(name)), ...s.services];
  }

  memoryOf(list) { return list.reduce((n, c) => n + (c.state === "running" ? this.stats.get(c.id) ?? 0 : 0), 0); }

  toggle(key) {
    const folded = new Set(shared(FOLDED) ?? []);
    if (folded.has(key)) folded.delete(key); else folded.add(key);
    setShared(FOLDED, [...folded]);
  }

  // Folds every group on screen, or opens them all when every one is already folded.
  // Groups of projects not on screen keep their state.
  toggleAll() {
    const folded = new Set(shared(FOLDED) ?? []), open = this.sectionKeys.every((k) => folded.has(k));
    for (const k of this.sectionKeys) { if (open) folded.delete(k); else folded.add(k); }
    setShared(FOLDED, [...folded]);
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

  row(c, t, indent = 0) {
    const busy = this.busy.get(c.id), running = c.state === "running", mem = running ? this.stats.get(c.id) : null;
    // Health and memory first: on a narrow panel the uptime is what gets cut.
    const detail = running ? [c.health, mem ? size(mem) : null, c.status.replace(/\s*\(.*\)$/, "")].filter(Boolean).join(" · ") : c.status;
    return h_flex().id(`dk-${c.id}`).h(40).flex_none().pl(10 + indent).pr(4).gap(10).items_center().rounded(7).cursor_pointer()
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
      .when(!busy && !running, (e) => {
        const core = this.coreDown(c.project, [c]);
        return e.child(this.iconButton(`dk-start-${c.id}`, "play", this.startLabel(c.project, "Start", core), (cx) => this.act([c], "start", cx, core), t));
      });
  }

  count(up, list, t) { return div().flex_none().px(6).rounded(8).bg(t.raised).text_size(10.5).child(`${up.length}/${list.length}`); }

  groupHeader(name, list, t) {
    const up = list.filter((c) => c.state === "running"), down = list.filter((c) => c.state !== "running"), key = name || "other";
    const core = name ? this.coreDown(name, []) : [];
    return h_flex().h(30).flex_none().px(8).pt(4).gap(6).items_center().text_size(11.5).text_color(t.muted)
      .child(div().min_w(0).truncate().font_semibold().child(name || "Other containers"))
      .child(this.count(up, list, t))
      .child(div().flex_1())
      .when(Boolean(name), (e) => e.child(this.iconButton(`dk-update-all-${key}`, "hammer", "Update all: create what's missing, rebuild and recreate what changed (docker compose up --build, in a new tab)", (cx) => this.update(name, null, name, cx), t)))
      .when(down.length > 0, (e) => e.child(this.iconButton(`dk-start-all-${key}`, "play", this.startLabel(name, "Start all", core), (cx) => this.act(down, "start", cx, core), t)))
      .when(up.length > 0, (e) => e
        .child(this.iconButton(`dk-restart-all-${key}`, "restart", "Restart all running", (cx) => this.act(up, "restart", cx), t))
        .child(this.iconButton(`dk-stop-all-${key}`, "stop", "Stop all", (cx) => this.act(up, "stop", cx), t)));
  }

  // One group of a project, folded from its header.
  sectionHeader(project, s, key, open, t) {
    const up = s.list.filter((c) => c.state === "running"), down = s.list.filter((c) => c.state !== "running"), memory = this.memoryOf(s.list);
    const core = s.core ? [] : this.coreDown(project, down);
    return h_flex().id(`dk-sec-${key}`).h(28).flex_none().pl(8).pr(4).gap(6).items_center().rounded(6).cursor_pointer()
      .text_size(12).text_color(t.muted).hover((st) => st.bg(t.hover))
      .on_click(() => this.toggle(key))
      .child(svg(icon(`chevron-${open ? "down" : "right"}`)).size(12).flex_none().text_color(t.dim))
      .child(div().size(6).flex_none().rounded(3).bg(worst(s.list, t)))
      .child(div().id(`dk-sec-name-${key}`).min_w(0).truncate().font_semibold().text_color(t.foreground)
        .when(s.core, (e) => e.tooltip("Shared by the other groups: starting any of them starts these first"))
        .child(s.name))
      .child(this.count(up, s.list, t))
      .child(div().flex_1())
      .when(memory > 0, (e) => e.child(div().id(`dk-sec-mem-${key}`).tooltip("Memory this group's running containers use").flex_none().pr(2).text_size(10.5).text_color(t.dim).child(size(memory))))
      .child(this.iconButton(`dk-update-sec-${key}`, "hammer", `Update: create what's missing, rebuild and recreate what changed (docker compose up --build, in a new tab)${!s.core && this.updateServices(project, s).length > s.services.length ? ", with what's stopped of the core group" : ""}`, (cx) => this.update(project, this.updateServices(project, s), s.name, cx), t))
      .when(down.length > 0, (e) => e.child(this.iconButton(`dk-start-sec-${key}`, "play", this.startLabel(project, "Start all", core), (cx) => this.act(down, "start", cx, core), t)))
      .when(up.length > 0, (e) => e
        .child(this.iconButton(`dk-restart-sec-${key}`, "restart", "Restart all running", (cx) => this.act(up, "restart", cx), t))
        .child(this.iconButton(`dk-stop-sec-${key}`, "stop", s.core ? "Stop all (the other groups need these)" : "Stop all", (cx) => this.act(up, "stop", cx), t)));
  }

  // The list's rows, and its height in listHeight (the logs pane sizes the list by it).
  list(t) {
    const projects = new Map(), folded = new Set(shared(FOLDED) ?? []), out = [];
    for (const c of this.containers) {
      const k = c.project ?? "";
      if (!projects.has(k)) projects.set(k, []);
      projects.get(k).push(c);
    }
    let height = 12;
    this.sectionKeys = [];
    const own = ownProject();
    for (const [name, list] of [...projects.entries()].sort(([a], [b]) => (b === own) - (a === own) || (a === "") - (b === "") || a.localeCompare(b))) {
      out.push(this.groupHeader(name, list, t)); height += 30;
      const config = name ? this.groups[name] : null;
      if (!config) {
        const rows = [...list].sort((a, b) => a.service.localeCompare(b.service));
        out.push(...rows.map((c) => this.row(c, t))); height += rows.length * 40;
        continue;
      }
      for (const s of sections(list, config)) {
        const key = `${name}/${s.name}`, open = !folded.has(key);
        this.sectionKeys.push(key);
        out.push(this.sectionHeader(name, s, key, open, t)); height += 28;
        if (open) { out.push(...s.list.map((c) => this.row(c, t, 12))); height += s.list.length * 40; }
      }
    }
    this.listHeight = height;
    return out;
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
    if (this.health) return div();
    if (Date.now() - this.at.ps > PS_EVERY) this.tick(cx);
    const t = theme(), ready = this.state === "ready" && this.containers.length > 0;
    const running = this.containers.filter((c) => c.state === "running");
    const memory = this.memoryOf(running), rows = ready ? this.list(t) : [];
    return v_flex().id("docker").size_full().min_h(0).overflow_hidden().bg(t.chrome).text_color(t.foreground).text_size(13)
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().font_semibold().child("Docker"))
        .when(ready, (e) => e.child(div().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted).child(`${running.length} of ${plural(this.containers.length, "container")} running`)))
        .child(div().flex_1())
        .when(memory > 0, (e) => e.child(div().id("dk-memory").tooltip("Memory the running containers use").text_size(11).text_color(t.muted).child(`${size(memory)} in use`)))
        .when(ready && this.sectionKeys.length > 0, (e) => {
          const folded = new Set(shared(FOLDED) ?? []), all = this.sectionKeys.every((k) => folded.has(k));
          return e.child(this.iconButton("dk-fold-all", all ? "expand" : "collapse", all ? "Expand all groups" : "Collapse all groups", () => this.toggleAll(), t));
        }))
      .when(!ready, (e) => e.child(this.empty(t)))
      .when(ready, (e) => e.child(div().flex_1().min_h(60).when(Boolean(this.selected), (el) => el.max_h(this.listHeight)).relative()
          .when(Boolean(this.selected), (el) => el.border_b(1).border_color(t.border))
          .child(v_flex().id("dk-list").absolute().inset_0().overflow_y_scroll().p(6).children(rows))
          .child(Scrollbar.vertical("dk-list").absolute().inset_0()))
        .when(Boolean(this.selected), (el) => el.child(this.logs(t))))
      .when(Boolean(this.configError), (e) => e.child(div().flex_none().px(12).py(8).border_t(1).border_color(t.border).text_size(11.5).text_color(t.ansi3).child(this.configError)))
      .when(Boolean(this.note), (e) => e.child(div().flex_none().px(12).py(8).border_t(1).border_color(t.border).text_size(11.5).text_color(t.ansi1).child(this.note)));
  }
}
