// Modified from Herdr's built-in `agents` mod (Apache License 2.0, see LICENSES/Apache-2.0.txt).
// The agents under each space in the sidebar: every agent of a space, joined to the space's
// avatar by tree lines, and under each agent the terminals it started and the sub-agents
// running inside its Claude session (see claudeAgents). An agent that reports no state is
// listed too, from its pane (see silentAgents).

import { div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, focused, run, setAgentOrder, knownAgents, openOverlay } from "herdr";
import { MENU } from "./menu.js";
import { openChat, closeChat, shownChat } from "./chat.js";

// Drops what an agent puts before its title: a status glyph or spinner and the separator
// after it ("✦  Working", "⠋ - Thinking"), and Codex's blinking "[ ! ] " / "[ . ] " mark.
// Stops at an opening bracket or quote, so a title that starts with one ("[web] login") keeps it,
// and at an emoji ("🔴 login", "❤️ deploy"), except for known status marks.
const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]️?(?=\s)|(?!(?:\p{Emoji}️|[#*]⃣))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

function leadPanes(all) {
  const leads = new Map();
  for (const p of all) {
    if (!p.terminal) continue;
    const current = leads.get(p.tab);
    // First agent, else first focused terminal, else first terminal in the tab.
    if (!current || (!current.program?.agent && (p.program?.agent || (!current.focused && p.focused)))) leads.set(p.tab, p);
  }
  return leads;
}

function title(tab, l) {
  const prog = l?.program?.name;
  const live = clean(l?.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((l?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== (l?.terminal ?? l?.address) && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== l?.program?.key;
  return (tab.name === prog || !tab.named) && telling ? live : tab.name;
}

// Sub-agents running inside the Claude session of terminal `addr`, from the labels the Claude
// Code plugin claude-mods/background-agents keeps on it: claude.agent.<id>=<start s>|<type>
// and, once known, claude.agentdesc.<id>=<description> and claude.agentmodel.<id>=<model>.
// They run inside the claude process, so they have no terminal of their own. One ended without
// its SubagentStop hook leaves a label behind: past STALE it no longer counts.
const AGENT = "claude.agent.";
const DESC = "claude.agentdesc.";
const AGENT_MODEL = "claude.agentmodel.";
// The session's own model, from the same plugin.
const MODEL = "claude.model";
// "1" while the session's prompt box holds unsent text (claude-mods/draft-flag).
const DRAFT = "claude.draft";
const STALE = 6 * 3600000;

// "claude-opus-5-5" reads "Opus 5.5", "claude-haiku-4-5-20251001" "Haiku 4.5"; an id in
// another shape shows as it is.
export function modelName(id) {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(id ?? "");
  if (!m) return id || null;
  return `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
}

function claudeAgents(all, addr) {
  const labels = all.find((k) => k.address === addr && k.state === "live")?.labels ?? {};
  const now = Date.now();
  return Object.entries(labels).flatMap(([key, value]) => {
    if (!key.startsWith(AGENT)) return [];
    const id = key.slice(AGENT.length);
    const [start, type] = value.split("|"), at = Number(start) * 1000;
    if (!(at > 0) || now - at >= STALE) return [];
    return [{ address: `${addr}#${id}`, owner: addr, claude: true, type: type || "agent", name: labels[DESC + id] || type || "agent", model: labels[AGENT_MODEL + id] ?? null, at, status: "working", state: "live" }];
  }).sort((x, y) => x.at - y.at);
}

// Every terminal's Claude labels, to redraw when they change.
export const claudeKey = () => terminals()
  .map((k) => Object.entries(k.labels ?? {}).filter(([key]) => key.startsWith("claude.agent") || key === MODEL || key === DRAFT).map(([key, value]) => (key === MODEL ? `${key}=${value}` : key)).join(","))
  .join("|");

// Agent programs that report no state, which agents() leaves out: each one's pane stands in
// for it. Claude asks the terminal once, as it starts, whether it takes reports, and gives up
// after 2 s; one that started on a busy machine (several resumed at once after a boot) never
// reports, however long it runs. A pane's `program.agent` is true only once it reports, so
// the program is told by its key, among `known`: the programs people start as agents.
// `tabAt`: each tab's space and place in it.
function silentAgents(ps, tabAt, listed, known) {
  return ps.flatMap((p) => {
    const at = tabAt.get(p.tab);
    if (!at || !p.terminal || !known.has(p.program?.key) || p.status || listed.has(p.terminal)) return [];
    return [{ address: p.terminal, pane: p.pane, space: at.space, tab: p.tab, status: null, app: p.app, program: p.program, title: p.title, focused: p.focused, silent: true }];
  });
}

const SILENT = "Not reporting its state. Quit it and start it again to see when it works or needs you.";

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
// A sub-agent without a pane isn't in agents(): its raw word, error counting as
// blocked. It's never done: it reports to its parent, and the parent's done is the news.
// A kept sub-agent (one with a pane) is in agents() too: it keeps its own status, done included.
const kidStatus = (k, listed) => {
  if (listed.has(k.address)) return listed.get(k.address);
  const s = k.status;
  return s === "error" ? "blocked" : s === "done" ? "idle" : s;
};
const top = (statuses) => statuses.reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// The agent's icon from the app's program table: a one-color glyph or a picture.
function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

// An agent's state at the end of its row. compact: a ! for blocked where there's no room
// for "Needs you".
export function status(t, a, compact = false) {
  if (a.silent) return div().size(14).flex_none().text_size(10.5).text_color(t.dim).flex().items_center().justify_center().child("?");
  const color = t[a.status] ?? t.dim;
  if (a.status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).mx(1).flex_none().text_color(t.working).spin(900);
  if (a.status === "blocked" && compact) return div().size(14).flex_none().rounded(4).bg(t.blocked + "26").text_size(10.5).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
  if (a.status === "blocked") return div().flex_none().px(6).h(18).rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).flex().items_center().child("Needs you");
  // Idle: a ring; done: a dot.
  if (a.status === "idle") return div().size(7).mx(3).flex_none().rounded(4).border(1.5).border_color(t.idle ?? t.dim);
  return div().size(7).mx(3).flex_none().rounded(4).bg(a.status === "done" ? color : t.dim + "00");
}

// The model a Claude session or sub-agent runs on, as a small chip; nothing until known.
function modelChip(t, id) {
  const name = modelName(id);
  if (!name) return null;
  return div().flex_none().px(4).h(16).flex().items_center().rounded(4).border(1).border_color(t.border)
    .text_size(10.5).text_color(t.dim).whitespace_nowrap().child(name);
}

// A pencil: the chat has text written and not sent.
export const pencil = (t, size) => svg("mods/workspace-chrome/square-pen.svg").size(size).flex_none().text_color(t.muted);

// One step of the tree lines in front of a row `h` tall, at depth `k`. ├ and └ join the row to
// the one above it (a space's avatar, an agent's icon): their line reaches up past the row's
// top to meet it. │ carries a line past this row to a later sibling; "" is a blank step.
// Each step's line sits under the middle of the icon one level up.
function line(t, kind, h, k) {
  const branch = kind === "├" || kind === "└";
  return v_flex().w(9).h(h).flex_none().mr(4).when(k > 0, (el) => el.ml(7))
    .child(div().h(Math.round(h / 2) + 6).mt(-6).flex_none()
      .when(Boolean(kind), (el) => el.border_l(1.5).border_color(t.input))
      .when(branch, (el) => el.border_b(1.5))
      .when(kind === "└", (el) => el.rounded_bl(6)))
    .child(div().flex_1()
      .when(kind === "├" || kind === "│", (el) => el.border_l(1.5).border_color(t.input)));
}

// Where a space's tree lines start, from the row's left edge: under its avatar, or under
// a worktree space's branch icon.
export const SPACE_LINE = 16;
export const WORKTREE_LINE = 36;

export class AgentTree {
  constructor() {
    this.folded = new Set(); // agents whose sub-agents are folded away
    this.bySpace = new Map();
    this.listed = new Map();
    this.names = new Map();
    this.all = [];
    this.now = Date.now();
    // Each agent's last state and when it changed (ms), kept across restarts.
    try { this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}"); } catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    this.key = claudeKey();
    // Keys of the programs people start as agents ("claude", "codex"); clearing `key` redraws.
    this.known = new Set();
    knownAgents().then((list) => { this.known = new Set(list.map((p) => p.key)); this.key = null; }).catch(() => {});
  }

  // True when a Claude session's labels changed since the last look: a label change may
  // not redraw the mod by itself.
  labelsChanged() {
    const key = claudeKey();
    if (key === this.key) return false;
    this.key = key;
    return true;
  }

  // Stamps agents whose state changed. Done and idle count as one: looking at a
  // finished agent turns done into idle, and looking isn't the agent doing anything.
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty) return;
    // Gone and old: the list alone is empty right after a start.
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  // Live sub-agents of `addr`, depth first, each with the tree lines in front of it: the
  // terminals it started, then the sub-agents inside its Claude session.
  tree(addr, lead = []) {
    const kids = [...this.all.filter((k) => k.parent === addr && k.state === "live"), ...claudeAgents(this.all, addr)];
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [
        { t: k, lines: [...lead, last ? "└" : "├"] },
        ...this.tree(k.address, [...lead, last ? "" : "│"]),
      ];
    });
  }

  // Reads the agents once per render: each space's agents in the app's order (space, tab,
  // pane), without a kept sub-agent, which its parent's tree shows, and what each row reads.
  // `ps`, `sp`: panes() and spaces(), read once by the caller.
  prepare(ps, sp) {
    const reported = agents();
    this.listed = new Map(reported.map((a) => [a.address, a.status]));
    this.all = terminals();
    this.now = Date.now();
    this.track(reported, this.now);
    const tabAt = new Map(sp.flatMap((s) => s.tabs.map((tab, i) => [tab.id, { space: s.id, index: i }])));
    const silent = silentAgents(ps, tabAt, this.listed, this.known);
    // A silent one goes where its pane is: by tab, then by pane.
    const paneAt = new Map(ps.map((p, i) => [p.pane, i]));
    const place = (a) => [tabAt.get(a.tab)?.index ?? 0, paneAt.get(a.pane) ?? 0];
    const list = silent.length
      ? [...reported, ...silent].sort((x, y) => place(x)[0] - place(y)[0] || place(x)[1] - place(y)[1])
      : reported;
    const nested = new Set(list.flatMap((a) => this.tree(a.address).map((s) => s.t.address)));
    const shown = list.filter((a) => !nested.has(a.address));
    this.bySpace = new Map();
    for (const a of shown) {
      if (!this.bySpace.has(a.space)) this.bySpace.set(a.space, []);
      this.bySpace.get(a.space).push(a);
    }
    // A row reads the tab someone named or the agent's own title, never an automatic tab
    // number (the program's name instead) unless two rows in a space would read the same.
    const tabCounts = new Map();
    for (const a of shown) tabCounts.set(a.tab, (tabCounts.get(a.tab) ?? 0) + 1);
    const leads = leadPanes(ps);
    const tabs = new Map(sp.flatMap((s) => s.tabs).map((tab) => [tab.id, tab]));
    const label = new Map(shown.map((a) => {
      const tab = tabs.get(a.tab);
      const many = tabCounts.get(a.tab) > 1;
      return [a.address, tab ? title(many ? { ...tab, named: false } : tab, many ? a : leads.get(a.tab)) : (a.title || a.program?.name || "")];
    }));
    const number = (a) => /^\d+$/.test(label.get(a.address));
    const numbered = {};
    for (const a of shown) if (number(a)) numbered[a.space] = (numbered[a.space] ?? 0) + 1;
    this.names = new Map(shown.map((a) => [a.address, number(a) && numbered[a.space] === 1 ? a.program?.name || label.get(a.address) : label.get(a.address)]));
  }

  count(space) {
    return this.bySpace.get(space)?.length ?? 0;
  }

  // The most urgent state among a space's agents and their sub-agents, for a folded space.
  urgent(space) {
    return top((this.bySpace.get(space) ?? []).flatMap((a) => [a.status, ...this.tree(a.address).map((s) => kidStatus(s.t, this.listed))]));
  }

  // Whether any of a space's chats has a draft, for a folded space.
  drafting(space) {
    const here = new Set((this.bySpace.get(space) ?? []).map((a) => a.address));
    return this.all.some((k) => here.has(k.address) && k.labels?.[DRAFT]);
  }

  // agent.next, agent.prev and agent.select go through the agents in the order the list shows.
  order(spaceIds) {
    setAgentOrder(spaceIds.flatMap((id) => (this.bySpace.get(id) ?? []).map((a) => a.address)));
  }

  // The rows under a space whose tree lines start `base` px in.
  rows(t, space, base) {
    const list = this.bySpace.get(space) ?? [];
    return list.flatMap((a, i) => {
      const last = i === list.length - 1;
      const subs = this.tree(a.address, [last ? "" : "│"]);
      const r = this.row(t, a, last ? "└" : "├", base, subs);
      return this.folded.has(a.address) ? [r] : [r, ...subs.map((s) => this.subRow(t, s, base))];
    });
  }

  // An agent's right-click menu (menu.js): Mark as unread or read, Close chat.
  menu(a) {
    openOverlay({ mod: "spaces-tree", kind: "popup", at: "pointer", width: MENU.width, height: MENU.height,
      props: { menu: { terminal: a.address, pane: a.pane, tab: a.tab, name: this.names.get(a.address) ?? "" } } });
  }

  // The fold chevron; folded, the count too, colored by the most urgent one.
  fold(t, a, subs) {
    const open = !this.folded.has(a.address);
    const worst = top(subs.map((s) => kidStatus(s.t, this.listed)));
    return div()
      .id(`fold-${a.address}`)
      .flex_none()
      .h(18)
      .px(3)
      .gap(3)
      .flex()
      .items_center()
      .rounded(4)
      .text_size(11)
      .text_color(open ? t.dim : (t[worst] ?? t.dim))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(open ? "Hide its sub-agents" : "Show its sub-agents")
      .on_click((_e, cx) => {
        cx.stop_propagation();
        open ? this.folded.add(a.address) : this.folded.delete(a.address);
        cx.notify();
      })
      .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none())
      .when(!open, (el) => el.child(String(subs.length)));
  }

  row(t, a, kind, base, subs) {
    const pic = icon(a.program, 16, t.foreground);
    const when = a.silent ? 0 : this.changed[a.address]?.at ?? 0;
    const idle = (a.silent || a.status === "idle") && !a.focused;
    // An agent on another machine (`vps/t7`) says which.
    const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
    const labels = this.all.find((k) => k.address === a.address)?.labels;
    const chip = modelChip(t, labels?.[MODEL]);
    return h_flex()
      .id(`ag-${a.address}`)
      .pl(base)
      .pr(8)
      .h(30)
      .flex_none()
      .rounded(8)
      .items_center()
      .when(a.focused, (el) => el.bg(t.selected))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => { closeChat(); run("pane.focus", { pane: a.pane }); })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.menu(a); })
      .when(Boolean(a.silent), (el) => el.tooltip(SILENT))
      .child(line(t, kind, 30, 0))
      .when(Boolean(pic), (el) => el.child(div().flex_none().mr(8).child(pic)))
      .child(div().flex_1().min_w(0).mr(6).truncate().text_color(idle ? t.muted : t.foreground).child(this.names.get(a.address) ?? ""))
      .when(Boolean(labels?.[DRAFT]), (el) => el.child(div().id(`draft-${a.address}`).flex_none().mr(6).tooltip("Has a draft you haven't sent").child(pencil(t, 12))))
      .when(Boolean(chip), (el) => el.child(div().flex_none().mr(6).child(chip)))
      .when(Boolean(machine), (el) => el.child(div().flex_none().mr(6).text_size(10).text_color(t.dim).child(machine)))
      .when(subs.length > 0, (el) => el.child(div().flex_none().mr(4).child(this.fold(t, a, subs))))
      .when(Boolean(when), (el) => el.child(div().flex_none().mr(6).text_size(11).text_color(t.dim).child(duration(this.now - when))))
      .child(status(t, a));
  }

  subRow(t, s, base) {
    const k = s.t;
    const st = kidStatus(k, this.listed);
    const pic = k.claude ? svg("icons/agent.svg").size(14).flex_none().text_color(t.muted) : icon(k.program, 14, t.foreground);
    const on = k.address === focused()?.agent || k.address === shownChat();
    const ran = k.claude ? duration(Date.now() - k.at) : null;
    const chip = k.claude ? modelChip(t, k.model) : null;
    return h_flex()
      .id(`sub-${k.address}`)
      .pl(base)
      .pr(8)
      .rounded(8)
      .h(26)
      .flex_none()
      .items_center()
      .text_size(12.5)
      .when(on, (el) => el.bg(t.raised))
      .hover((el) => el.bg(t.hover))
      .cursor_pointer()
      // A Claude sub-agent has no terminal to show: its chat, read from its transcript (chat.js).
      .on_click(() => (k.claude ? openChat(k) : this.listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : run("terminal.peek", { terminal: k.address })))
      .when(k.claude, (el) => el.tooltip(`${k.type} sub-agent${k.model ? ` on ${modelName(k.model)}` : ""}, running for ${ran}. Click to read its chat`))
      .children(s.lines.map((l, i) => line(t, l, 26, i)))
      .when(Boolean(pic), (el) => el.child(div().flex_none().mr(8).child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_color(on ? t.foreground : t.muted).child(k.name || k.template || k.program?.name || k.address))
      .when(Boolean(chip), (el) => el.child(div().flex_none().ml(6).child(chip)))
      .when(Boolean(ran), (el) => el.child(div().flex_none().ml(6).mr(6).text_size(11).text_color(t.dim).child(ran)))
      .child(status(t, { status: st }, true));
  }

  // On the sidebar's rail: a small cell per agent, its icon and its state.
  compact(t, space) {
    const drafts = new Set(this.all.filter((k) => k.labels?.[DRAFT]).map((k) => k.address));
    return (this.bySpace.get(space) ?? []).map((a) => h_flex()
      .id(`ag-${a.address}`)
      .w(32)
      .h(22)
      .rounded(6)
      .gap(3)
      .justify_center()
      .items_center()
      .when(a.focused, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click(() => { closeChat(); run("pane.focus", { pane: a.pane }); })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.menu(a); })
      .tooltip(`${this.names.get(a.address) ?? ""}${a.silent ? " (not reporting its state)" : ""}${drafts.has(a.address) ? " (unsent draft)" : ""}`)
      .child(icon(a.program, 12, t.foreground) ?? div())
      // No room for both: the pencil takes the place of the idle ring only.
      .child(drafts.has(a.address) && a.status === "idle" ? pencil(t, 11) : status(t, a, true)));
  }
}
