// A Claude sub-agent's own chat, read only: a dialog over the window, opened by agents.js from
// a sub-agent's row with props { chat: { owner, id, type, name, model, at } }.
//
// A sub-agent runs inside its session's claude process: it has no terminal and takes no input,
// so there is nothing to attach to. What it does is in the transcript Claude Code writes as it
// goes, <session transcript without .jsonl>/subagents/agent-<id>.jsonl, which this reads (on the
// session's machine) and keeps reading while the sub-agent runs. It never writes anything. The
// dialog takes the keyboard, so typing doesn't reach the terminal behind it either; Esc closes it.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, TextView } from "gpui-base";
import { props, closeOverlay, openOverlay, theme, run, exec, terminals, settings, window } from "herdr";

const EVERY = 1500; // between reads while it runs
const LAST_READS = 4; // reads after it ends: its last lines can land after its label goes
const PAGE = 120; // rows drawn at first, and added by each "Show earlier"
const LONG = 1500, SHORT = 700; // a longer message starts cut to SHORT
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

// Its session's chat comes to the front first (switching space and tab), so it is what is behind
// the dialog, and what is left once it closes.
export function openChat(k) {
  run("pane.focus", { terminal: k.owner });
  openOverlay({ mod: "spaces-tree", kind: "dialog", width: 820, height: 0.85,
    props: { chat: { owner: k.owner, id: k.address.slice(k.owner.length + 1), type: k.type, name: k.name, model: k.model, at: k.at } } });
}

export class AgentChat {
  // `modelName`: agents.js's, passed in so the two files don't import each other.
  constructor(cx, modelName) {
    this.modelName = modelName;
    this.chat = props().chat;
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
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.read(cx);
    cx.timer.every(EVERY, (cx) => {
      if (window()?.visible === false) return;
      if (this.running()) this.after = 0;
      else if (this.after >= LAST_READS) return;
      else this.after++;
      this.read(cx);
    });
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

  markdown(item, s) {
    return div().w_full().min_w(0).child(TextView.markdown(`chat-${item.key}-${this.open.has(item.key)}`, safe(s)).raw_html(false).selectable(true));
  }

  item(t, item, running) {
    const open = this.open.has(item.key);
    if (item.kind === "note") return h_flex().w_full().gap(10).items_center().text_size(11.5).text_color(t.dim)
      .child(div().flex_1().h(1).bg(t.border)).child(item.text).child(div().flex_1().h(1).bg(t.border));
    if (item.kind === "text") return this.markdown(item, item.text);
    if (item.kind === "thinking") return div().w_full().text_color(t.dim).child(this.markdown(item, item.text));
    if (item.kind === "tool") return this.tool(t, item, open, running);
    // A message it was sent, or the report it hands back.
    const report = item.kind === "report", long = !report && item.text.length > LONG;
    return v_flex().w_full().flex_none().p(12).gap(6).rounded(8).bg(t.raised).when(report, (el) => el.border(1).border_color(t.border))
      .child(div().text_size(11).font_semibold().text_color(t.dim).child(report ? "Report to its session" : item.first ? "Task" : "Message from its session"))
      .child(this.markdown(item, long && !open ? `${item.text.slice(0, SHORT).trimEnd()}…` : item.text))
      .when(long, (el) => el.child(this.link(t, `more-${item.key}`, open ? "Show less" : "Show all", (cx) => this.toggle(item, cx))));
  }

  tool(t, item, open, running) {
    const mark = item.error ? div().size(6).mx(3).flex_none().rounded(3).bg(t.ansi1)
      : item.done ? svg("mods/workspace-chrome/check.svg").size(12).flex_none().text_color(t.dim)
      : running ? svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)
      : div().size(12).flex_none();
    const mono = settings().font_family;
    const block = (id, s, color) => div().w_full().min_w(0).font_family(mono).text_size(11.5).text_color(color)
      .child(TextView.markdown(`chat-${item.key}-${id}`, fence(s)).selectable(true));
    return v_flex().w_full().flex_none()
      .child(h_flex().id(`tool-${item.key}`).w_full().h(24).px(6).gap(8).items_center().rounded(6).cursor_pointer().text_size(12)
        .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.toggle(item, cx))
        .child(mark)
        .child(div().flex_none().font_semibold().text_color(t.muted).child(item.name))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(item.about))
        .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none().text_color(t.dim)))
      .when(open, (el) => el.child(v_flex().w_full().pl(26).pr(6).py(6).gap(6)
        .child(block("in", item.input || "(no input)", t.muted))
        .child(item.done ? block("out", item.result || "(no output)", item.error ? t.ansi1 : t.dim) : div().text_size(11.5).text_color(t.dim).child(running ? "Running…" : "No result"))));
  }

  link(t, id, label, act) {
    return h_flex().flex_none().child(div().id(id).px(6).h(22).flex().items_center().rounded(5).cursor_pointer().text_size(12).text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => act(cx)).child(label));
  }

  render() {
    const t = theme(), { overlay } = props(), c = this.chat, labels = this.labels(), running = this.running();
    const name = this.meta?.description || labels[`claude.agentdesc.${c.id}`] || c.name;
    const model = this.modelName(labels[`claude.agentmodel.${c.id}`] ?? c.model);
    const from = Math.max(0, this.items.length - this.shown);
    const took = running ? Date.now() - c.at : this.last - c.at;
    const facts = [c.type, model, `${running ? "running for" : "finished after"} ${duration(took)}`, "read only"].filter(Boolean).join(" · ");
    const blank = this.state === "loading" ? "Loading…" : this.state === "error" ? `Couldn't read its chat: ${this.error}`
      : this.state === "missing" ? (running ? "It hasn't written anything yet." : "Its chat isn't on disk.") : null;
    return v_flex().id("agent-chat").track_focus(this.handle).size_full().min_h(0).bg(t.background).text_size(13).text_color(t.foreground)
      .child(h_flex().flex_none().h(52).pl(16).pr(10).gap(10).items_center().border_b(1).border_color(t.border)
        .child(running ? svg("mods/workspace-chrome/spinner.svg").size(14).flex_none().text_color(t.working).spin(900)
          : svg("mods/workspace-chrome/circle-check.svg").size(14).flex_none().text_color(t.dim))
        .child(v_flex().flex_1().min_w(0)
          .child(div().w_full().truncate().font_semibold().child(name))
          .child(div().w_full().truncate().text_size(11.5).text_color(t.dim).child(facts)))
        .child(div().id("chat-close").size(26).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer().text_color(t.muted)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => closeOverlay(overlay))
          .child(svg("mods/workspace-chrome/x.svg").size(14))))
      .child(blank ? div().p(16).text_color(t.dim).child(blank)
        : v_flex().id("chat-rows").flex_1().min_h(0).px(16).py(14).gap(10).overflow_y_scrollbar().track_scroll(this.scroll)
          .on_scroll_wheel(() => { this.follow = false; })
          .child(from > 0 ? this.link(t, "chat-earlier", `Show earlier (${from})`, (cx) => { this.follow = false; this.shown += PAGE; cx.notify(); })
            : this.left > 0 ? div().flex_none().text_size(11.5).text_color(t.dim).child("The start of this chat is too long to show.") : div())
          // Rows reach their full height after the first layout (Markdown is measured late), so the
          // end is looked for each time they grow: the third child, an empty line under them.
          .child(v_flex().id("chat-items").w_full().flex_none().gap(10)
            .on_size_change((_size, cx) => { if (this.follow) { this.scroll.scroll_to_item(2); cx.notify(); } })
            .children(this.items.slice(from).map((i) => div().w_full().flex_none().child(this.item(t, i, running)))))
          .child(div().h(1).flex_none()));
  }
}

// Text as a Markdown code block, whatever backticks it has inside.
function fence(s) {
  const ticks = "`".repeat(Math.max(3, ...[...s.matchAll(/`+/g)].map((m) => m[0].length + 1)));
  return `${ticks}\n${s}\n${ticks}`;
}
