// Memory: how hard macOS is pressed for memory, and what is using it. With props
// {view: "status"} it is the status bar's chip (pressure as a colored dot, the share in
// use, swap once it is sizable), which opens the full list when clicked and closes it when
// clicked again, and warns once when pressure turns critical. Without props it is that list:
// apps summed over their processes, developer processes (test runners, dev servers, agents)
// one by one, each of yours with a Stop button.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar } from "gpui-base";
import { exec, theme, window, props, openOverlay, closeOverlay, notify, checking } from "herdr";

const STATUS_EVERY = 5000, LIST_EVERY = 4000, TOP = 60;
const LIST_WIDTH = 440, LIST_HEIGHT = 500;
// macOS's kern.memorystatus_vm_pressure_level.
const PRESSURE = { 1: "Normal", 2: "Warning", 4: "Critical" };
const GB = 1024 ** 3, MB = 1024 ** 2;
const size = (bytes) => bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / MB))} MB`;
const UNIT = { B: 1, K: 1024, M: MB, G: GB };
// The open list's overlay id, shared with the chip (another copy) so a second click closes it.
// A press on the chip is also a press outside the popup, which closes it, possibly before the
// chip hears the press: `closedAt` tells the chip that press closed the list, so it doesn't
// open it again.
const popup = globalThis[Symbol.for("herdr.memoryPopup.v1")] ??= { id: null, closedAt: 0 };

async function readPressure() {
  const r = await exec("sysctl", ["-n", "kern.memorystatus_vm_pressure_level", "kern.memorystatus_level", "hw.memsize", "vm.swapusage"], { timeout: 5000 });
  const [level, free, total, swap = ""] = r.stdout.trim().split("\n");
  const mb = (key) => Number(new RegExp(`${key} = ([\\d.]+)M`).exec(swap)?.[1] ?? 0) * MB;
  return { level: Number(level), used: 100 - Number(free), total: Number(total), swapUsed: mb("used"), swapTotal: mb("total") };
}

// What a process is, from its command line: the tool a developer would name.
const TOOLS = [
  [/vitest/, "vitest"], [/\bjest\b/, "jest"], [/\bvite\b/, "vite"], [/next-server|\bnext (dev|start)/, "Next.js"],
  [/tsserver|typescript-language-server/, "TypeScript server"], [/\btsc\b/, "tsc"], [/eslint/, "ESLint"],
  [/pytest/, "pytest"], [/uvicorn/, "uvicorn"], [/gunicorn/, "gunicorn"], [/celery/, "celery"], [/manage\.py runserver/, "Django"],
  [/playwright/, "Playwright"], [/pyright|basedpyright/, "Pyright"], [/ruff server/, "Ruff"], [/mcp/i, "MCP server"],
];
const base = (p) => p.split("/").pop();
function describe(command) {
  const args = command.split(/\s+/), exe = base(args[0]);
  if (exe === "claude") return "Claude Code";
  const tool = TOOLS.find(([re]) => re.test(command));
  if (tool) return tool[1];
  const script = args.slice(1).find((a) => !a.startsWith("-"));
  return /^(node|python[\d.]*|ruby|java|bun|deno|uv)$/.test(exe) && script ? `${exe} ${base(script)}` : exe;
}

// A Docker VM is labelled as one: OrbStack's helper holds OrbStack's VM (else listed as just
// "OrbStack"), and a Virtualization-framework VM (Docker Desktop, Colima, Lima) is an XPC
// service under /System, which would otherwise sum into "macOS".
const VMS = [[/\/OrbStack\.app\//, "Docker (OrbStack)"], [/com\.apple\.Virtualization\.VirtualMachine/, "Virtual machines (Docker Desktop, Colima)"]];

// Where a process belongs: a VM, its app (the first .app in its path), macOS, or itself.
function owner(command) {
  const vm = VMS.find(([re]) => re.test(command));
  if (vm) return { group: vm[1] };
  const app = /\/([^/]+)\.app\//.exec(command)?.[1];
  if (app) return { group: app };
  if (/^\/(System|usr\/libexec|usr\/sbin|sbin|Library\/Apple)\//.test(command) || /^\(?(kernel_task|launchd)\b/.test(command)) return { group: "macOS" };
  return null;
}

const elapsed = (etime) => {
  const m = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(etime.trim());
  if (!m) return "";
  const days = Number(m[1] ?? 0), hours = Number(m[2] ?? 0), mins = Number(m[3]);
  return days ? `${days} d` : hours ? `${hours} h` : `${Math.max(1, mins)} min`;
};

// Every process's memory footprint (top's MEM, what Activity Monitor shows), with their owners
// and command lines from ps: apps summed over all their processes (a browser's or Slack's many
// small helpers included, which a top-60 cut left out), the rest one row each; the TOP rows
// using the most. Reading every process costs top and ps no more than 60.
async function readProcesses(uid) {
  const top = await exec("top", ["-l", "1", "-o", "mem", "-stats", "pid,mem"], { timeout: 10000 });
  const mem = new Map();
  for (const line of top.stdout.split("\n")) {
    const m = /^\s*(\d+)\s+([\d.]+)([BKMG])[+-]?\s*$/.exec(line);
    if (m) mem.set(m[1], Number(m[2]) * UNIT[m[3]]);
  }
  if (!mem.size) return [];
  const ps = await exec("ps", ["-axo", "pid=,uid=,etime=,command="], { timeout: 5000 });
  const groups = new Map(), rows = [];
  for (const line of ps.stdout.split("\n")) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
    if (!m) continue;
    const [, pid, owned, etime, command] = m;
    if (!mem.has(pid)) continue;
    const bytes = mem.get(pid);
    const home = owner(command);
    if (home) {
      const g = groups.get(home.group) ?? { key: `app-${home.group}`, name: home.group, bytes: 0, count: 0 };
      g.bytes += bytes; g.count += 1; groups.set(home.group, g);
      continue;
    }
    // Herdr's own processes are never offered for stopping: they hold the terminals.
    const mine = owned === uid && !/herdr/i.test(command) && base(command.split(/\s+/)[0]) !== "hc";
    rows.push({ key: `pid-${pid}`, pid, name: describe(command), command, bytes, age: elapsed(etime), stoppable: mine });
  }
  for (const g of groups.values()) rows.push({ ...g, detail: `${g.count} ${g.count === 1 ? "process" : "processes"}` });
  return rows.sort((a, b) => b.bytes - a.bytes).slice(0, TOP);
}

export default class Memory extends View {
  init(_props, cx) {
    this.status = props()?.view === "status";
    this.pressure = null; this.rows = null; this.error = null; this.reading = false;
    this.confirm = null; this.stopped = new Map(); this.uid = null; this.warned = false;
    if (checking()) return;
    if (props()?.overlay) popup.id = props().overlay;
    this.tick(cx);
    cx.timer.every(this.status ? STATUS_EVERY : LIST_EVERY, (cx) => this.tick(cx));
  }

  close() {
    if (popup.id === props()?.overlay) { popup.id = null; popup.closedAt = Date.now(); }
  }

  // The chip reads three times less often while the window is in the background, not at all
  // while it can't be seen (minimized, covered, the display asleep), and redraws only when what
  // it shows changed: every redraw redraws the whole window.
  tick(cx) {
    if (this.reading) return;
    if (this.status && window()?.visible === false) return;
    if (this.status && window()?.active === false && Date.now() - (this.at ?? 0) < STATUS_EVERY * 3) return;
    this.reading = true; this.at = Date.now();
    const before = this.status ? JSON.stringify([this.pressure, this.error]) : null;
    cx.spawn(async (cx) => {
      try {
        this.pressure = await readPressure();
        if (this.status) this.warn();
        else {
          this.uid ??= (await exec("id", ["-u"])).stdout.trim();
          this.rows = await readProcesses(this.uid);
        }
        this.error = null;
      } catch (e) { this.error = String(e?.message ?? e); }
      finally {
        this.reading = false;
        if (!this.status || JSON.stringify([this.pressure, this.error]) !== before) cx.notify();
      }
    });
  }

  // Once per spell of critical pressure, never for "warning", which 8 GB Macs sit in often.
  warn() {
    if (this.pressure.level >= 4 && !this.warned) {
      this.warned = true;
      notify({ title: "Memory is critically low", body: "Click to see what's using it.", level: "warning", timeout: 30000, action: { name: "mod.open", args: { name: "memory" } } });
    }
    if (this.pressure.level <= 1) this.warned = false;
  }

  tone(t) {
    const level = this.pressure?.level;
    return level >= 4 ? t.ansi1 : level >= 2 ? t.ansi3 : t.ansi2;
  }

  render() {
    const t = theme();
    return this.status ? this.chip(t) : this.list(t);
  }

  chip(t) {
    const p = this.pressure, bar = h_flex().size_full().min_w(0).px(12).gap(6).items_center().justify_end().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted);
    if (!p) return bar;
    const swap = p.swapUsed >= GB ? ` · swap ${size(p.swapUsed)}` : "";
    const tip = `Memory pressure: ${PRESSURE[p.level] ?? "unknown"}. ${p.used}% of ${size(p.total)} in use${p.swapTotal ? `, ${size(p.swapUsed)} of ${size(p.swapTotal)} swap` : ""}. Click for what's using it.`;
    return bar.child(h_flex().id("mem-chip").min_w(0).gap(6).items_center().cursor_pointer().tooltip(tip).accessibility_label(tip)
      .hover((s) => s.text_color(t.foreground))
      // A popup opens with its top-left corner at `at`, so at the pointer it would hang
      // below the window from down here: it opens above the press, reaching left of it.
      // (A click carries no position; the press before it does, window-relative.)
      .on_mouse_down("left", (e) => { this.pressedAt = e.position; this.closing = Boolean(popup.id) || Date.now() - popup.closedAt < 200; })
      .on_click(() => {
        if (this.closing) { if (popup.id) closeOverlay(popup.id); return; }
        const p = this.pressedAt ?? { x: LIST_WIDTH, y: LIST_HEIGHT + 24 };
        const height = Math.max(240, Math.min(LIST_HEIGHT, p.y - 22));
        popup.id = openOverlay({ mod: "memory", kind: "popup", width: LIST_WIDTH, height, props: { height },
          at: { x: Math.max(8, p.x + 60 - LIST_WIDTH), y: Math.max(8, p.y - height - 14) } });
      })
      .child(div().size(7).flex_none().rounded(4).bg(this.tone(t)))
      .child(div().flex_none().when(p.level >= 2, (el) => el.text_color(this.tone(t))).child(`Memory ${p.used}%`))
      .when(Boolean(swap), (el) => el.child(div().min_w(0).truncate().text_color(t.dim).child(swap))));
  }

  // Stop asks once (the button turns into "Stop it?"), then sends SIGTERM; a process still
  // there a few seconds later is offered a forced stop (SIGKILL), asked the same way.
  stop(row, cx) {
    const forced = this.stopped.has(row.pid) && Date.now() - this.stopped.get(row.pid) > 3000;
    if (this.confirm !== row.pid) {
      this.confirm = row.pid;
      cx.timer.after(4000, (cx) => { if (this.confirm === row.pid) { this.confirm = null; cx.notify(); } });
      return cx.notify();
    }
    this.confirm = null;
    this.stopped.set(row.pid, Date.now());
    cx.spawn(async (cx) => {
      try { await exec("kill", [forced ? "-KILL" : "-TERM", row.pid]); } catch { /* gone already */ }
      this.tick(cx);
    });
    cx.notify();
  }

  row(r, t) {
    const sent = this.stopped.get(r.pid), forced = sent && Date.now() - sent > 3000, asking = this.confirm === r.pid;
    const label = asking ? (forced ? "Force stop?" : "Stop it?") : sent && !forced ? "Stopping…" : forced ? "Force stop" : "Stop";
    return h_flex().id(`mem-${r.key}`).min_h(40).flex_none().px(10).gap(10).items_center().rounded(7).hover((s) => s.bg(t.hover))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().min_w(0).truncate().child(r.name))
        .child(div().min_w(0).truncate().text_size(11).text_color(t.dim)
          .child(r.pid ? [r.age && `running ${r.age}`, `pid ${r.pid}`].filter(Boolean).join(" · ") : r.detail)))
      .child(div().flex_none().text_size(12).text_color(r.bytes >= GB ? t.foreground : t.muted).child(size(r.bytes)))
      .when(Boolean(r.stoppable), (el) => el.child(div().id(`mem-stop-${r.pid}`).w(78).h(24).flex_none().flex().items_center().justify_center().rounded(6)
        .text_size(11.5).cursor_pointer().border_1()
        .border_color(asking ? t.ansi1 : t.border).text_color(asking || forced ? t.ansi1 : t.muted)
        .when(asking, (b) => b.bg(t.ansi1).text_color(t.background))
        .hover((s) => s.bg(t.selected)).tooltip(r.command.length > 300 ? `${r.command.slice(0, 300)}…` : r.command)
        .on_click((_e, cx) => this.stop(r, cx)).child(label)));
  }

  list(t) {
    const p = this.pressure;
    // A popup is as tall as its content, which would leave the list (which fills what is
    // left) no room at all: the list is given the height the popup was opened with.
    const root = v_flex().id("memory").w_full().h(props()?.height ?? LIST_HEIGHT).min_h(0).bg(t.background).text_color(t.foreground).text_size(13);
    const header = v_flex().flex_none().px(14).py(12).gap(4).border_b(1).border_color(t.border)
      .child(h_flex().gap(8).items_center()
        .child(div().font_semibold().child("Memory"))
        .when(Boolean(p), (el) => el.child(div().px(6).py(1).rounded(4).border_1().border_color(this.tone(t)).text_size(10.5).text_color(this.tone(t)).child(PRESSURE[p.level] ?? "Unknown"))))
      .when(Boolean(p), (el) => el.child(div().text_size(12).text_color(t.muted)
        .child(`${p.used}% of ${size(p.total)} in use${p.swapTotal ? ` · swap ${size(p.swapUsed)} of ${size(p.swapTotal)}` : ""}`)));
    if (this.error && !this.rows) return root.child(header).child(div().p(14).text_size(12).text_color(t.ansi1).child(this.error));
    if (!this.rows) return root.child(header).child(div().p(14).text_size(12).text_color(t.dim).child("Reading processes…"));
    return root.child(header)
      .child(div().flex_1().min_h(0).relative()
        .child(v_flex().id("mem-list").absolute().inset_0().overflow_y_scroll().p(6).children(this.rows.map((r) => this.row(r, t))))
        .child(Scrollbar.vertical("mem-list").absolute().inset_0()))
      .child(div().flex_none().px(14).py(8).border_t(1).border_color(t.border).text_size(11).text_color(t.dim)
        .child("Apps are summed over their processes. Stop is offered for your own processes outside apps."));
  }
}
