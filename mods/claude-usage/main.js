// Claude usage: the plan's two rate-limit windows (the 5-hour session and the week), at
// the bottom of the left sidebar, each with how much is used and when it resets. Claude
// Code reports them after every reply; claude-mods/usage-feed writes the latest reading to
// FILE, which this watches. The header's link icon opens claude.ai's usage page.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, home, theme, window, layout, readTextFile, watchFolder, checking } from "herdr";

const DIR = `${home()}/Library/Caches/herdr-claude-usage`, FILE = `${DIR}/limits.json`;
const USAGE_PAGE = "https://claude.ai/settings/usage";
// Redraws the countdowns, and re-reads in case the folder watch was reclaimed.
const EVERY = 30000;
// A reading older than this says its age: no session has replied since.
const STALE = 15 * 60000;
// Claude's orange. Only a nearly spent window changes colour, to red: an amber step would
// read as the same orange.
const ORANGE = "#D97757", DANGER = 90;
const WINDOWS = [{ kind: "five_hour", label: "5 h", name: "5-hour session" }, { kind: "seven_day", label: "Week", name: "Weekly" }];

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
// The sidebar's rail goes by its width, as workspace-chrome and spaces-tree read it.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

const pad = (n) => String(n).padStart(2, "0");
const clock = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function span(ms) {
  const mins = Math.max(1, Math.round(ms / 60000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60), rest = mins % 60;
  return hours < 24 ? (rest ? `${hours} h ${rest} m` : `${hours} h`) : `${Math.round(hours / 24)} d`;
}

// Within a day: how long until it resets; further off: the day and time.
function resetLabel(at, now) {
  const d = new Date(at);
  return at - now < 24 * 3600000 ? `in ${span(at - now)}` : `${DAYS[d.getDay()]} ${clock(d)}`;
}

export default class ClaudeUsage extends View {
  init(_props, cx) {
    this.reading = null;
    if (checking()) return;
    cx.spawn(async (cx) => {
      // The folder must exist before it can be watched; the feed writes into it.
      await exec("mkdir", ["-p", DIR]).catch(() => {});
      await this.read(cx);
      for (;;) {
        await watchFolder(DIR);
        await this.read(cx);
      }
    });
    cx.timer.every(EVERY, (cx) => {
      if (window()?.visible === false) return;
      cx.spawn((cx) => this.read(cx));
    });
  }

  async read(cx) {
    try {
      const text = await readTextFile(FILE);
      if (text) {
        const data = JSON.parse(text);
        if (Number.isFinite(data?.at) && Array.isArray(data.windows)) this.reading = data;
      }
    } catch { /* a write caught halfway: keep the last reading */ }
    cx.notify();
  }

  tone(t, pct) {
    return pct >= DANGER ? t.ansi1 : ORANGE;
  }

  // One window as the sidebar shows it, or null when the feed has no reading of it. A
  // window whose reset time has passed has no figure: the next reply brings the new one.
  state(spec, now) {
    const w = this.reading?.windows.find((x) => x.kind === spec.kind);
    if (!w) return null;
    const resets = w.resetsAt ? Date.parse(w.resetsAt) : NaN;
    if (Number.isFinite(resets) && resets <= now) return { ...spec, pct: null, reset: "reset", tip: `${spec.name}: reset at ${clock(new Date(resets))}, no reading since.` };
    const pct = Math.round(w.percentUsed);
    const reset = Number.isFinite(resets) ? resetLabel(resets, now) : "";
    const when = Number.isFinite(resets) ? ` Resets ${reset.startsWith("in ") ? reset : `on ${reset}`} (${new Date(resets).toLocaleString()}).` : "";
    return { ...spec, pct, reset, tip: `${spec.name}: ${pct}% used.${when}` };
  }

  row(t, s) {
    const color = s.pct == null ? t.dim : this.tone(t, s.pct);
    return h_flex().id(`cu-${s.kind}`).h(18).gap(8).items_center().tooltip(s.tip)
      .child(div().w(34).flex_none().text_color(t.muted).child(s.label))
      .child(div().flex_1().min_w(0).h(5).rounded(3).bg(t.border)
        .when(s.pct != null, (el) => el.child(div().h_full().rounded(3).bg(color).w(`${Math.min(100, Math.max(s.pct, 2))}%`))))
      .child(div().w(32).flex_none().flex().justify_end().text_color(s.pct != null && s.pct >= DANGER ? color : t.foreground).child(s.pct == null ? "–" : `${s.pct}%`))
      .child(div().w(72).flex_none().truncate().text_size(11).text_color(t.dim).child(s.reset));
  }

  render() {
    const t = theme(), now = Date.now();
    const states = WINDOWS.map((w) => this.state(w, now)).filter(Boolean);
    const age = this.reading ? now - this.reading.at : null;
    const stale = age != null && age >= STALE;
    const root = v_flex().id("claude-usage").size_full().bg(t.chrome).border_t(1).border_color(t.border).text_size(12);
    if (narrow()) {
      const tip = states.length ? states.map((s) => s.tip).join("\n") : "Claude usage shows after Claude Code's next reply.";
      return root.items_center().justify_center().gap(2).tooltip(tip)
        .children(states.map((s) => div().text_size(11).text_color(s.pct == null ? t.dim : s.pct >= DANGER ? this.tone(t, s.pct) : t.muted).child(s.pct == null ? "–" : `${s.pct}%`)));
    }
    const header = h_flex().h(18).gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(11).font_semibold().text_color(t.muted).child("Claude usage"))
      .when(stale, (el) => el.child(div().id("cu-age").flex_none().text_size(11).text_color(t.dim)
        .tooltip(`Last reading ${span(age)} ago: no Claude Code session has replied since.`).child(`${span(age)} ago`)))
      .child(div().id("cu-open").size(18).flex_none().flex().items_center().justify_center().rounded(4).cursor_pointer()
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Open claude.ai's usage page")
        .on_click(() => exec("open", [USAGE_PAGE]).catch(() => {}))
        .child(svg("mods/claude-usage/external-link.svg").size(12)));
    const body = states.length
      ? states.map((s) => this.row(t, s))
      : [div().text_size(11.5).text_color(t.dim).child("Shows after Claude Code's next reply.")];
    return root.px(12).pt(7).pb(12).gap(3).child(header).children(body);
  }
}
