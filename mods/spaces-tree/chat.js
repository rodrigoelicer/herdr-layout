// A Claude sub-agent's own chat, read only, opened by agents.js from a sub-agent's row. It takes
// the place of the terminal panes: the layout's stack `chat-stack` holds them (`main`) and a copy of
// this mod with props { view: "chat" } (`subagent-chat`), and shows one or the other. In a layout
// without that stack it is a dialog, with props { chat: { owner, id, type, name, model, at } }.
//
// A sub-agent runs inside its session's claude process: it has no terminal and takes no input,
// so there is nothing to attach to. What it does is in the transcript Claude Code writes as it
// goes, <session transcript without .jsonl>/subagents/agent-<id>.jsonl, which this reads (on the
// session's machine) and keeps reading while the sub-agent runs. It never writes anything. It
// takes the keyboard, so typing doesn't reach the terminal behind it either; Esc closes it.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, TextView } from "gpui-base";
import { props, closeOverlay, openOverlay, theme, run, exec, terminals, panes, focused, layout, settings, window } from "herdr";

const EVERY = 1500; // between reads while it runs
const LAST_READS = 4; // reads after it ends: its last lines can land after its label goes
const PAGE = 120; // rows drawn at first, and added by each "Show earlier"
const LONG = 1500, SHORT = 700; // a longer message starts cut to SHORT
const PREVIEW = 3; // lines of a tool's output shown under its call
const CLAUDE = "#d97757"; // the orange Claude Code frames and marks with
const RESULT = 4000; // characters kept of each tool input and result (UNIT in READ)

// Prints the sub-agent's meta file on one line, then "<offset> <lines left out>", then the lines
// of its transcript after byte `offset` that are part of the chat. A transcript can pass 100 MB
// (requests and images are in it too), and exec returns 8 MB at most: long strings are cut, and
// a first read keeps the first line (its task) and the newest up to 5 MB. Only whole lines count;
// one still being written is left for the next read. Perl: on every Mac and nearly every Linux.
// Exit 3: no transcript (yet).
const READ = String.raw`
my ($id, $from, $session) = @ARGV;
my @dirs = map { "$_/subagents" } grep { length } $session;
my $base = $ENV{CLAUDE_CONFIG_DIR} || "$ENV{HOME}/.claude";
my ($file) = grep { -f } map { ("$_/agent-$id.jsonl", glob("\"$_\"/*/*/agent-$id.jsonl")) } @dirs;
($file) = glob("\"$base\"/projects/*/*/subagents/agent-$id.jsonl") unless $file;
exit 3 unless $file && open(my $in, "<", $file);
(my $about = $file) =~ s/\.jsonl$/.meta.json/;
my $meta = "";
if (open(my $m, "<", $about)) { local $/; $meta = <$m>; $meta =~ s/[\r\n]+/ /g; }
$from = 0 if $from > -s $file;
seek($in, $from, 0);
my $unit = qr/[^"\\\x80-\xbf][\x80-\xbf]*+|\\u[0-9a-fA-F]{4}|\\./;
# In two levels: Perl gives up on a group repeated more than 65,534 times.
my $rest = qr/(?:[^"\\]++|\\.){1,30000}+/;
my ($size, $left, $first, @keep) = (0, 0);
while (my $l = <$in>) {
  last unless $l =~ /\n$/;
  $from += length $l;
  next if $l =~ /^\{"type":"(?:api-|fork-)/;
  next unless $l =~ /"type":"(?:user|assistant)",/ || $l =~ /"attachment":\{"type":"queued_command"/;
  $l =~ s/,"toolUseResult":.*$/}/;
  my $max = $l =~ /"type":"tool_(?:use|result)"/ && $l !~ /"name":"SubagentHandback"/ ? 4000 : 30000;
  $l =~ s/"((?:$unit){$max})(?:$rest)++"/"$1…"/g if length $l > $max;
  if (!defined $first) { $first = $l; next; }
  push @keep, $l; $size += length $l;
  while ($size > 5e6 && @keep > 1) { $size -= length shift @keep; $left++; }
}
print "$meta\n$from $left\n", $first // "", @keep;
`;

const text = (c) => typeof c === "string" ? c : (c ?? []).map((b) => b.type === "text" ? b.text : b.type === "image" ? "[image]" : b.type === "document" ? "[document]" : b.type === "tool_reference" ? b.tool_name : "").filter(Boolean).join("\n");
// What Claude Code adds around a message isn't part of it.
const plain = (s) => s.replace(/<(system-reminder|fork-boilerplate)>[\s\S]*?<\/\1>/g, "").trim();
// A picture from the web would be fetched just by showing the message: a link instead.
const safe = (s) => s.replace(/!\[([^\]]*)\]\((?=\s*<?https?:)/g, "[$1](");
const oneLine = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 300);

// A tool call in one line: what it says it is for, else what it works on.
function about(input) {
  const i = input ?? {};
  const v = i.description ?? i.file_path ?? i.command ?? i.pattern ?? i.query ?? i.url ?? i.skill ?? i.path ?? Object.values(i).find((x) => typeof x === "string");
  return oneLine(v);
}
const toolName = (n) => n.startsWith("mcp__") ? n.split("__").slice(1).join(" · ") : n;
const details = (input) => Object.entries(input ?? {}).map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join("\n");

function duration(ms) {
  const s = Math.max(0, Math.round(ms / 1000)), m = Math.floor(s / 60);
  return s < 60 ? `${s}s` : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

const STACK = "chat-stack", PANES = "main", CHAT = "subagent-chat";
// The chat to show, from the sidebar's copy of this mod to the one in the stack.
const slot = globalThis[Symbol.for("herdr.spacesTree.chat.v1")] ??= { chat: null, wake: null };

function stack(node) {
  if (node?.id === STACK) return node;
  for (const child of node?.children ?? []) { const found = stack(child); if (found) return found; }
  return null;
}

// The address (agents.js) of the sub-agent whose chat is shown in place of the panes.
export const shownChat = () => slot.chat && `${slot.chat.owner}#${slot.chat.id}`;

// Its session's chat comes to the front first (switching space and tab), so it is what is left
// once this one closes.
export function openChat(k) {
  const chat = { owner: k.owner, id: k.address.slice(k.owner.length + 1), type: k.type, name: k.name, model: k.model, at: k.at };
  run("pane.focus", { terminal: k.owner });
  if (!stack(layout())) { openOverlay({ mod: "spaces-tree", kind: "dialog", width: 1000, height: 0.85, props: { chat } }); return; }
  slot.chat = chat;
  run("layout.select", { stack: STACK, child: CHAT });
  slot.wake?.();
}

// Back to the panes.
export function closeChat() {
  slot.chat = null;
  if (stack(layout())?.active === CHAT) run("layout.select", { stack: STACK, child: PANES });
  slot.wake?.();
}

// The copy that draws a chat: the one in the stack, or a dialog.
export class ChatView {
  constructor(cx, modelName) {
    this.modelName = modelName;
    this.dialog = Boolean(props()?.chat);
    this.handle = cx.focus_handle();
    this.load(cx);
    cx.timer.every(EVERY, (cx) => { if (window()?.visible !== false) this.chat?.tick(cx); });
    if (!this.dialog) cx.spawn(async (cx) => {
      for (;;) {
        await new Promise((wake) => { slot.wake = wake; });
        this.load(cx);
        cx.notify();
      }
    });
  }

  load(cx) {
    const chat = this.dialog ? props().chat : slot.chat;
    this.arrived = false;
    this.chat = chat ? new AgentChat(cx, this.modelName, chat, () => this.close()) : null;
    if (chat) this.takeKeyboard(cx);
    // Herdr restarted with a chat shown: which one isn't kept.
    else if (!this.dialog) closeChat();
  }

  // Asked again until it holds: the session's pane takes the keyboard as it comes to the front,
  // and this copy can't have it before it is drawn.
  takeKeyboard(cx) {
    const chat = this.chat;
    this.handle.focus();
    cx.spawn(async (cx) => {
      for (let i = 0, held = 0; i < 20 && held < 3 && this.chat === chat; i++) {
        await new Promise((done) => cx.timer.after(50, () => done()));
        if (this.handle.is_focused()) held++;
        else { held = 0; this.handle.focus(); }
      }
    });
  }

  close() {
    if (this.dialog) { closeOverlay(props().overlay); return; }
    const owner = slot.chat?.owner;
    closeChat();
    if (owner) run("pane.focus", { terminal: owner });
  }

  // Going to another pane, tab or space (or its session ending) leaves the chat.
  left() {
    const at = focused()?.pane, home = panes().find((p) => p.terminal === this.chat.chat.owner)?.pane;
    if (!home) return true;
    if (at === home) this.arrived = true;
    return this.arrived && Boolean(at) && at !== home;
  }

  render() {
    if (!this.chat) return div();
    if (!this.dialog && slot.chat && this.left()) closeChat();
    const t = theme(), el = this.chat.render().id("agent-chat").track_focus(this.handle);
    if (this.dialog) return el;
    // Framed like the pane it stands in for.
    return el.rounded(10).border(1).border_color(t.accent).overflow_hidden()
      .on_mouse_down("left", () => this.handle.focus())
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.close(); } });
  }
}

class AgentChat {
  // `modelName`: agents.js's, passed in so the two files don't import each other.
  constructor(cx, modelName, chat, close) {
    this.modelName = modelName;
    this.chat = chat;
    this.close = close;
    this.items = [];
    this.calls = new Map(); // tool call id -> its item
    this.open = new Set(); // items shown whole
    this.offset = 0;
    this.left = 0; // lines too far back to read
    this.shown = PAGE;
    this.after = 0; // reads since it ended
    this.last = 0; // time of its newest line
    this.state = "loading"; // then "ready", "missing" or "error"
    this.scroll = ScrollHandle.new();
    this.read(cx);
  }

  tick(cx) {
    if (this.running()) this.after = 0;
    else if (this.after >= LAST_READS) return;
    else this.after++;
    this.read(cx);
  }

  labels() {
    return terminals().find((k) => k.address === this.chat.owner && k.state === "live")?.labels ?? {};
  }

  // Its label goes when it ends (claude-mods/background-agents), and is back if it is resumed.
  running() {
    return Boolean(this.labels()[`claude.agent.${this.chat.id}`]);
  }

  read(cx) {
    if (this.reading) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      try {
        const { owner, id } = this.chat, cut = owner.indexOf("/");
        const session = (this.labels()["claude.transcript"] ?? "").replace(/\.jsonl$/, "");
        const r = await exec("perl", ["-e", READ, id, String(this.offset), session], { on: cut < 0 ? null : owner.slice(0, cut) });
        if (r.code === 3) { if (this.state !== "ready") this.state = "missing"; }
        else if (r.code !== 0) throw new Error(r.stderr.trim() || `perl exited ${r.code}`);
        else this.take(r.stdout);
      } catch (e) {
        if (this.state !== "ready") { this.state = "error"; this.error = String(e?.message ?? e); }
      }
      this.reading = false;
      cx.notify();
    });
  }

  take(out) {
    const [meta, head, ...lines] = out.split("\n");
    try { this.meta = JSON.parse(meta); } catch { /* not written yet */ }
    const [offset, left] = head.split(" ").map(Number);
    const end = this.state !== "ready" || this.atEnd();
    if (offset < this.offset) { this.items = []; this.calls.clear(); }
    this.offset = offset;
    this.left += left;
    this.state = "ready";
    const before = this.items.length;
    for (const line of lines) {
      if (!line) continue;
      try { this.add(JSON.parse(line)); } catch { /* a line in a shape we don't know */ }
    }
    // Follows the newest line, unless you scrolled up to read.
    if (end) this.follow = true;
    // Rows already on screen stay there: new ones don't push the oldest out.
    else { this.follow = false; this.shown += this.items.length - before; }
  }

  atEnd() {
    const s = this.scroll;
    return s.offset().y + s.viewport_size().height >= s.content_size().height - 40;
  }

  push(item) {
    item.key = `i${this.count = (this.count ?? 0) + 1}`;
    this.items.push(item);
    return item;
  }

  add(d) {
    const time = Date.parse(d.timestamp);
    if (time) this.last = Math.max(this.last, time);
    if (d.attachment) {
      // A message its session sent it while it was working.
      const a = d.attachment;
      if (a.origin?.kind === "coordinator") this.message(text(a.prompt));
      return;
    }
    const content = d.message?.content;
    if (d.type === "user") {
      if (d.isCompactSummary) { this.push({ kind: "note", text: "Conversation compacted" }); return; }
      if (Array.isArray(content)) for (const b of content) {
        if (b.type !== "tool_result") continue;
        const call = this.calls.get(b.tool_use_id);
        if (call) { call.done = true; call.error = Boolean(b.is_error); call.result = text(b.content).slice(0, RESULT); }
      }
      if (!d.isMeta) this.message(typeof content === "string" ? content : text((content ?? []).filter((b) => b.type === "text")));
      return;
    }
    for (const b of Array.isArray(content) ? content : []) {
      if (b.type === "text" && b.text.trim()) this.push({ kind: "text", text: b.text.trim() });
      else if (b.type === "thinking" && b.thinking?.trim()) this.push({ kind: "thinking", text: b.thinking.trim() });
      else if (b.type === "tool_use" && b.name === "SubagentHandback") this.push({ kind: "report", text: String(b.input?.message ?? "").trim() });
      else if (b.type === "tool_use") this.calls.set(b.id, this.push({ kind: "tool", name: toolName(b.name), about: about(b.input), input: details(b.input) }));
    }
  }

  message(raw) {
    const s = plain(raw);
    if (s) this.push({ kind: "message", text: s, first: !this.items.some((i) => i.kind === "message") });
  }

  toggle(item, cx) {
    this.follow = false;
    this.open.has(item.key) ? this.open.delete(item.key) : this.open.add(item.key);
    cx.notify();
  }

  // A TextView keeps the theme's foreground, whatever text_color is around it.
  markdown(item, s) {
    return div().flex_1().min_w(0).child(TextView.markdown(`chat-${item.key}-${this.open.has(item.key)}`, flat(safe(s))).raw_html(false).selectable(true));
  }

  // A row as Claude Code draws it: a mark in the first two columns, the text after it.
  line(mark, color, body) {
    return h_flex().w_full().items_start().child(div().w(18).flex_none().text_color(color).child(mark)).child(body);
  }

  item(t, item, running) {
    const open = this.open.has(item.key);
    if (item.kind === "note") return this.line("✻", t.dim, div().text_color(t.dim).child(item.text));
    if (item.kind === "text") return this.line("●", t.foreground, this.markdown(item, item.text));
    if (item.kind === "thinking") return this.line("✻", t.dim, div().flex_1().min_w(0).flex().opacity(0.55).child(this.markdown(item, item.text)));
    if (item.kind === "tool") return this.tool(t, item, open, running);
    // The report it hands back, framed like the final answer of a turn (claude-mods/reply-contrast).
    if (item.kind === "report") return div().w_full().px(10).py(12).rounded(3).border(1).border_color(CLAUDE)
      .child(this.line("●", t.foreground, this.markdown(item, item.text)));
    // A message it was sent, like a prompt.
    const long = item.text.length > LONG;
    return v_flex().w_full().text_color(t.foreground).bg(`${t.foreground.slice(0, 7)}12`)
      .child(this.line("❯", t.foreground, this.markdown(item, long && !open ? `${item.text.slice(0, SHORT).trimEnd()}…` : item.text)))
      .when(long, (el) => el.child(this.more(t, `more-${item.key}`, open ? "show less" : "… show all", (cx) => this.toggle(item, cx))));
  }

  // "● Read(file)" and, under a corner, the start of what came back; a click shows all of both.
  tool(t, item, open, running) {
    const waiting = !item.done && running;
    const dot = div().w(18).flex_none().text_color(item.error ? t.ansi1 : item.done ? t.ansi2 : t.dim).child("●")
      .when(waiting, (el) => el.loop("opacity", { from: 0.25, to: 1, period: 1200 }));
    const out = item.done ? item.result.trimEnd() || "(no output)" : waiting ? "Running…" : "No result";
    const all = out.split("\n"), lines = open ? all : all.slice(0, PREVIEW), hidden = all.length - lines.length;
    const color = item.error ? t.ansi1 : t.dim;
    const row = (s) => div().w_full().min_h(18).child(s.replace(/\t/g, "  ") || " ").when(!open, (el) => el.truncate());
    return v_flex().id(`tool-${item.key}`).w_full().rounded(3).cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.toggle(item, cx))
      .child(h_flex().w_full().items_start().child(dot)
        .child(div().flex_none().font_bold().text_color(t.foreground).child(item.name))
        .child(div().flex_1().min_w(0).truncate().child(item.about ? `(${item.about})` : "")))
      .when(open && Boolean(item.input), (el) => el.child(v_flex().w_full().pl(42).text_color(t.muted).children(item.input.split("\n").map(row))))
      .child(h_flex().w_full().pl(18).items_start().text_color(color)
        .child(div().w(24).flex_none().text_color(t.dim).child("⎿"))
        .child(v_flex().flex_1().min_w(0).children(lines.map(row))
          .when(hidden > 0, (el) => el.child(div().text_color(t.dim).child(`… +${hidden} line${hidden > 1 ? "s" : ""} (click to expand)`)))));
  }

  more(t, id, label, act) {
    return div().id(id).ml(18).cursor_pointer().text_color(t.dim).hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => act(cx)).child(label);
  }

  // Drawn like the session behind it: the terminal's font and colors, Claude Code's marks.
  render() {
    const t = theme(), c = this.chat, labels = this.labels(), running = this.running();
    const { font_family: mono, font_size: size } = settings();
    const name = this.meta?.description || labels[`claude.agentdesc.${c.id}`] || c.name;
    const model = this.modelName(labels[`claude.agentmodel.${c.id}`] ?? c.model);
    const from = Math.max(0, this.items.length - this.shown);
    const took = duration(running ? Date.now() - c.at : this.last - c.at);
    const blank = this.state === "loading" ? "Loading…" : this.state === "error" ? `Couldn't read its chat: ${this.error}`
      : this.state === "missing" ? (running ? "It hasn't written anything yet." : "Its chat isn't on disk.") : null;
    return v_flex().size_full().min_h(0).bg(t.background).text_color(t.foreground)
      // The same bar as a pane's.
      .child(h_flex().flex_none().h(30).pl(10).pr(6).gap(8).items_center().border_b(1).border_color(t.border).text_size(12)
        .child(svg("icons/agent.svg").size(14).flex_none().text_color(CLAUDE))
        .child(div().flex_none().font_semibold().child(name))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child([c.type, model].filter(Boolean).join(" · ")))
        .child(div().id("chat-close").size(22).flex_none().flex().items_center().justify_center().rounded(5).cursor_pointer().text_color(t.muted)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => this.close())
          .child(svg("mods/workspace-chrome/x.svg").size(13))))
      .child(v_flex().flex_1().min_h(0).font_family(mono).text_color(t.ansi7).text_size(size ?? 14).line_height(1.286)
        .child(blank ? div().flex_1().p(14).text_color(t.dim).child(blank)
          : v_flex().id("chat-rows").flex_1().min_h(0).px(14).py(14).overflow_y_scrollbar().track_scroll(this.scroll)
            .on_scroll_wheel(() => { this.follow = false; })
            .child(from > 0 ? div().flex_none().pb(18).child(this.more(t, "chat-earlier", `… ${from} earlier (click to show more)`, (cx) => { this.follow = false; this.shown += PAGE; cx.notify(); }))
              : this.left > 0 ? div().flex_none().pb(18).text_color(t.dim).child("The start of this chat is too long to show.") : div())
            // Rows reach their full height after the first layout (Markdown is measured late), so the
            // end is looked for each time they grow: the third child, an empty line under them.
            .child(v_flex().id("chat-items").w_full().flex_none().gap(18)
              .on_size_change((_size, cx) => { if (this.follow) { this.scroll.scroll_to_item(2); cx.notify(); } })
              .children(this.items.slice(from).map((i) => div().w_full().flex_none().child(this.item(t, i, running)))))
            .child(div().h(1).flex_none()))
        // Where a session has its status line and prompt: how it's doing, and that there is no prompt.
        .child(v_flex().flex_none().px(14).pt(14).pb(10).gap(8)
          .child(h_flex().child(running ? div().w(18).flex_none().text_color(CLAUDE).frames(["·", "✢", "✳", "✶", "✻", "✽"], 160) : div().w(18).flex_none().text_color(t.dim).child("✻"))
            .child(running ? div().text_color(CLAUDE).child("Working…") : div().text_color(t.dim).child(`Finished after ${took}`))
            .when(running, (el) => el.child(div().ml(8).text_color(t.dim).child(`(${took})`))))
          .child(div().h(1).w_full().bg(t.dim))
          .child(div().pl(18).text_color(t.dim).child("read only · esc to close"))));
  }
}

// Claude Code draws headings as bold text, at the size of the rest. Not inside code blocks.
function flat(s) {
  let code = false;
  return s.split("\n").map((l) => {
    if (/^\s*(```|~~~)/.test(l)) code = !code;
    const m = code ? null : /^#{1,6}\s+(.*?)\s*#*$/.exec(l);
    return m && m[1] ? `**${m[1].replace(/\*\*/g, "")}**\n` : l;
  }).join("\n");
}
