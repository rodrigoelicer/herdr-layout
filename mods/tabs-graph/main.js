// Modified from Herdr's built-in `tabs` mod (Apache License 2.0, see LICENSES/Apache-2.0.txt).
import { View, div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, run, openOverlay, theme, window, shared, setShared, layout, settings, nextCommand, keys } from "herdr";

// The file icons files-edit shares on globalThis (mods/files-edit/icons.js), since a mod can't
// import another mod's files. Null until files-edit starts; its iconPath answers null until
// the icons are read, and the plain icon shows meanwhile.
const fileIcons = () => globalThis[Symbol.for("herdr.fileIcons.v1")]?.api ?? null;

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

// A tab whose pane is the git graph (moved there from its section at the bottom).
const isGraphTab = (tab) => panes().some((p) => p.tab === tab.id && p.mod === "git-graph");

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

// A press becomes a drag once the pointer travels this far (px), so a click stays a click.
const DRAG_START = 4;

export default class Tabs extends View {
  init(_props, cx) {
    // The tab held down: { id, from, startX, grabX, x, moving }; `over` is the tab under the pointer.
    this.drag = null;
    this.over = null;
    // The tab a middle press started on; its release there closes it.
    this.middle = null;
    this.scroll = ScrollHandle.new();
    try { this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}"); } catch { this.panels = {}; }
    if (!this.panels || typeof this.panels !== "object" || Array.isArray(this.panels)) this.panels = {};
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    // Keys open a panel as its button does: "tabs-graph.project" in keys.json, say.
    cx.spawn(async (cx) => { for (;;) { this.togglePanel(await nextCommand()); cx.notify(); } });
    // The Calendar button's countdown.
    cx.timer.every(15_000, (cx) => { if (shared("calendar.alert")) cx.notify(); });
    // Redraws once files-edit has read the file icons (it may start after this mod).
    cx.spawn(async (cx) => { for (let i = 0; i < 100 && !fileIcons()?.ready(); i++) await cx.sleep(300); cx.notify(); });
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

  // The project panel's button: the space's name, after a dot with its compose project's worst
  // state as the docker mod publishes it ("docker.health"): red when a container crashed or is
  // unhealthy, amber while one is starting, green while they run, dim when none does.
  projectButton(name, project, on, t, stop) {
    const health = project.compose ? shared("docker.health")?.[project.compose] ?? null : null;
    const color = { failing: t.ansi1, starting: t.ansi3, running: t.ansi2 }[health?.state] ?? t.dim;
    const key = shortcut("tabs-graph.project");
    const tip = `${name}${health ? `: ${health.up} of ${health.total} containers running` : ""}${key ? `  ${key}` : ""}`;
    return h_flex().id("panel-project").h(26).px(8).gap(6).flex_none().items_center().rounded(6)
      .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
      .hover(s => s.bg(t.hover)).on_mouse_down("left", stop).tooltip(tip)
      .on_click(() => this.togglePanel("project"))
      .when(Boolean(project.compose), el => el.child(div().size(7).flex_none().rounded(4).bg(color)))
      .child(name);
  }

  togglePanel(id) {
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

  // Follows the held tab anywhere in the window. A move with the button already up means the
  // release landed somewhere we never heard it (outside the window): the drag is dropped.
  dragMove(e, cx) {
    const d = this.drag;
    if (!d) return;
    if (e.pressed_button !== "left") { this.drag = this.over = null; cx.notify(); return; }
    if (!d.moving && Math.abs(e.position.x - d.startX) < DRAG_START) return;
    d.moving = true;
    d.x = e.local_position.x;
    cx.notify();
  }

  // A release ends the press: a drag moves the tab beside the one under the pointer, a
  // press that never moved and ends on its tab selects it, anything else does nothing.
  dragEnd(cx) {
    const d = this.drag, over = this.over;
    this.drag = this.over = null;
    if (!d) return;
    cx.notify();
    if (!d.moving) { if (over === d.id) run("tab.select", { id: d.id }); return; }
    const to = spaces().find(p => p.active)?.tabs.findIndex(x => x.id === over) ?? -1;
    if (to >= 0 && over !== d.id) run("tab.move", { id: d.id, index: to + 1 });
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
      // A graph's tab selected by any means (its tab, a key) gives it the keyboard.
      if (selected !== this.selected && active >= 0 && isGraphTab(shown[active])) run("git-graph.focus-tab");
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, label, action) => div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click(action).child(label);
    // A tab's icon and name: on the tab, and on the copy that follows the pointer while it is dragged.
    const face = (c) => {
      const lead = panes().find(p => p.tab === c.id && p.program?.agent) ?? panes().find(p => p.tab === c.id);
      const program = lead?.program, name = label(c, lead);
      // A file tab shows its file's icon, as in the Files tree.
      const file = lead?.mod === "files-edit" ? Object.values(shared("files-edit.slots") ?? {}).find(e => e?.pane === lead.pane)?.file : null;
      const icons = file ? fileIcons() : null;
      const fileIcon = icons?.iconPath(file.split(/[\\/]/).pop(), { light: icons.isLight(t.chrome) });
      const modIcon = {
        "files-edit": "mods/files-edit/file.svg",
        "git-changes": "mods/git-changes/changes.svg",
        "git-graph": "mods/git-graph/icons/graph.svg",
      }[lead?.mod];
      return [
        program?.icon && (program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)),
        fileIcon ? image(fileIcon).size(14) : modIcon && svg(modIcon).size(14).text_color(t.muted),
        div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name),
      ].filter(Boolean);
    };
    const d = this.drag, held = d?.moving ? shown.find(c => c.id === d.id) : null;
    const item = (c, i) => {
      // The held tab lands on this side of the tab under the pointer (tab.move's position rule).
      const side = held && this.over === c.id && c.id !== held.id ? (d.from < i ? "right" : "left") : null;
      return h_flex().id(`tab-${c.id}`).relative().h(29).px(10).gap(7).rounded(7).items_center().flex_none().text_size(12.8)
        // A rename or status dot on this or an earlier tab can push the active one out.
        .when(i <= active, el => el.on_size_change((_size, cx) => { this.scroll.scroll_to_item(active); cx.notify(); }))
        .border(1).border_color(c.active ? t.border : t.chrome).bg(c.active ? t.raised : t.chrome).text_color(c.active ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover))
        // Held: the hand closes at once; dragged: its place stays, faded, while a copy follows the pointer.
        .when(d?.id === c.id, el => el.cursor_grabbing())
        .when(held?.id === c.id, el => el.opacity(0.35))
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          if (e.click_count === 2) { run("tab.rename", { id: c.id }); return; }
          this.drag = { id: c.id, from: i, startX: e.position.x, grabX: e.local_position?.x ?? 0, x: 0, moving: false };
          this.over = c.id;
          cx.notify();
        })
        .on_hover((hovered, cx) => {
          if (!this.drag) return;
          if (hovered) this.over = c.id; else if (this.over === c.id) this.over = null;
          cx.notify();
        })
        // Middle click closes the tab, as in a browser: pressed and released on the same tab.
        .on_mouse_down("middle", (_e, cx) => { cx.stop_propagation(); this.middle = c.id; })
        .on_mouse_up("middle", (_e, cx) => { cx.stop_propagation(); if (this.middle === c.id) run("tab.close", { id: c.id }); this.middle = null; })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(side), el => el.child(div().absolute().top(4).bottom(4).w(2).rounded(1).bg(t.accent)
          .when(side === "left", m => m.left(-3)).when(side === "right", m => m.right(-3))))
        .children(face(c))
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
    const openPanel = panel && !panel.hidden ? body?.active ?? null : null;
    // Calendar is always offered, and the project panel wherever the space has a project (the
    // project mod publishes them), so their panels are remembered per space like the others.
    const project = space ? shared("project.spaces")?.[space.name] ?? null : null;
    const enabled = [...(shared("workspace.panels") ?? ["files", "changes"]), "calendar", ...(project ? ["project"] : [])];
    this.syncPanel(space, panel, body, enabled);
    const panelButton = (id, label, icon) => {
      const on = openPanel === id;
      const key = shortcut(`tabs-graph.${id}`);
      return h_flex().id(`panel-${id}`).h(26).px(8).gap(5).flex_none().items_center().rounded(6)
        .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .when(Boolean(key), el => el.tooltip(`${label}  ${key}`))
        .on_click(() => this.togglePanel(id)).child(svg(icon).size(14)).child(label);
    };
    // The held tab's copy, lifted above the strip, kept where the pointer grabbed it. It has no
    // handlers, so it takes no pointer events and the tab beneath still reads as hovered.
    const ghost = held && h_flex().absolute().top(0).bottom(0).left(Math.max(0, d.x - d.grabX)).items_center()
      .child(h_flex().h(29).px(10).gap(7).rounded(7).items_center().text_size(12.8)
        .bg(t.raised).border(1).border_color(t.accent).text_color(t.foreground).shadow_lg()
        .children(face(held)));
    return h_flex().relative().size_full().min_w(0).px(10).pl(lightsPadding).gap(3).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .when(Boolean(held), el => el.cursor_grabbing())
      .on_window_mouse_move((e, cx) => this.dragMove(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.dragEnd(cx))
      .on_scroll_wheel(e => this.wheel(e))
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(3).overflow_x_scrollbar().track_scroll(this.scroll)
        .on_size_change((_size, cx) => { if (active >= 0) { this.scroll.scroll_to_item(active); cx.notify(); } })
        .children(shown.map(item)))
      .child(button("tab-new", "+", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })))
      .child(this.calendarButton(panelButton, openPanel === "calendar", t, stop))
      .when(Boolean(project), el => el.child(this.projectButton(space.name, project, openPanel === "project", t, stop)))
      .when(w?.buttons, el => el.child(button("minimize", w.platform === "windows" ? svg("mods/tabs-graph/win-min.svg").size(16) : "−", () => run("window.minimize")))
        .child(button("maximize", w.platform === "windows" ? svg(`mods/tabs-graph/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", () => run("window.maximize")))
        .child(button("close-window", w.platform === "windows" ? svg("mods/tabs-graph/win-close.svg").size(16) : svg("mods/pane/close.svg").size(13), () => run("window.close"))))
      .when(Boolean(ghost), el => el.child(ghost));
  }
}
