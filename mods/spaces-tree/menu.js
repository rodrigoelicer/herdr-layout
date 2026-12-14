// An agent's right-click menu in the sidebar: a popup at the pointer, opened by agents.js with
// props { menu: { terminal, pane, tab, name } } and styled like Herdr's own menu.
//
// - Mark as unread / Mark as read. An agent whose turn ended shows "done" until someone looks at
//   it, then "idle". Herdr keeps what was looked at on the terminal itself, in every Herdr client:
//   the core counts each finished turn (`turn`), and Herdr labels the terminal herdr.seen=<turn>
//   once its last one was seen. A herdr.seen below `turn` reads as done again. Offered for an agent
//   with a finished turn that isn't working or waiting on you: the core's state "done", or "idle"
//   for a chat resumed after the core restarted (it reports idle then, though `turn` is kept). The
//   chat on screen can be marked unread too: it stays so until it is entered again, which marks it
//   read.
// - Rename: its tab (`tab.rename`, Herdr asks for the name), which is what the row reads.
// - Stop, while it works: presses its stop key (`hc interrupt`, Esc for Claude).
// - Copy /resume command, for a Claude chat (its claude.session label, from
//   claude-mods/resume-chats): `/resume <session>`, to pick it up from any Claude Code prompt.
// - Close chat (Close <program> for another agent): its tab, or only its pane when other
//   terminals share the tab. While it works or waits on you it asks first, in Herdr's confirm.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, openOverlay, notify, theme, run, hc, exec, agents, panes, terminals } from "herdr";

const ROW = 31, SEPARATOR = 9;
// The most it can hold (a popup is as tall as its items; this is only its limit): read/unread or
// Stop (one works, the other has ended), Rename, Copy /resume command, a line and Close.
export const MENU = { width: 230, height: 10 + ROW * 4 + SEPARATOR };

// hc on the agent's machine: an address on another one reads "vps/t7", which is "t7" there.
function hcFor(address, args) {
  const cut = address.indexOf("/");
  if (cut < 0) return hc(args(address));
  return exec("hc", args(address.slice(cut + 1)), { on: address.slice(0, cut) });
}

export class AgentMenu {
  constructor(cx) {
    this.at = 0;
    this.core = null; // { state, turn, seen } from herdr-core, once read
    this.handle = cx.focus_handle();
    this.handle.focus();
    const m = props()?.menu ?? {};
    cx.spawn(async (cx) => {
      try {
        const r = await hcFor(m.terminal, (id) => ["get", id, "--json"]);
        const d = r.code === 0 ? JSON.parse(r.stdout) : null;
        if (d) this.core = { state: d.status?.state ?? null, turn: Number(d.turn) || 0, seen: Number(d.labels?.["herdr.seen"]) || 0 };
      } catch { /* no read state: only Close */ }
      cx.notify();
    });
  }

  // Claude Code's command that picks this chat up again, by its session id.
  resume(m) {
    const session = terminals().find((k) => k.address === m.terminal)?.labels?.["claude.session"];
    return session ? `/resume ${session}` : null;
  }

  items() {
    const m = props()?.menu ?? {}, a = agents().find((x) => x.address === m.terminal), c = this.core;
    const list = [];
    if ((c?.state === "done" || c?.state === "idle") && c.turn > 0) {
      if (c.seen < c.turn) list.push({ id: "read", label: "Mark as read", icon: "mods/workspace-chrome/circle-check.svg" });
      else list.push({ id: "unread", label: "Mark as unread", icon: "mods/spaces-tree/circle-dot.svg" });
    }
    if (a?.status === "working") list.push({ id: "stop", label: "Stop", icon: "mods/workspace-chrome/square.svg" });
    if (m.tab) list.push({ id: "rename", label: "Rename", icon: "mods/workspace-chrome/square-pen.svg" });
    if (this.resume(m)) list.push({ id: "resume", label: "Copy /resume command", icon: "mods/spaces-tree/copy.svg" });
    const claude = a?.program?.key === "claude" || a?.app === "claude-code";
    list.push({ id: "close", label: claude ? "Close chat" : `Close ${a?.program?.name ?? "agent"}`, icon: "mods/workspace-chrome/x.svg", line: list.length > 0 });
    return list;
  }

  // Runs here, then closes: a closed popup's tasks would be cancelled.
  choose(item, cx) {
    const { overlay, menu: m } = props();
    if (!item || this.busy) return;
    if (item.id === "close") { closeOverlay(overlay); this.close(m); return; }
    if (item.id === "rename") { closeOverlay(overlay); run("tab.rename", { id: m.tab }); return; }
    if (item.id === "resume") {
      const text = this.resume(m);
      cx.write_to_clipboard(text);
      closeOverlay(overlay);
      notify({ title: "/resume command copied", body: text, level: "success", timeout: 3000 });
      return;
    }
    // Started before the popup closes: an exec already running finishes after its task goes.
    if (item.id === "stop") { hcFor(m.terminal, (id) => ["interrupt", id, "--timeout", "3"]).catch(() => {}); closeOverlay(overlay); return; }
    const c = this.core;
    this.busy = true;
    cx.spawn(async () => {
      try {
        const seen = item.id === "read" ? c.turn : c.turn - 1;
        const r = await hcFor(m.terminal, (id) => ["label", id, `herdr.seen=${seen}`]);
        if (r.code !== 0) throw new Error(r.stderr.trim() || `hc label exited ${r.code}`);
      } catch (e) { notify({ title: `Couldn't mark ${m.name || "it"} as ${item.id}`, body: String(e?.message ?? e), level: "error" }); }
      closeOverlay(overlay);
    });
  }

  close(m) {
    const a = agents().find((x) => x.address === m.terminal);
    const others = panes().filter((p) => p.tab === m.tab && p.terminal && p.pane !== m.pane);
    const command = others.length ? { name: "pane.close", args: { pane: m.pane } } : { name: "tab.close", args: { id: m.tab, confirmed: true } };
    const busy = a?.status === "working" || a?.status === "blocked";
    if (!busy) { run(command.name, command.args); return; }
    const claude = a.program?.key === "claude" || a.app === "claude-code";
    const what = a.status === "working" ? "It is still working: closing ends it mid-turn." : "It is waiting for you.";
    openOverlay({ mod: "confirm", kind: "dialog", width: 420, height: 190, props: {
      title: `Close ${m.name || (claude ? "this chat" : "this agent")}?`,
      detail: `${what}${claude ? " The chat is saved: its space's Home lists it to pick up again." : ""}`,
      command } });
  }

  render() {
    const t = theme(), list = this.items();
    this.at = Math.min(this.at, list.length - 1);
    return v_flex().id("agent-menu").track_focus(this.handle).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % list.length;
        else if (e.key === "up") this.at = (this.at + list.length - 1) % list.length;
        else if (e.key === "enter") this.choose(list[this.at], cx);
        else if (e.key === "escape") closeOverlay(props().overlay);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(list.map((item, i) => v_flex()
        .when(Boolean(item.line), (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
        .child(h_flex().id(`agent-menu-${item.id}`).h(ROW).flex_none().px(8).gap(9).rounded(7).items_center().cursor_pointer()
          .text_color(t.foreground)
          .when(i === this.at, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.choose(item, cx))
          .child(svg(item.icon).size(14).flex_none().text_color(t.muted))
          .child(div().flex_1().min_w(0).truncate().child(item.label)))));
  }
}
