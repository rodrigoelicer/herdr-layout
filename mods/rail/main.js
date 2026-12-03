// The rail on the window's right edge: Files, Changes and, in a space whose project has a compose
// project (the project mod publishes "project.spaces"), Docker; Calendar; and Reminders. Each opens the
// drawer beside the rail on that tool; pressing the open one closes the drawer. Changes counts
// the changed files ("git-changes.count"), Docker's dot is its compose project's worst state
// ("docker.health") and Calendar shows a meeting on now (a green dot) and the minutes to the next
// one within 30 in amber ("calendar.alert"), and Reminders the number due in amber
// ("reminders.due"), so all four read with the drawer closed.
//
// The drawer is a column ("drawer" in the layout) with one block per tool: the picked one fills
// it and the others are at 0 px, as is the whole drawer
// while closed, never hidden, because Herdr starts a copy only once it shows and a hidden one
// hears no commands: so Git Changes keeps reading its repo for the count. Each space remembers
// whether its drawer was open and on which tool. Commands (also in the palette): `rail.files`,
// `rail.changes`, `rail.docker`, `rail.calendar`, `rail.reminders` (open on that tool) and
// `rail.toggle`.
import { View, div, svg } from "gpui-kit";
import { v_flex } from "gpui-base";
import { layout, run, theme, nextCommand, checking, shared, spaces } from "herdr";

const DRAWER = "drawer", WIDTH = 368;
const TOOLS = [
  { id: "drawer-files", command: "files", label: "Files", icon: "mods/files-edit/folder.svg" },
  { id: "drawer-changes", command: "changes", label: "Changes", icon: "mods/git-changes/changes.svg" },
  { id: "drawer-docker", command: "docker", label: "Docker", icon: "mods/docker/docker.svg" },
  { id: "drawer-calendar", command: "calendar", label: "Calendar", icon: "mods/calendar/calendar.svg" },
  { id: "drawer-reminders", command: "reminders", label: "Reminders", icon: "mods/reminders/bell.svg" },
];
// "12 min", "1 h 5 min", as the calendar writes a countdown.
const span = (ms) => { const m = Math.max(1, Math.round(ms / 60_000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`; };

const find = (node, id) => (node?.id === id ? node : (node?.children ?? []).reduce((found, child) => found ?? find(child, id), null));
const sizeOf = (id) => find(layout(), id)?.size;
const isOpen = () => { const s = sizeOf(DRAWER); return Boolean(s) && s.px !== 0; };
const picked = () => TOOLS.find((tool) => sizeOf(tool.id)?.px !== 0) ?? TOOLS[0];
const activeSpace = () => spaces().find((s) => s.active) ?? null;
// The shown space's compose project, from what the project mod publishes; null without one.
const compose = (space) => (space ? shared("project.spaces")?.[space.name]?.compose ?? null : null);
const offered = (space) => TOOLS.filter((tool) => tool.command !== "docker" || compose(space));

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* kept for this run only */ }
}

// Opening gives back the width the drawer had (dragging its edge changes it).
function open(tool) {
  run("layout.resize", { id: tool.id, weight: 1 });
  for (const other of TOOLS) if (other !== tool) run("layout.resize", { id: other.id, px: 0 });
  if (!isOpen()) run("layout.resize", { id: DRAWER, px: Math.max(200, Number(load("width", WIDTH)) || WIDTH) });
}

function close() {
  const px = sizeOf(DRAWER)?.px;
  if (px > 0) save("width", px);
  run("layout.resize", { id: DRAWER, px: 0 });
}

const press = (tool) => (isOpen() && picked() === tool ? close() : open(tool));
const toggle = () => (isOpen() ? close() : open(picked()));

export default class Rail extends View {
  init(_props, cx) {
    // { [space id]: tool command, or null when closed }.
    this.drawers = load("drawers", {});
    if (!this.drawers || typeof this.drawers !== "object" || Array.isArray(this.drawers)) this.drawers = {};
    if (checking()) return;
    // Calendar's countdown.
    cx.timer.every(15_000, (cx) => { if (shared("calendar.alert")) cx.notify(); });
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand(), tool = TOOLS.find((t) => t.command === command);
        if (tool) open(tool);
        else if (command === "toggle") toggle();
        cx.notify();
      }
    });
  }

  // Switching spaces shows that space's drawer as it was left (closed if it never had one, or
  // if it was on Docker and the space no longer has a project); opening or closing records it.
  sync(space) {
    if (!space) return;
    const now = isOpen() ? picked().command : null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.drawers))) {
        const stored = offered(space).find((tool) => tool.command === this.drawers[space.id]) ?? null;
        if ((stored?.command ?? null) !== now) {
          this.pending = { want: stored?.command ?? null, until: Date.now() + 1000 };
          if (stored) open(stored); else close();
          return;
        }
      }
    }
    // Until the restore lands (or something else won), the old state isn't a choice.
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.drawers[space.id] === now) return;
    this.drawers[space.id] = now;
    save("drawers", this.drawers);
  }

  render() {
    const t = theme(), space = activeSpace();
    this.sync(space);
    const on = isOpen() ? picked() : null;
    const count = Number(shared("git-changes.count")) || 0;
    const project = compose(space), health = project ? shared("docker.health")?.[project] ?? null : null;
    const dot = { failing: t.ansi1, starting: t.ansi3, running: t.ansi2 }[health?.state] ?? t.dim;
    const now = Date.now(), alert = shared("calendar.alert");
    const meeting = alert?.current?.find((e) => e.start <= now && now < e.end) ?? null;
    const next = alert?.next && alert.next.start > now ? alert.next : null;
    const meetings = [meeting && `${meeting.title}: ${span(meeting.end - now)} left`, next && `${next.title} in ${span(next.start - now)}`].filter(Boolean).join(" · ");
    const reminders = shared("reminders.due"), due = Number(reminders?.count) || 0;
    const button = (tool) => {
      const active = on === tool;
      const tip = tool.command === "changes" && count ? `Changes: ${count} file${count === 1 ? "" : "s"}`
        : tool.command === "docker" && health ? `Docker: ${health.up} of ${health.total} containers running`
        : tool.command === "calendar" && meetings ? `Calendar: ${meetings}`
        : tool.command === "reminders" && due ? `Reminders: ${due} due (${(reminders.titles ?? []).join(" · ")}${due > (reminders.titles ?? []).length ? " · …" : ""})`
        : tool.label;
      return div().id(`rail-${tool.command}`).relative().size(32).flex_none().flex().items_center().justify_center().rounded(7)
        .cursor_pointer().bg(active ? t.selected : t.chrome).text_color(active ? t.foreground : t.dim)
        .hover((s) => s.bg(active ? t.selected : t.hover).text_color(t.foreground))
        .tooltip(tip).accessibility_label(tip)
        .on_click(() => press(tool))
        .child(svg(tool.icon).size(17))
        .when(tool.command === "changes" && count > 0, (e) => e.child(div().absolute().top(1).right(0).min_w(15).h(14).px(3)
          .flex().items_center().justify_center().rounded(7).bg(t.accent).text_size(9.5).font_semibold().text_color(t.background)
          .child(count > 99 ? "99+" : String(count))))
        .when(tool.command === "docker", (e) => e.child(div().absolute().bottom(4).right(4).size(9).rounded(5)
          .bg(dot).border_2().border_color(active ? t.selected : t.chrome)))
        .when(tool.command === "calendar" && Boolean(meeting), (e) => e.child(div().absolute().bottom(4).right(4).size(9).rounded(5)
          .bg(t.ansi2).border_2().border_color(active ? t.selected : t.chrome)))
        .when(tool.command === "calendar" && Boolean(next), (e) => e.child(div().absolute().top(0).right(-2).min_w(15).h(14).px(3)
          .flex().items_center().justify_center().rounded(7).bg(t.ansi3)
          .text_size(9.5).font_semibold().text_color(t.background).child(`${Math.max(1, Math.round((next.start - now) / 60_000))}m`)))
        .when(tool.command === "reminders" && due > 0, (e) => e.child(div().absolute().top(1).right(0).min_w(15).h(14).px(3)
          .flex().items_center().justify_center().rounded(7).bg(t.ansi3)
          .text_size(9.5).font_semibold().text_color(t.background).child(due > 99 ? "99+" : String(due))));
    };
    return v_flex().size_full().pt(8).gap(6).items_center().bg(t.chrome).children(offered(space).map(button));
  }
}
