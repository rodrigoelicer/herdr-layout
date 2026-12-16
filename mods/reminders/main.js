// Reminders: something to do at a set time and, when it has them, the folder to do it in and
// the first message for the Claude chat that does it. Claude Code adds them
// (claude-mods/reminders: "remind me on Monday to…"); this lists them in the right drawer (the
// rail mod opens it): due, later today, upcoming, and done folded at the bottom. A click on one
// shows its notes, links and Claude's message, with Open (a new tab in its folder running Claude
// with that message), Done, Change time (a day and a time to type) and, from an hour before it's
// due, Snooze. With props {view: "status"} it draws nothing: a zero-width
// copy in the status bar that posts a toast with a sound when one falls due (or on start, for one
// that fell due while Herdr was closed), closes it once that reminder is done or moved, and
// publishes "reminders.due" for the rail's button. Only that copy does, so nothing fires twice.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, InputState, Input } from "gpui-base";
import { theme, notify, closeOverlay, shared, setShared, checking, props, exec, settings, layout, run, spaces, panes, home, watchFolder, window } from "herdr";
import { DIR, load, update, groups, dueLabel, dateLabel, iso, SNOOZES, SNOOZE_FROM, dayField, timeField, nextHour, parseWhen } from "./feed.js";

// Checks for one falling due and refreshes the countdowns; re-reads in case the folder watch
// was reclaimed.
const EVERY = 30_000;
const SOUND = "Glass";
const PROMPT_SHORT = 600, DONE_SHOWN = 20;
// This copy's block in the drawer, at 0 px while another tool is picked or the drawer is closed.
const BLOCK = "drawer-reminders", DRAWER = "drawer";
const find = (node, id) => (node?.id === id ? node : (node?.children ?? []).reduce((found, child) => found ?? find(child, id), null));
const icon = (name) => `mods/reminders/${name}.svg`;
const stop = (_e, cx) => cx.stop_propagation();
const trim = (p) => (p ? p.replace(/\/+$/, "") : p);
const tilde = (p) => (p && (p === home() || p.startsWith(`${home()}/`)) ? `~${p.slice(home().length)}` : p);
const folderName = (p) => (p ? trim(p).split("/").pop() || p : null);
const key = (r) => `${r.id}@${r.due}`;

// Silent when Herdr's own sounds are off (Settings > Play sounds).
function chime() {
  if (settings()?.sounds?.enabled === false) return;
  exec("/usr/bin/afplay", [`/System/Library/Sounds/${SOUND}.aiff`]).catch(() => {});
}

// Where a space is now, the place its name shows: its first terminal's live folder, else the
// folder it was made in (empty: home). A space keeps the folder it was made in after its
// terminals move elsewhere, so that alone doesn't say which project it is.
function place(s, ps) {
  const tabs = new Set(s.tabs.map((t) => t.id));
  return trim(ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder) || home();
}

// Whether `path` is `folder` or inside the same git checkout (a reminder's folder is its
// project's top folder; a terminal may be in a subfolder of it).
async function within(path, folder) {
  if (path === folder) return true;
  if (!path?.startsWith(`${folder}/`)) return false;
  const r = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: path }).catch(() => null);
  return r?.code === 0 && trim(r.stdout.trim()) === folder;
}

// The space on this computer already in `folder`, the shown one first: one whose place is
// there, else one with any terminal there. Null when there's none.
async function spaceIn(folder) {
  const ps = panes(), local = spaces().filter((s) => !s.machine);
  const order = [...local.filter((s) => s.active), ...local.filter((s) => !s.active)];
  for (const s of order) if (await within(place(s, ps), folder)) return s;
  for (const s of order) {
    const tabs = new Set(s.tabs.map((t) => t.id));
    for (const p of ps) if (tabs.has(p.tab) && p.cwd && (await within(trim(p.cwd), folder))) return s;
  }
  return null;
}

function store(name, value) {
  try { if (value === undefined) return JSON.parse(localStorage.getItem(name) ?? "null"); localStorage.setItem(name, JSON.stringify(value)); }
  catch { return null; }
}

export default class Reminders extends View {
  init(_props, cx) {
    this.status = props()?.view === "status";
    this.list = null; this.error = null; this.skipped = 0;
    this.open = null; this.snoozing = null; this.editing = null; this.showDone = false;
    // The time editor's fields, made on its first use: an InputState can't be made while rendering.
    this.dayInput = null; this.timeInput = null; this.typing = null;
    // Which reminders already had their toast, by id and due time: snoozing one gives it a new one.
    this.reminded = new Set((this.status && store("reminded")) || []);
    // The toasts still up, by id, each with the reminders it's for (by id and due time).
    this.toasts = new Map();
    this.published = JSON.stringify(shared("reminders.due") ?? null);
    if (checking()) return;
    cx.spawn(async (cx) => {
      // The folder must exist before it can be watched; Claude's side writes into it.
      await exec("mkdir", ["-p", DIR]).catch(() => {});
      await this.reload(cx);
      for (;;) {
        await watchFolder(DIR);
        await this.reload(cx);
      }
    });
    cx.timer.every(EVERY, (cx) => { cx.spawn(async (cx) => { await this.reload(cx); }); });
  }

  // Every redraw redraws the whole window: one comes when what was read changed, and on the
  // clock (for "25 min overdue") only from the panel while it can be seen. The status copy keeps
  // reminding either way.
  async reload(cx) {
    const r = await load(), read = JSON.stringify([r.reminders, r.skipped, r.error]);
    if (r.reminders) { this.list = r.reminders; this.skipped = r.skipped; }
    this.error = r.error;
    if (this.status && this.list) { this.remind(Date.now()); this.publish(Date.now()); }
    const changed = read !== this.read;
    this.read = read;
    if (changed || (!this.status && this.shown && window()?.visible !== false)) cx.notify();
  }

  // Written only when it changes: every write redraws every mod.
  publish(now) {
    const g = groups(this.list, now), next = g.today[0] ?? g.later[0] ?? null;
    const value = { count: g.due.length, titles: g.due.slice(0, 3).map((r) => r.title), next: next ? { title: next.title, at: next.at } : null };
    const text = JSON.stringify(value);
    if (text !== this.published) { this.published = text; setShared("reminders.due", value); }
  }

  // One toast per reminder as it falls due (one for all when more than two come at once), and
  // one sound. A click opens the drawer on Reminders. A toast goes once none of its reminders is
  // due anymore (done, snoozed, moved or removed).
  remind(now) {
    const due = groups(this.list, now).due, keys = new Set(due.map(key));
    let changed = false;
    for (const k of this.reminded) if (!keys.has(k)) { this.reminded.delete(k); changed = true; }
    for (const [id, ks] of this.toasts) {
      if (ks.some((k) => keys.has(k))) continue;
      this.toasts.delete(id);
      try { closeOverlay(id); } catch {}
    }
    const fresh = due.filter((r) => !this.reminded.has(key(r)));
    if (fresh.length) {
      for (const r of fresh) this.reminded.add(key(r));
      changed = true;
      const action = { name: "rail.reminders" };
      if (fresh.length <= 2) {
        for (const r of fresh) {
          const late = now - r.at >= 5 * 60_000 ? `Was due ${dateLabel(r.at, now)}` : "Due now";
          const where = r.folder ? ` · ${folderName(r.folder)}` : "";
          this.toasts.set(notify({ title: r.title, body: `${late}${where}. Click to see it.`, level: "info", timeout: 600_000, action }), [key(r)]);
        }
      } else {
        this.toasts.set(notify({ title: `${fresh.length} reminders due`, body: fresh.map((r) => r.title).join(" · "), level: "info", timeout: 600_000, action }), fresh.map(key));
      }
      chime();
    }
    if (changed) store("reminded", [...this.reminded]);
  }

  // ---- Actions ----

  change(cx, what, fn) {
    cx.spawn(async (cx) => {
      try { await update(fn); }
      catch (e) { notify({ title: `Reminder not ${what}`, body: String(e?.message ?? e), level: "error" }); }
      await this.reload(cx);
    });
  }

  done(r, cx) { this.open = null; this.change(cx, "marked done", (list) => list.map((x) => (x.id === r.id ? { ...x, status: "done", done_at: iso(Date.now()) } : x))); }
  undo(r, cx) { this.change(cx, "reopened", (list) => list.map((x) => (x.id === r.id ? { ...x, status: "pending", done_at: undefined } : x))); }
  remove(r, cx) { this.open = null; this.change(cx, "removed", (list) => list.filter((x) => x.id !== r.id)); }
  move(r, at, what, cx) {
    this.open = null; this.snoozing = null; this.editing = null;
    this.change(cx, what, (list) => list.map((x) => (x.id === r.id ? { ...x, due: iso(at) } : x)));
  }

  // Opens the time editor on r with its due time in it, or the next whole hour once that has
  // passed; a second press closes it.
  edit(r, cx) {
    this.snoozing = null;
    if (this.editing === r.id) { this.editing = null; return; }
    this.editing = r.id;
    if (!this.dayInput) {
      this.dayInput = InputState.new({ placeholder: "YYYY-MM-DD" });
      this.timeInput = InputState.new({ placeholder: "HH:MM" });
      for (const [name, input] of [["day", this.dayInput], ["time", this.timeInput]]) {
        input.on("change", (_e, cx) => cx.notify());
        input.on("submit", (_e, cx) => this.saveTime(cx));
        input.on("focus", (_e, cx) => { this.typing = name; cx.notify(); });
        input.on("blur", (_e, cx) => { if (this.typing === name) this.typing = null; cx.notify(); });
      }
    }
    const now = Date.now(), at = r.at > now ? r.at : nextHour(now);
    this.dayInput.set_value(dayField(at));
    this.timeInput.set_value(timeField(at));
    // The field is drawn on the next frame; focusing before that doesn't take.
    cx.timer.after(50, () => { if (this.editing === r.id) this.timeInput.focus(); });
  }

  saveTime(cx) {
    const r = this.list?.find((x) => x.id === this.editing);
    const when = parseWhen(this.dayInput.value(), this.timeInput.value(), Date.now());
    if (r && when.at) this.move(r, when.at, "moved", cx);
    cx.notify();
  }

  // A new tab running Claude with the reminder's message: in the space already in its folder,
  // else a new space there; without a folder, in the shown space.
  start(r, cx) {
    const folder = trim(r.folder) || null;
    const args = { argv: ["claude"], ...(r.prompt ? { task: r.prompt } : {}), ...(folder ? { folder } : {}) };
    cx.spawn(async () => {
      try {
        const space = folder ? await spaceIn(folder) : spaces().find((s) => s.active);
        if (space || !folder) run("tab.new", { ...args, ...(space ? { space: space.id } : {}) });
        else run("space.new", args);
      } catch (e) {
        notify({ title: "Claude not started", body: String(e?.message ?? e), level: "error" });
      }
    });
  }

  // ---- View ----

  render(cx) {
    if (this.status) return div();
    // Out of sight it draws nothing, and it shows again with the first due one open.
    const px = (id) => find(layout(), id)?.size?.px;
    const shown = px(BLOCK) !== 0 && px(DRAWER) !== 0;
    if (shown && !this.shown) {
      this.snoozing = null; this.editing = null;
      this.open = this.list ? groups(this.list, Date.now()).due[0]?.id ?? null : null;
    }
    this.shown = shown;
    if (!shown) return div();
    return this.panel(theme(), Date.now());
  }

  button(id, label, action, t, opts = {}) {
    const { glyph = null, solid = false, on = false, disabled = false } = opts;
    return h_flex().id(id).h(26).px(9).gap(5).flex_none().items_center().rounded(6).text_size(12)
      .when(!disabled, (el) => el.cursor_pointer()).when(disabled, (el) => el.opacity(0.45))
      .when(solid, (el) => el.bg(t.solid).text_color(t.solid_foreground))
      .when(!solid, (el) => el.border_1().border_color(on ? t.input : t.border).bg(on ? t.selected : t.background).text_color(on ? t.foreground : t.muted)
        .when(!disabled, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground))))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => { cx.stop_propagation(); if (disabled) return; action(cx); cx.notify(); })
      .when(Boolean(glyph), (el) => el.child(svg(icon(glyph)).size(13)))
      .child(label);
  }

  details(r, kind, t, now) {
    const parts = [];
    if (r.notes) parts.push(div().w_full().text_size(12).text_color(t.foreground).child(r.notes));
    const links = (Array.isArray(r.links) ? r.links : []).filter((l) => typeof l?.url === "string");
    if (links.length) parts.push(v_flex().gap(3).children(links.map((l, i) => h_flex().id(`rem-link-${r.id}-${i}`).min_w(0).gap(6).items_center()
      .text_size(12).text_color(t.accent).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); exec("open", [l.url]).catch(() => {}); })
      .child(svg(icon("external-link")).size(12).flex_none())
      .child(div().min_w(0).truncate().child(l.label || l.url.replace(/^https?:\/\//, ""))))));
    if (r.prompt) {
      const text = r.prompt.length > PROMPT_SHORT ? `${r.prompt.slice(0, PROMPT_SHORT).trimEnd()}…` : r.prompt;
      parts.push(v_flex().gap(3)
        .child(div().text_size(11).text_color(t.dim).child(`Open starts Claude in ${tilde(trim(r.folder)) || "the shown space"} with:`))
        .child(div().w_full().pl(8).border_l(2).border_color(t.border).text_size(11.5).text_color(t.muted).child(text)));
    } else if (r.folder) {
      parts.push(div().text_size(11).text_color(t.dim).child(`Open starts Claude in ${tilde(trim(r.folder))}.`));
    }
    if (kind === "done") {
      parts.push(h_flex().gap(6).flex_wrap()
        .child(this.button(`rem-undo-${r.id}`, "Not done", (cx) => this.undo(r, cx), t, { glyph: "undo" }))
        .child(this.button(`rem-remove-${r.id}`, "Remove", (cx) => this.remove(r, cx), t, { glyph: "trash" })));
    } else {
      const soon = r.at - now <= SNOOZE_FROM, snoozing = soon && this.snoozing === r.id, editing = this.editing === r.id;
      parts.push(h_flex().gap(6).flex_wrap()
        .child(this.button(`rem-start-${r.id}`, "Open in Claude", (cx) => this.start(r, cx), t, { solid: true }))
        .child(this.button(`rem-done-${r.id}`, "Done", (cx) => this.done(r, cx), t, { glyph: "check" }))
        .when(soon, (el) => el.child(this.button(`rem-snooze-${r.id}`, "Snooze", () => { this.editing = null; this.snoozing = snoozing ? null : r.id; }, t, { glyph: "alarm-clock", on: snoozing })))
        .child(this.button(`rem-edit-${r.id}`, "Change time", (cx) => this.edit(r, cx), t, { glyph: "calendar-clock", on: editing })));
      if (snoozing) parts.push(h_flex().gap(6).flex_wrap().children(SNOOZES.map((s) =>
        this.button(`rem-snooze-${r.id}-${s.id}`, s.label, (cx) => this.move(r, s.at(now), "snoozed", cx), t))));
      if (editing && this.dayInput) parts.push(this.timeEditor(r, t, now));
    }
    return v_flex().pl(18).gap(10).children(parts);
  }

  // Day and time fields, what they read as, and Save. Enter saves, Escape closes it.
  timeEditor(r, t, now) {
    const when = parseWhen(this.dayInput.value(), this.timeInput.value(), now);
    const field = (name, input, w) => h_flex().id(`rem-${name}-${r.id}`).w(w).h(26).px(8).flex_none().items_center().rounded(6).border_1()
      .border_color(this.typing === name ? t.accent : t.input).bg(t.background).cursor_text()
      // A press on the frame starts typing too.
      .on_mouse_down("left", (_e, cx) => { if (this.typing !== name) input.focus(); cx.stop_propagation(); })
      .child(Input.new(input).flex_1().h_full().text_size(12).text_color(t.foreground));
    return v_flex().id(`rem-editor-${r.id}`).gap(5)
      .on_mouse_down("left", stop).on_click(stop)
      .on_key_down((e, cx) => { if (e.key === "escape") { this.editing = null; cx.stop_propagation(); cx.notify(); } })
      .child(h_flex().gap(6).items_center()
        .child(field("day", this.dayInput, 106))
        .child(field("time", this.timeInput, 62))
        .child(this.button(`rem-save-${r.id}`, "Save", (cx) => this.saveTime(cx), t, { solid: true, disabled: !when.at })))
      .child(div().text_size(11).text_color(when.at ? t.dim : t.ansi1).child(when.at ? when.label : when.error));
  }

  row(r, kind, t, now) {
    const open = this.open === r.id, done = kind === "done";
    const when = done ? `Done ${dateLabel(Date.parse(r.done_at ?? "") || r.at, now)}` : dueLabel(r.at, now);
    const sub = [when, folderName(r.folder)].filter(Boolean).join(" · ");
    const mark = done ? svg(icon("check")).size(12).text_color(t.dim)
      : div().size(8).rounded(4).bg(kind === "due" ? t.ansi3 : kind === "today" ? t.accent : t.dim);
    return v_flex().id(`rem-${r.id}`).flex_none().px(8).py(7).gap(9).rounded(7).cursor_pointer()
      .when(open, (el) => el.bg(t.selected)).hover((s) => s.bg(open ? t.selected : t.hover))
      .on_click((_e, cx) => { this.open = open ? null : r.id; this.snoozing = null; this.editing = null; cx.notify(); })
      .child(h_flex().gap(10).items_start()
        .child(div().w(8).h(17).flex_none().flex().items_center().justify_center().child(mark))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().min_w(0).when(!open, (el) => el.truncate()).when(done, (el) => el.text_color(t.muted)).child(r.title))
          .child(div().min_w(0).truncate().text_size(11).text_color(kind === "due" ? t.ansi3 : t.dim).child(sub))))
      .when(open, (el) => el.child(this.details(r, kind, t, now)));
  }

  heading(text, t, extra = null) {
    return h_flex().px(8).pt(10).pb(3).gap(6).items_center().text_size(11).font_semibold().text_color(t.muted)
      .child(text).when(Boolean(extra), (el) => el.child(div().font_normal().text_color(t.dim).child(extra)));
  }

  empty(t) {
    return v_flex().flex_1().min_h(0).items_center().justify_center().gap(8).px(24).pb(30)
      .child(svg(icon("bell")).size(26).text_color(t.muted))
      .child(div().text_size(14).font_semibold().text_center().child("No reminders"))
      .child(div().max_w(290).text_center().text_size(12).text_color(t.muted)
        .child("Ask Claude to remind you of something (“remind me on Monday to check the bill”). It shows here, and a toast comes when it's due."));
  }

  panel(t, now) {
    const list = this.list ?? [], g = groups(list, now);
    const header = h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().font_semibold().child("Reminders"))
      .when(this.list !== null, (el) => el.child(div().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(10)
        .text_color(g.due.length ? t.ansi3 : t.muted)
        .child(g.due.length ? `${g.due.length} due` : g.today.length || g.later.length ? "Nothing due" : "All done")));
    const root = v_flex().id("reminders").size_full().min_h(0).overflow_hidden().bg(t.chrome).text_color(t.foreground).text_size(13).child(header);
    const pending = g.due.length + g.today.length + g.later.length;
    if (this.list === null && !this.error) return root.child(v_flex().flex_1().items_center().justify_center().text_size(12).text_color(t.dim).child("Reading reminders…"));

    const body = [];
    if (!pending && !g.done.length) body.push(this.empty(t));
    else {
      const section = (title, rows, kind) => {
        if (!rows.length) return;
        body.push(this.heading(title, t));
        for (const r of rows) body.push(this.row(r, kind, t, now));
      };
      section("Due", g.due, "due");
      section("Later today", g.today, "today");
      section("Upcoming", g.later, "later");
      if (!pending) body.push(div().px(8).py(12).text_size(12).text_color(t.dim).child("Nothing left to do."));
      if (g.done.length) {
        body.push(h_flex().id("rem-done-toggle").mt(6).px(8).py(4).gap(4).items_center().rounded(6).cursor_pointer()
          .text_size(11).font_semibold().text_color(t.muted).hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => { this.showDone = !this.showDone; cx.notify(); })
          .child(svg(icon(this.showDone ? "chevron-down" : "chevron-right")).size(13))
          .child(`Done (${g.done.length})`));
        if (this.showDone) for (const r of g.done.slice(0, DONE_SHOWN)) body.push(this.row(r, "done", t, now));
      }
    }
    const scrolls = pending || g.done.length;
    return root
      .when(Boolean(scrolls), (el) => el.child(div().flex_1().min_h(0).relative()
        .child(v_flex().id("rem-list").absolute().inset_0().overflow_y_scroll().p(6).children(body))
        .child(Scrollbar.vertical("rem-list").absolute().inset_0())))
      .when(!scrolls, (el) => el.children(body))
      .when(Boolean(this.error) || this.skipped > 0, (el) => el.child(div().flex_none().px(12).py(8).border_t(1).border_color(t.border)
        .text_size(11.5).text_color(t.ansi1)
        .child(this.error ?? `${this.skipped} reminder${this.skipped === 1 ? "" : "s"} in the file can't be shown (no id, title or valid due time).`)));
  }
}
