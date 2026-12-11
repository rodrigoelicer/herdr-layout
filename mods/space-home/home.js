// A space's Home page: what the space is (its avatar, name, folder and branch), whether anything
// runs in it, New Claude chat and Terminal, and its folders' recent Claude chats to pick up again.
// It is what a space shows once every other tab is closed ("asleep"), and the house at the left
// of the tab bar opens it any time.
import { div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, spaces, panes, terminals, agents, theme, run, shared, exec, home, nextCommand, checking, window, notify } from "herdr";
import { records, homeTab, contents, busyAgents, sleep, placeOf } from "./common.js";
import { listChats } from "./chats.js";

const FEW = 10, MANY = 40;
// Chats are read again when Home shows after this long, and every so often while it shows.
const FRESH_MS = 20_000;
// "Put to sleep" with agents busy asks once more; the question goes after this long.
const CONFIRM_MS = 5000;

// The same avatar colors as the sidebar (spaces-tree).
const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };
const EMOJI = /^(?:[#*0-9]️?⃣|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=️)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))️?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:‍\p{Extended_Pictographic}️?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}‍])/u;
const avatar = (name) => EMOJI.exec(name)?.[0] ?? ([...name][0]?.toUpperCase() ?? "?");

const tilde = (path) => (path && (path === home() || path.startsWith(`${home()}/`)) ? `~${path.slice(home().length)}` : path ?? "");

function ago(ms) {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  return d < 60 ? `${d}d` : `${Math.round(d / 30)}mo`;
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export class Home {
  constructor(cx) {
    this.id = props()?.space ?? null;
    this.cache = new Map();
    this.chats = null;
    this.loading = false;
    this.loadedAt = 0;
    this.loadedFor = null;
    this.more = false;
    this.branch = null;
    this.confirmUntil = 0;
    if (checking()) return;
    cx.timer.every(1000, (cx) => this.tick(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (!this.visible()) continue;
        const s = this.space();
        if (command === "claude") this.open(s, ["claude"], "Claude Code");
        if (command === "shell") this.open(s, null);
        // Cmd-1…9 (keys.json, mod:space-home). Herdr's tab.select counts unsettled tabs, and
        // showing Home unsettles it, so on Home Cmd-1 would pick Home itself: these count the
        // space's other tabs, as Cmd-1…9 do from any of them.
        const n = /^select-([1-9])$/.exec(command)?.[1];
        if (n && s) {
          const tab = contents(s, panes()).tabs.filter((t) => !t.settled)[Number(n) - 1];
          if (tab) run("tab.select", { id: tab.id });
        }
        cx.notify();
      }
    });
  }

  space() { return spaces().find((s) => s.id === this.id) ?? null; }

  // On screen: its space shown, its tab selected, the window up.
  visible() {
    const s = this.space();
    return Boolean(s?.active && homeTab(s, panes())?.active && window()?.visible !== false);
  }

  folders(s) {
    const r = records()[s.id];
    return r?.folders?.length ? r.folders : [placeOf(s)].filter(Boolean);
  }

  tick(cx) {
    const s = this.space();
    if (!s || !this.visible()) return;
    const key = JSON.stringify([this.folders(s), this.more]);
    if (!this.loading && (key !== this.loadedFor || Date.now() - this.loadedAt > FRESH_MS)) this.load(cx, key);
    if (this.confirmUntil && Date.now() > this.confirmUntil) { this.confirmUntil = 0; cx.notify(); }
  }

  load(cx, key) {
    const s = this.space();
    if (!s) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const place = placeOf(s);
        // Chats are read on this computer: another machine's transcripts aren't here.
        this.chats = s.machine ? [] : await listChats(this.folders(s), this.more ? MANY : FEW, this.cache);
        const b = place ? await exec("git", ["branch", "--show-current"], { cwd: place, on: s.machine }).catch(() => null) : null;
        this.branch = b?.code === 0 ? b.stdout.trim() || null : null;
        this.error = null;
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      this.loading = false;
      this.loadedAt = Date.now();
      this.loadedFor = key;
      cx.notify();
    });
  }

  open(s, argv, name, folder = placeOf(s)) {
    if (!s) return;
    const args = { space: s.id };
    if (folder) args.folder = folder;
    if (argv) args.argv = argv;
    if (name) args.name = name;
    try { run("tab.new", args); } catch (e) { notify({ title: "Not opened", body: String(e?.message ?? e), level: "error" }); }
  }

  // A chat open in a terminal is gone to; another is resumed in a new tab, in its folder.
  pick(s, chat, openIn) {
    if (openIn) run("agent.focus", { terminal: openIn });
    else this.open(s, ["claude", "--resume", chat.id], null, chat.folder);
  }

  button(id, t, { icon, img, label, hint, primary, tip, action, danger }) {
    const fg = primary ? t.solid_foreground : danger ? t.blocked : t.foreground;
    return h_flex().id(id).h(34).px(14).gap(8).flex_none().items_center().rounded(8).cursor_pointer()
      .when(primary, (el) => el.bg(t.solid).hover((s) => s.opacity(0.9)))
      .when(!primary, (el) => el.bg(t.raised).border_1().border_color(danger ? t.blocked : t.border).hover((s) => s.bg(t.hover)))
      .text_size(13).font_medium().text_color(fg)
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_click((_e, cx) => action(cx))
      .when(Boolean(img), (el) => el.child(image(img).size(15).flex_none()))
      .when(Boolean(icon), (el) => el.child(svg(icon).size(15).flex_none().text_color(fg)))
      .child(div().child(label))
      .when(Boolean(hint), (el) => el.child(div().text_size(11.5).text_color(primary ? t.solid_foreground : t.dim).opacity(0.7).child(hint)));
  }

  header(s, t, { tabs, live, busy, ag }) {
    const colors = shared("space.colors") ?? {};
    const color = colors[s.id] ?? "ansi6";
    const fill = s.name === "~" ? MARK.ansi6 : color.startsWith("#") ? color : (MARK[color] ?? t[color]);
    const asleep = live.length === 0;
    const state = asleep
      ? "Asleep: nothing is running here. Your chats are saved; pick one up below."
      : [plural(tabs.length, "tab"), ag.length ? plural(ag.length, "agent") : null, busy.length ? `${busy.length} busy` : null].filter(Boolean).join(" · ");
    return v_flex().gap(14)
      .child(h_flex().gap(14).items_center().min_w(0)
        .child(h_flex().size(40).flex_none().rounded(10).bg(fill).items_center().justify_center().text_size(19).font_bold().text_color("#ffffff").child(avatar(s.name)))
        .child(v_flex().gap(4).min_w(0).flex_1()
          .child(div().text_size(21).font_semibold().text_color(t.foreground).truncate().child(s.name))
          .child(h_flex().gap(6).min_w(0).items_center().text_size(12.5).text_color(t.dim)
            .child(div().min_w(0).truncate().child(tilde(placeOf(s))))
            .when(Boolean(this.branch), (el) => el.child(svg("mods/workspace-chrome/branch.svg").size(12).flex_none()).child(div().flex_none().child(this.branch))))))
      .child(h_flex().gap(8).items_center().text_size(12.5).text_color(asleep ? t.muted : t.foreground)
        .child(svg(asleep ? "mods/space-home/moon.svg" : "mods/workspace-chrome/terminal.svg").size(13).flex_none().text_color(asleep ? t.dim : t.ansi2))
        .child(div().child(state)));
  }

  actions(s, t, { live, busy }) {
    const confirming = this.confirmUntil > Date.now();
    return h_flex().gap(8).items_center().flex_wrap()
      .child(this.button("home-claude", t, { img: "icons/claude.svg", label: "New Claude chat", hint: "⌘⇧T", primary: true, action: () => this.open(s, ["claude"], "Claude Code") }))
      .child(this.button("home-shell", t, { icon: "mods/workspace-chrome/terminal.svg", label: "Terminal", hint: "⌘T", action: () => this.open(s, null) }))
      .when(live.length > 0, (el) => el.child(div().flex_1()).child(this.button("home-sleep", t, {
        icon: "mods/space-home/moon.svg",
        label: confirming ? `${plural(busy.length, "agent")} busy: sleep anyway?` : "Put to sleep",
        danger: confirming,
        tip: "Close every tab here but Home, to free their memory. Claude chats can be picked up again below.",
        action: (cx) => {
          const fresh = this.space();
          if (!fresh) return;
          if (busyAgents(fresh).length && !confirming) { this.confirmUntil = Date.now() + CONFIRM_MS; cx.notify(); return; }
          this.confirmUntil = 0;
          sleep(fresh, panes());
          cx.notify();
        },
      })));
  }

  chatRow(s, t, chat, openIn) {
    const a = openIn ? agents().find((x) => x.address === openIn) : null;
    const status = a?.status ?? null;
    return h_flex().id(`chat-${chat.id}`).h(46).px(10).gap(10).items_center().rounded(8).cursor_pointer()
      .hover((el) => el.bg(t.hover))
      .tooltip(openIn ? "Open in a tab now: go to it" : `Pick up in a new tab: claude --resume ${chat.id}`)
      .on_click(() => this.pick(s, chat, openIn))
      .child(image("icons/claude.svg").size(15).flex_none().opacity(openIn ? 1 : 0.55))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_size(13).text_color(t.foreground).truncate().child(chat.title ?? "Untitled chat"))
        .when(Boolean(chat.prompt && chat.prompt !== chat.title), (el) => el.child(div().text_size(11.5).text_color(t.dim).truncate().child(chat.prompt))))
      .when(Boolean(openIn), (el) => el.child(h_flex().h(18).px(6).gap(5).flex_none().items_center().rounded(5).bg(t.raised).border_1().border_color(t.border).text_size(10.5).text_color(t.muted)
        .child(div().size(6).rounded(3).bg(status ? t[status] : t.ansi2))
        .child(div().child("open"))))
      .child(div().w(34).flex_none().text_size(11).text_color(t.dim).text_right().child(ago(chat.mtime)));
  }

  chatList(s, t) {
    // Open: its terminal still runs Claude. The label outlives a Claude that crashed, was killed
    // or wasn't brought back after a reboot, which leaves a bare shell there.
    const open = {};
    for (const k of terminals()) {
      const id = k.labels?.["claude.session"];
      if (id && k.state === "live" && k.program?.key === "claude") open[id] = k.address;
    }
    const list = this.chats ?? [];
    const head = h_flex().items_center().gap(8).px(10).text_size(11.5).font_semibold().text_color(t.dim)
      .child(div().child("RECENT CHATS"))
      .when(this.loading, (el) => el.child(svg("mods/workspace-chrome/spinner.svg").size(11).flex_none().text_color(t.dim).spin(900)));
    const note = (text) => div().px(10).py(8).text_size(12.5).text_color(t.dim).child(text);
    let body;
    if (s.machine) body = [note("Chats on another machine aren't listed here.")];
    else if (this.error) body = [note(`Couldn't read the chats: ${this.error}`)];
    else if (this.chats === null) body = [note("Reading…")];
    else if (!list.length) body = [note("No Claude chats in this folder yet.")];
    else body = list.map((c) => this.chatRow(s, t, c, open[c.id] ?? null));
    const more = !s.machine && (this.more || list.length >= FEW);
    return v_flex().gap(2)
      .child(head.mb(4))
      .children(body)
      .when(more, (el) => el.child(div().id("chats-more").mx(10).mt(4).text_size(12).text_color(t.muted).cursor_pointer().hover((x) => x.text_color(t.foreground))
        .on_click((_e, cx) => { this.more = !this.more; this.tick(cx); cx.notify(); })
        .child(this.more ? "Fewer" : "More chats")));
  }

  footer(s, t) {
    return h_flex().gap(6).items_center().px(10).text_size(11.5).text_color(t.dim)
      .child(div().child("Closing this tab closes the space."))
      .child(div().id("home-close").text_color(t.muted).cursor_pointer().hover((x) => x.text_color(t.blocked))
        .on_click(() => run("space.close", { id: s.id }))
        .child("Close space"));
  }

  render() {
    const t = theme(), s = this.space();
    if (!s) return div().size_full().bg(t.background);
    const ps = panes(), { tabs, terminals: live } = contents(s, ps);
    const ag = agents().filter((a) => a.space === s.id), busy = busyAgents(s);
    const info = { tabs, live, ag, busy };
    return v_flex().id("space-home").size_full().bg(t.background).overflow_y_scrollbar()
      .child(v_flex().w_full().max_w(640).mx_auto().px(32).pt(44).pb(32).gap(28)
        .child(this.header(s, t, info))
        .child(this.actions(s, t, info))
        .child(this.chatList(s, t))
        .child(this.footer(s, t)));
  }
}
