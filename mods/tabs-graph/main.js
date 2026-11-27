// Modified from Herdr's built-in `tabs` mod (Apache License 2.0, see LICENSES/Apache-2.0.txt).
import { View, div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, run, openOverlay, theme, window, shared, setShared, layout, settings, nextCommand, focused, keys, exec } from "herdr";

// The key bound to a command in keys.json, in any section, drawn as macOS draws it
// (⌘G) or as "Ctrl+G" elsewhere; "" when nothing binds it.
function shortcut(action) {
  const b = keys().find(k => k.action === action);
  if (!b?.keys.trim()) return "";
  const mac = window()?.platform === "macos";
  const names = mac ? { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘" } : { ctrl: "Ctrl", alt: "Alt", shift: "Shift", cmd: "Super" };
  return b.keys.trim().split(/\s+/).map(stroke => {
    const parts = stroke.split("-");
    let key = parts.pop();
    if (key === "") { key = "-"; parts.pop(); }
    const held = new Set(parts.map(m => m.toLowerCase()));
    const label = key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1);
    return [...Object.keys(names).filter(m => held.has(m)).map(m => names[m]), label].join(mac ? "" : "+");
  }).join(" ");
}

// A countdown as the calendar panel writes it: "12 min", "1 h 5 min".
function minutes(ms) {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// A tab whose pane is the git graph (opened by toggleGraph).
const isGraphTab = (tab) => panes().some((p) => p.tab === tab.id && p.mod === "git-graph");

// The folder the graph shows: the focused terminal's, else the first one in the space that
// has a folder, else the space's own.
function graphFolder(space) {
  const f = focused(), tabs = new Set(space.tabs.map((t) => t.id));
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  return pane?.cwd || f?.cwd || panes().find((p) => tabs.has(p.tab) && p.cwd)?.cwd || space.folder;
}

// A folder's repository top, so terminals in different subfolders of one repository share a
// graph tab; the folder itself when it isn't in one.
async function repoRoot(folder) {
  const r = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: folder }).catch(() => null);
  return r?.code === 0 && r.stdout.trim() ? r.stdout.trim() : folder;
}

// Same as the agents mod: drops a status glyph, keeps a leading bracket or quote.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// A tab Herdr named (unnamed, or after its program) follows its agent's live
// title, as the agents list does; a name the person gave stays.
function label(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent) return base;
  const live = clean(lead.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return (tab.name === prog || !tab.named) && telling ? live : base;
}

export default class Tabs extends View {
  init(_props, cx) {
    this.pressed = null;
    this.scroll = ScrollHandle.new();
    try { this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}"); } catch { this.panels = {}; }
    if (!this.panels || typeof this.panels !== "object" || Array.isArray(this.panels)) this.panels = {};
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    // Keys open a panel or the graph's tab as its button does: "cmd-g": "tabs-graph.graph" in keys.json.
    cx.spawn(async (cx) => { for (;;) { this.togglePanel(await nextCommand()); cx.notify(); } });
    // The Calendar button's countdown.
    cx.timer.every(15_000, (cx) => { if (shared("calendar.alert")) cx.notify(); });
  }

  // The Calendar button warns about meetings, from what the calendar mod publishes as
  // "calendar.alert": green while one is on, amber when one starts within 30 minutes, and
  // split in two (on now, then next) when both. Either part does what the plain button does:
  // opens the panel on today's meetings, or closes it when it is open.
  calendarButton(panelButton, on, t, stop) {
    const alert = shared("calendar.alert"), now = Date.now();
    const items = alert ? [...(alert.current ?? []), alert.next].filter(Boolean) : [];
    const current = items.find((e) => e.start <= now && now < e.end);
    const next = items.find((e) => e.start > now);
    if (!current && !next) return panelButton("calendar", "Calendar", "mods/calendar/calendar.svg");
    const part = (id, e, color, when, first) => h_flex().id(id).h_full().px(8).gap(6).items_center().min_w(0)
      .tooltip(on ? "Close the calendar" : "Show today's meetings").hover((s) => s.bg(t.hover))
      .on_mouse_down("left", stop).on_click(() => this.togglePanel("calendar"))
      .child(first ? svg("mods/calendar/calendar.svg").size(14).flex_none().text_color(color) : div().flex_none().text_color(t.muted).child("Next"))
      .child(div().min_w(0).max_w(150).truncate().text_color(t.foreground).child(e.title))
      .child(div().flex_none().text_color(color).child(when));
    return h_flex().id("panel-calendar").h(26).flex_none().items_center().rounded(6).overflow_hidden()
      .border_1().border_color(next ? t.ansi3 : t.ansi2).bg(on ? t.selected : t.raised).text_size(12)
      .when(Boolean(current), (el) => el.child(part("cal-alert-now", current, t.ansi2, `${minutes(current.end - now)} left`, true)))
      .when(Boolean(current && next), (el) => el.child(div().w(1).h(14).flex_none().bg(t.border)))
      .when(Boolean(next), (el) => el.child(part("cal-alert-next", next, t.ansi3, `in ${minutes(next.start - now)}`, !current)));
  }

  // The graph is not a side panel: it opens in a tab of its own, one per repository in each
  // space, named after it. From any other tab the button selects that repository's graph tab,
  // opening it the first time; from a graph tab it goes back to the tab it came from.
  async toggleGraph() {
    const space = spaces().find((s) => s.active), current = space?.tabs.find((t) => t.active);
    if (!space) return;
    if (current && isGraphTab(current)) {
      const back = space.tabs.find((t) => t.id === this.graphFrom && t.id !== current.id);
      if (back) run("tab.select", { id: back.id }); else run("tab.prev");
      return;
    }
    const folder = await repoRoot(graphFolder(space));
    const name = `Git · ${folder.replace(/\/+$/, "").split("/").pop() || folder}`;
    const open = space.tabs.find((t) => t.name === name && isGraphTab(t));
    this.graphFrom = current?.id ?? null;
    if (open) run("tab.select", { id: open.id });
    else run("tab.new", { name, space: space.id, mod: "git-graph", props: { folder } });
  }

  togglePanel(id) {
    if (id === "graph") return this.toggleGraph();
    const root = layout(), panel = find(root, "panel"), body = find(root, "panel-body");
    if (!panel || !body?.children?.some((c) => c.id === id)) return;
    if (!panel.hidden && body.active === id) { run("layout.hide", { id: "panel" }); return; }
    // The calendar always opens on today's meetings, whatever day or meeting it last showed.
    if (id === "calendar") setShared("calendar.today", { at: Date.now() });
    run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" });
  }

  // One tab per wheel notch. A touchpad or smooth-scrolling mouse sends many
  // small events per gesture: a short swipe or one smoothed notch (about
  // 25 px) switches one tab, a longer swipe keeps going a tab per 60 px, at
  // most one every 100 ms so each shows.
  wheel(e) {
    if (e.delta_lines) {
      if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const s = this.swipe, now = Date.now();
    // Phases often arrive only as moves (a macOS touchpad included): a pause
    // or a turn starts a new gesture.
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  // The side panel is remembered per space: switching shows that space's choice
  // (closed if it never had one), and opening or closing it records it.
  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null;
        const want = enabled.includes(stored) && body?.children?.some((c) => c.id === stored) ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
          else run("layout.hide", { id: "panel" });
          return;
        }
      }
    }
    // Until the restore lands (or something else won), the old state isn't a choice.
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  render() {
    const t = theme();
    const space = spaces().find(p => p.active);
    const shown = space?.tabs ?? [];
    const active = shown.findIndex(tab => tab.active);
    const selected = shown[active]?.id;
    if (selected !== this.selected || active !== this.selectedIndex) {
      // A graph's tab selected by any means (its tab, a key, the Git button) gives it the keyboard.
      if (selected !== this.selected && active >= 0 && isGraphTab(shown[active])) run("git-graph.focus");
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, label, action) => div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click(action).child(label);
    const item = (c, i) => {
      const lead = panes().find(p => p.tab === c.id && p.program?.agent) ?? panes().find(p => p.tab === c.id);
      const program = lead?.program;
      const name = label(c, lead);
      return h_flex().id(`tab-${c.id}`).h(29).px(10).gap(7).rounded(7).items_center().flex_none().text_size(12.8)
        // A rename or status dot on this or an earlier tab can push the active one out.
        .when(i <= active, el => el.on_size_change((_size, cx) => { this.scroll.scroll_to_item(active); cx.notify(); }))
        .border(1).border_color(c.active ? t.border : t.chrome).bg(c.active ? t.raised : t.chrome).text_color(c.active ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover))
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from !== null && from !== i) run("tab.move", { id: shown[from].id, index: space.tabs.findIndex(x => x.id === c.id) + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)))
        .when(lead?.mod === "files-edit", el => el.child(svg("mods/files-edit/file.svg").size(14).text_color(t.muted)))
        .when(lead?.mod === "git-changes", el => el.child(svg("mods/git-changes/changes.svg").size(14).text_color(t.muted)))
        .when(lead?.mod === "git-graph", el => el.child(svg("mods/git-graph/icons/graph.svg").size(14).text_color(t.muted)))
        .child(div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name))
        .when(c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
        .when(c.status === "blocked" || c.status === "done", el => el.child(div().size(6).rounded(3).bg(t[c.status])))
        .when(c.active, el => el.child(div().id(`close-${c.id}`).text_color(t.dim).on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg("mods/pane/close.svg").size(12))));
    };
    const root = layout(), sidebar = find(root, "sidebar"), w = window();
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(10, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 10;
    const panel = find(root, "panel"), body = find(root, "panel-body");
    const graphOn = active >= 0 && isGraphTab(shown[active]);
    const openPanel = panel && !panel.hidden ? body?.active ?? null : null;
    // Calendar and Docker are always offered, so their panels are remembered per space like the others.
    const enabled = [...(shared("workspace.panels") ?? ["files", "changes"]), "calendar", "docker"];
    this.syncPanel(space, panel, body, enabled);
    const panelButton = (id, label, icon) => {
      const on = id === "graph" ? graphOn : openPanel === id;
      const key = shortcut(`tabs-graph.${id}`);
      return h_flex().id(`panel-${id}`).h(26).px(8).gap(5).flex_none().items_center().rounded(6)
        .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .when(Boolean(key), el => el.tooltip(`${label}  ${key}`))
        .on_click(() => this.togglePanel(id)).child(svg(icon).size(14)).child(label);
    };
    return h_flex().size_full().min_w(0).px(10).pl(lightsPadding).gap(3).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel(e => this.wheel(e))
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(3).overflow_x_scrollbar().track_scroll(this.scroll)
        .on_size_change((_size, cx) => { if (active >= 0) { this.scroll.scroll_to_item(active); cx.notify(); } })
        .children(shown.map(item)))
      .child(button("tab-new", "+", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })))
      .child(panelButton("graph", "Git Graph", "mods/git-graph/icons/graph.svg"))
      .child(this.calendarButton(panelButton, openPanel === "calendar", t, stop))
      .child(panelButton("docker", "Docker", "mods/docker/docker.svg"))
      .when(w?.buttons, el => el.child(button("minimize", w.platform === "windows" ? svg("mods/tabs-graph/win-min.svg").size(16) : "−", () => run("window.minimize")))
        .child(button("maximize", w.platform === "windows" ? svg(`mods/tabs-graph/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", () => run("window.maximize")))
        .child(button("close-window", w.platform === "windows" ? svg("mods/tabs-graph/win-close.svg").size(16) : svg("mods/pane/close.svg").size(13), () => run("window.close"))));
  }
}
