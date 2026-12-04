// MCP connectors: the MCP servers Claude Code has in the focused terminal's project, at the
// bottom of the left sidebar, each with whether it connects. `claude mcp list` is the source,
// run in the project's root (its git root, else the terminal's folder), since project and
// local servers only list there. It dials every server, so a check takes ~15 s and starts
// each stdio server once: it runs for a project with no reading younger than EVERY, while the
// window shows, and from the header's refresh button; readings are kept per project. Servers
// that wait on a sign-in or are off fold into one line under the list. The block sizes itself
// to the list, up to MAX px, and its header folds it. A click on a server opens Claude Code's
// /mcp menu in a tab of its own in that project (/mcp can't open on one server), never in a
// chat the person has open, where it would land in their draft.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, home, theme, window, layout, focused, spaces, run, notify, checking } from "herdr";

const BLOCK = "sidebar-mcp";
const EVERY = 30 * 60000, TICK = 2000, TIMEOUT = 120000;
// Projects whose last reading is kept; the oldest goes first.
const KEEP = 8;
// Tallest the block grows before the list scrolls; the spaces tree above needs the rest.
const MAX = 240;
// The block's padding and header, which `fit` adds to the list's own height.
const PAD_TOP = 7, PAD_BOTTOM = 10, HEADER = 18, GAP = 4, NARROW_PX = 44;

// One line of `claude mcp list`: `<name>: <url or command> - <mark> <status>`. A plugin's
// server is named `plugin:<plugin>:<server>`, so the name ends at the first ": ".
const LINE = /^(.+?): (.*) - ([✔✓✗!⊘])\s*(.*)$/u;
// What each state shows: dot colour (a theme key), a short word beside the name, and
// whether it counts as in use (listed) or waits (folded into the line below the list).
const STATES = {
  ok: { color: "ansi2", word: "", used: true },
  warn: { color: "ansi3", word: "no tools", used: true },
  failed: { color: "ansi1", word: "failed", used: true },
  auth: { color: "dim", word: "sign in", used: false },
  off: { color: "dim", word: "off", used: false },
};

function stateOf(mark, status) {
  if (mark === "✔" || mark === "✓") return "ok";
  if (mark === "✗") return "failed";
  if (mark === "⊘") return "off";
  return /^needs auth/i.test(status) ? "auth" : "warn";
}

// Where a server is, without a URL's path or query (which can carry a key): the origin, or
// a command's program.
function whereOf(target) {
  const url = target.match(/https?:\/\/[^\s/?#]+/);
  if (url) return url[0];
  return target.split(/\s+/)[0] ?? "";
}

function parse(stdout) {
  const servers = [];
  for (const line of stdout.split("\n")) {
    const m = line.trim().match(LINE);
    if (!m) continue;
    const [, name, target, mark, status] = m;
    servers.push({ name, label: name.replace(/^claude\.ai /, ""), where: whereOf(target), state: stateOf(mark, status), status: status.trim() });
  }
  return servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
}

async function rootOf(cwd) {
  try {
    const out = await exec("git", ["-C", cwd, "rev-parse", "--show-toplevel"], { timeout: 5000 });
    if (out.code === 0 && out.stdout.trim()) return out.stdout.trim();
  } catch { /* not a repo, or git missing: the folder itself */ }
  return cwd;
}

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* kept for this run only */ }
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;
const tilde = (path) => path.startsWith(home()) ? `~${path.slice(home().length)}` : path;

function ago(ms) {
  const mins = Math.round(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

export default class McpConnectors extends View {
  init(_props, cx) {
    // Readings by project root, so a restart or a switch back lists at once.
    this.results = load("results", {});
    this.root = load("root", home());
    this.folded = load("folded", false);
    this.showWaiting = false;
    this.running = null;
    this.error = null;
    this.cwd = null;
    this.listHeight = 0;
    if (checking()) return;
    cx.timer.every(TICK, (cx) => this.tick(cx));
    this.tick(cx);
  }

  // Follows the focused local terminal's project, and checks one whose reading is missing or old.
  tick(cx) {
    const f = focused();
    if (f?.terminal && !f.terminal.includes("/") && f.cwd && f.cwd !== this.cwd) {
      this.cwd = f.cwd;
      cx.spawn(async (cx) => {
        const root = await rootOf(f.cwd);
        if (root === this.root) return;
        this.root = root;
        save("root", root);
        cx.notify();
      });
    }
    if (this.running || window()?.visible === false) return;
    const reading = this.results[this.root];
    if (!reading || Date.now() - reading.at >= EVERY) cx.spawn((cx) => this.check(cx, this.root));
  }

  async check(cx, root) {
    if (this.running) return;
    this.running = root;
    cx.notify();
    try {
      const out = await exec("claude", ["mcp", "list"], { cwd: root, timeout: TIMEOUT });
      const servers = parse(out.stdout);
      if (out.code !== 0 && servers.length === 0) throw new Error(out.stderr.trim() || `claude mcp list exited ${out.code}`);
      const kept = Object.entries({ ...this.results, [root]: { at: Date.now(), servers } })
        .sort(([, a], [, b]) => b.at - a.at).slice(0, KEEP);
      this.results = Object.fromEntries(kept);
      if (this.error?.root === root) this.error = null;
      save("results", this.results);
    } catch (e) {
      // Kept as a reading too, so the tick doesn't retry it every 2 s.
      this.error = { root, message: String(e?.message ?? e) };
      this.results = { ...this.results, [root]: { ...this.results[root], at: Date.now(), servers: this.results[root]?.servers ?? [] } };
    }
    this.running = null;
    cx.notify();
  }

  // Changes the block only when its content's height does: every resize is saved with the layout.
  fit() {
    const want = narrow() ? NARROW_PX
      : Math.min(MAX, PAD_TOP + HEADER + PAD_BOTTOM + (this.folded ? 0 : GAP + Math.ceil(this.listHeight)));
    const have = find(layout(), BLOCK)?.size?.px;
    if (have !== undefined && Math.abs(have - want) > 1) run("layout.resize", { id: BLOCK, px: want });
  }

  fold(cx) {
    this.folded = !this.folded;
    save("folded", this.folded);
    this.fit();
    cx.notify();
  }

  // One /mcp tab per project in the shown space: a second click replaces it, so its menu is
  // open again rather than wherever the last one was left.
  openMcp() {
    const name = `MCP · ${tilde(this.root).split("/").pop()}`;
    const old = spaces().find((s) => s.active)?.tabs.find((tab) => tab.named && tab.name === name);
    try {
      if (old) run("tab.close", { id: old.id });
      run("tab.new", { name, folder: this.root, argv: ["claude", "/mcp"] });
    } catch (e) {
      notify({ title: "/mcp not opened", body: String(e?.message ?? e), level: "error" });
    }
  }

  tip(s) {
    const state = { ok: "Connected", auth: "Needs sign-in", off: "Turned off" }[s.state] ?? s.status;
    return `${s.name}\n${s.where}\n${state}\nClick: open /mcp`;
  }

  row(t, s, index) {
    const spec = STATES[s.state];
    return h_flex().id(`mcp-row-${index}`).h(20).gap(8).items_center().tooltip(this.tip(s))
      .cursor_pointer().rounded(4).mx(-4).px(4).hover((el) => el.bg(t.hover))
      .on_click(() => this.openMcp())
      .child(div().size(6).flex_none().rounded(3).bg(t[spec.color]))
      .child(div().flex_1().min_w(0).truncate().text_color(spec.used ? t.foreground : t.muted).child(s.label))
      .when(Boolean(spec.word), (el) => el.child(div().flex_none().text_size(11).text_color(s.state === "failed" ? t.ansi1 : t.dim).child(spec.word)));
  }

  render() {
    const t = theme(), reading = this.results[this.root], servers = reading?.servers ?? [];
    const busy = this.running === this.root, error = this.error?.root === this.root ? this.error.message : null;
    const used = servers.filter((s) => STATES[s.state].used), waiting = servers.filter((s) => !STATES[s.state].used);
    const broken = used.filter((s) => s.state !== "ok").length;
    const root = v_flex().id("mcp").size_full().bg(t.chrome).border_t(1).border_color(t.border).text_size(12);
    const where = `${tilde(this.root)}: ${reading ? `checked ${ago(Date.now() - reading.at)}` : "not checked yet"}.`;

    if (narrow()) {
      this.fit();
      const tip = [`MCP in ${tilde(this.root)}: ${used.length} in use`, ...used.map((s) => `${s.label}${STATES[s.state].word ? ` (${STATES[s.state].word})` : ""}`)].join("\n");
      return root.items_center().justify_center().tooltip(tip)
        .child(div().text_size(11).text_color(broken ? t.ansi3 : t.muted).child(`MCP ${used.length}`));
    }

    const refresh = div().id("mcp-refresh").size(18).flex_none().flex().items_center().justify_center().rounded(4)
      .text_color(t.dim).tooltip(this.running ? `Checking ${tilde(this.running)}…` : `${where} Check again`)
      .when(!this.running, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => cx.spawn((cx) => this.check(cx, this.root))))
      .child(svg("mods/mcp/refresh.svg").size(12).when(busy, (el) => el.spin(900)));
    const header = h_flex().h(HEADER).gap(6).items_center()
      .child(h_flex().id("mcp-fold").flex_1().min_w(0).gap(4).items_center().cursor_pointer()
        .tooltip(this.folded ? "Show the MCP connectors" : "Hide the list")
        .on_click((_e, cx) => this.fold(cx))
        .child(svg(`mods/mcp/chevron-${this.folded ? "right" : "down"}.svg`).size(12).flex_none().text_color(t.dim))
        .child(div().flex_none().text_size(11).font_semibold().text_color(t.muted).child("MCP connectors"))
        .when(servers.length > 0, (el) => el.child(div().min_w(0).truncate().text_size(11).text_color(broken ? t.ansi3 : t.dim)
          .child(broken ? `${used.length} · ${broken} with issues` : String(used.length)))))
      .when(Boolean(error), (el) => el.child(div().id("mcp-error").flex_none().text_size(11).text_color(t.ansi1)
        .tooltip(`The check failed: ${error}`).child("failed")))
      .child(refresh);

    if (this.folded) {
      this.fit();
      return root.px(12).pt(PAD_TOP).pb(PAD_BOTTOM).child(header);
    }

    const rows = used.map((s, i) => this.row(t, s, i));
    if (!servers.length) {
      rows.push(div().h(20).flex().items_center().text_size(11.5).text_color(t.dim)
        .child(busy || !reading ? "Checking the servers…" : error ? "Couldn't list them." : "None set up."));
    }
    if (waiting.length) {
      const auth = waiting.filter((s) => s.state === "auth").length, off = waiting.length - auth;
      const words = [auth && `${auth} need sign-in`, off && `${off} off`].filter(Boolean).join(" · ");
      rows.push(h_flex().id("mcp-waiting").h(20).gap(4).items_center().cursor_pointer().text_size(11).text_color(t.dim)
        .hover((s) => s.text_color(t.foreground))
        .tooltip(this.showWaiting ? "Hide them" : waiting.map((s) => s.label).join(", "))
        .on_click((_e, cx) => { this.showWaiting = !this.showWaiting; cx.notify(); })
        .child(svg(`mods/mcp/chevron-${this.showWaiting ? "down" : "right"}.svg`).size(10).flex_none())
        .child(div().child(words)));
      if (this.showWaiting) rows.push(...waiting.map((s, i) => this.row(t, s, used.length + i)));
    }

    return root.px(12).pt(PAD_TOP).pb(PAD_BOTTOM).gap(GAP).child(header)
      .child(div().id("mcp-scroll").flex_1().min_h(0).overflow_y_scroll()
        .child(v_flex().flex_none().on_size_change((size) => { this.listHeight = size.height; this.fit(); }).children(rows)));
  }
}
