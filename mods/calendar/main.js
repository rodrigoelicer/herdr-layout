// Calendar: one day of meetings at a time from every calendar on this Mac (Google and
// Outlook included, once their accounts are in System Settings > Internet Accounts), with
// Join buttons, and a meeting's details when it is clicked, in a popup over the status bar.
// With props {view: "status"} it is the status bar's chip: the meeting on now and the next one
// within ALERT, counting down, which opens that popup on today's meetings when clicked and
// closes it when clicked again. That copy also posts reminders (toast and sound) before and as
// each meeting starts and answers `calendar.join` and `calendar.open`. Only it does, so nothing
// fires twice; removing its block from the layout stops all of it.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, TextView } from "gpui-base";
import { theme, notify, nextCommand, setShared, checking, props, exec, settings, layout, run, openOverlay, closeOverlay } from "herdr";
import {
  feed, reading, stale, loadFeed, read, readDay, readEvent, HelperMissing, openUrl, copy, PRIVACY, ACCOUNTS,
  hidden, visible, today, onDay, nowAndNext, alertOf, span, colorOf, service, ALERT,
} from "./feed.js";

// Two reminders per meeting, each a toast and one of macOS's own sounds: HEADS_UP before it
// starts, and as it starts. The second still fires up to LATE after the start (this copy
// checks every 15 s, and a Mac may wake just after), never later.
const HEADS_UP = 10 * 60_000, LATE = 2 * 60_000;
const SOUND = { soon: "Glass", start: "Hero" };
const SOON = 10 * 60_000; // a meeting starting within this puts Join up front
const URGENT = 5 * 60_000; // the chip's countdown turns amber from this before a meeting
const LIST_WIDTH = 380, LIST_HEIGHT = 560;
// The status bar block the chip sizes to fit its text (its own, in layouts/main-graph.json).
const BLOCK = "status-calendar";
// The open popup's overlay id, shared with the chip (another copy) so a second click closes it.
// A press on the chip is also a press outside the popup, which closes it, possibly before the
// chip hears the press: `closedAt` tells the chip that press closed the list, so it doesn't
// open it again.
const popup = globalThis[Symbol.for("herdr.calendarPopup.v1")] ??= { id: null, closedAt: 0 };
const find = (node, id) => (node?.id === id ? node : (node?.children ?? []).reduce((found, child) => found ?? find(child, id), null));
const NOTES_SHORT = 1500, GUESTS_SHORT = 12;
const icon = (name) => `mods/calendar/${name}.svg`;
const stop = (_e, cx) => cx.stop_propagation();
const failure = (e) => (e instanceof HelperMissing ? "helper" : String(e?.message ?? e));

// Silent when Herdr's own sounds are off (Settings > Play sounds).
function chime(name) {
  if (settings()?.sounds?.enabled === false) return;
  exec("/usr/bin/afplay", [`/System/Library/Sounds/${name}.aiff`]).catch(() => {});
}

function store(key, value) {
  try { if (value === undefined) return JSON.parse(localStorage.getItem(key) ?? "null"); localStorage.setItem(key, JSON.stringify(value)); }
  catch { return null; }
}

// Notes as Markdown for TextView: every punctuation mark escaped so nothing in them reads
// as formatting, links made clickable and shortened, and each line kept (a trailing
// backslash is a hard line break; HTML's <br> is not honoured there).
const escMd = (s) => s.replace(/[\\`*_{}[\]()#+\-.!|<>~&]/g, "\\$&");
function notesMarkdown(text) {
  const line = (l) => {
    let out = "", last = 0;
    for (const m of l.matchAll(/https?:\/\/[^\s<>"')\]]+/g)) {
      const url = m[0].replace(/[.,;:!?]+$/, "");
      const bare = url.replace(/^https?:\/\//, "");
      out += escMd(l.slice(last, m.index)) + `[${escMd(bare.length > 48 ? `${bare.slice(0, 47)}…` : bare)}](<${url}>)`;
      last = m.index + url.length;
    }
    return out + escMd(l.slice(last));
  };
  return text.split(/\n{2,}/).map((p) => p.split("\n").map((l) => line(l.trim())).filter(Boolean).join("\\\n")).join("\n\n");
}

const ANSWER = { accepted: "Accepted", tentative: "Maybe", pending: "Not answered", declined: "Declined" };
const GUEST_ORDER = { accepted: 0, tentative: 1, pending: 2, delegated: 3, declined: 4 };
const guestName = (a) => a.name || a.email || "Unknown guest";

export default class Calendar extends View {
  init(_props, cx) {
    this.status = props()?.view === "status";
    this.data = null; this.seen = -1; this.loading = false; this.choosing = false;
    this.offset = 0; this.extra = null; this.dayLoading = null;
    this.detail = null; this.notesOpen = false; this.guestsOpen = false; this.copied = null;
    this.reminded = new Map(Object.entries((this.status && store("reminded")) || {}));
    if (checking()) return;
    // Each popup is a new copy, so it always opens on today's meetings.
    if (props()?.overlay) popup.id = props().overlay;
    if (this.status) cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "join") this.join();
        else if (command === "open" && !popup.id) this.openList();
        cx.notify();
      }
    });
    this.tick(cx);
    cx.timer.every(15_000, (cx) => this.tick(cx));
  }

  tick(cx) {
    if (feed().at !== this.seen) this.reload(cx);
    if (stale() && !reading()) this.read(cx);
    if (this.status) this.remind(Date.now());
    cx.notify();
  }

  close() {
    if (popup.id === props()?.overlay) { popup.id = null; popup.closedAt = Date.now(); }
  }

  // Above the last press on the chip, reaching left of it; centred when the chip was never
  // pressed (a reminder's click opens it too).
  openList() {
    const p = this.pressedAt;
    const height = p ? Math.max(260, Math.min(LIST_HEIGHT, p.y - 22)) : LIST_HEIGHT;
    popup.id = openOverlay({ mod: "calendar", kind: p ? "popup" : "dialog", width: LIST_WIDTH, height, props: { height },
      ...(p ? { at: { x: Math.max(8, p.x + 60 - LIST_WIDTH), y: Math.max(8, p.y - height - 14) } } : {}) });
  }

  read(cx, mode = "events", opts = {}) { cx.spawn(async () => { await read(mode, opts); }); }

  reload(cx) {
    if (this.loading) return;
    this.loading = true;
    const at = feed().at;
    cx.spawn(async (cx) => {
      const data = await loadFeed();
      if (data) this.data = data;
      this.seen = at; this.loading = false;
      if (this.status) this.remind(Date.now());
      cx.notify();
    });
  }

  // A toast per meeting at each stage ("soon", HEADS_UP before; "start"), with one sound per
  // check however many meetings it covers; clicking joins, or opens the panel when the meeting
  // has no link. Kept across reloads, keyed by stage and occurrence, so a save repeats none.
  remind(now) {
    if (this.data?.status !== "authorized") return;
    let changed = false, sound = null;
    for (const [key, start] of this.reminded) if (start < now - 3_600_000) { this.reminded.delete(key); changed = true; }
    for (const e of visible(this.data)) {
      if (e.allDay) continue;
      const lead = e.start - now;
      const stage = lead > 0 ? (lead <= HEADS_UP ? "soon" : null) : -lead < LATE && now < e.end ? "start" : null;
      const key = `${stage}:${e.id}`;
      if (!stage || this.reminded.has(key)) continue;
      this.reminded.set(key, e.start); changed = true;
      if (sound !== SOUND.start) sound = SOUND[stage];
      notify({
        title: e.title,
        body: `${stage === "soon" ? `Starts in ${span(lead)}` : "Starting now"} (${e.startLabel} to ${e.endLabel})${e.link ? ". Click to join." : ""}`,
        level: "info", timeout: 120_000,
        action: { name: e.link ? "calendar.join" : "calendar.open" },
      });
    }
    if (sound) chime(sound);
    if (changed) store("reminded", Object.fromEntries(this.reminded));
  }

  // A reminder's click means the meeting it named: one that started under LATE ago (the
  // "Starting now" toast), else the one about to start, before one already running.
  join() {
    const now = Date.now(), { current, next } = nowAndNext(this.data, visible(this.data), now);
    const fresh = current.find((e) => e.link && now - e.start < LATE);
    const soon = next && next.link && next.start - now <= SOON ? next : null;
    const target = fresh ?? soon ?? current.find((e) => e.link) ?? (next?.link ? next : null);
    if (target) openUrl(target.link);
    else notify({ title: "No meeting to join", body: "Nothing on now or later today has a meeting link.", level: "info", timeout: 5000 });
  }

  render(cx) {
    if (feed().at !== this.seen) this.reload(cx);
    const t = theme();
    if (this.status) return this.statusChip(t);
    if (this.data?.status === "authorized") this.ensureDay(cx);
    return this.panel(t);
  }

  // The meeting on now (green, with the time left) and the next one starting within ALERT,
  // whose countdown turns amber from URGENT; just "Calendar" when neither. Its block is resized
  // to the chip's width, so the status bar has no gap beside it whatever the titles are.
  statusChip(t) {
    const now = Date.now(), alert = alertOf(this.data, now);
    const current = alert?.current?.find((e) => e.start <= now && now < e.end) ?? null;
    const next = alert?.next && alert.next.start > now ? alert.next : null;
    const urgent = next && next.start - now <= URGENT;
    const icon = (color) => svg("mods/calendar/calendar.svg").size(13).flex_none().text_color(color);
    const title = (e) => div().min_w(0).max_w(170).truncate().text_color(t.foreground).child(e.title);
    const open = Boolean(popup.id);
    const tip = open ? "Close today's meetings" : "Today's meetings";
    const chip = h_flex().id("cal-chip").flex_none().h(20).px(6).gap(6).items_center().rounded(5).cursor_pointer()
      .bg(open ? t.selected : t.chrome).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip).accessibility_label(tip)
      .on_size_change((size) => this.fit(size.width))
      // A click carries no position; the press before it does, window-relative.
      .on_mouse_down("left", (e) => { this.pressedAt = e.position; this.closing = open || Date.now() - popup.closedAt < 200; })
      .on_click(() => { if (this.closing) { if (popup.id) closeOverlay(popup.id); } else this.openList(); });
    if (!current && !next) return this.statusBar(t).child(chip.child(icon(t.muted)).child(div().child("Calendar")));
    return this.statusBar(t).child(chip
      .child(icon(current ? t.ansi2 : urgent ? t.ansi3 : t.muted))
      .when(Boolean(current), (el) => el.child(title(current)).child(div().flex_none().text_color(t.ansi2).child(`${span(current.end - now)} left`)))
      .when(Boolean(current && next), (el) => el.child(div().flex_none().text_color(t.dim).child("· Next")))
      .when(Boolean(next), (el) => el.child(title(next)).child(div().flex_none().text_color(urgent ? t.ansi3 : t.muted).child(`in ${span(next.start - now)}`))));
  }

  statusBar(t) {
    return h_flex().size_full().min_w(0).px(6).items_center().justify_end().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted);
  }

  // Changes the block only when the chip's width does: every resize is saved with the layout.
  fit(width) {
    const want = Math.ceil(width) + 12, have = find(layout(), BLOCK)?.size?.px;
    if (have !== undefined && Math.abs(have - want) > 1) run("layout.resize", { id: BLOCK, px: want });
  }

  // ---- The shown day ----

  // From the shared week when it holds the day, else the day read on its own.
  shownDay(now) {
    const d = this.data, i = (d?.days ?? []).findIndex((x) => x.start <= now && now < x.end);
    if (i >= 0 && d.days[i + this.offset]) return { day: d.days[i + this.offset], data: d };
    if (this.extra?.offset === this.offset && this.extra.data?.days?.[0]) return { day: this.extra.data.days[0], data: this.extra.data };
    return null;
  }

  ensureDay(cx) {
    const offset = this.offset, hit = this.shownDay(Date.now());
    if (hit?.data === this.data) return;
    if (this.dayLoading === offset || (this.extra?.offset === offset && !stale(this.extra.at))) return;
    this.dayLoading = offset;
    cx.spawn(async (cx) => {
      try {
        const data = await readDay(offset);
        if (data) this.extra = { offset, data, at: Date.now(), error: null };
      } catch (e) { this.extra = { offset, data: this.extra?.offset === offset ? this.extra.data : null, at: Date.now(), error: failure(e) }; }
      finally { if (this.dayLoading === offset) this.dayLoading = null; cx.notify(); }
    });
  }

  go(offset, cx) { this.offset = offset; this.detail = null; this.ensureDay(cx); cx.notify(); }

  openDetail(e, cx) {
    const key = e.id;
    this.detail = { key, summary: e, data: null, error: null, loading: true };
    this.notesOpen = false; this.guestsOpen = false;
    cx.spawn(async (cx) => {
      try {
        const data = await readEvent(e);
        if (this.detail?.key === key && data) this.detail.data = data;
      } catch (err) { if (this.detail?.key === key) this.detail.error = failure(err); }
      finally { if (this.detail?.key === key) this.detail.loading = false; cx.notify(); }
    });
    cx.notify();
  }

  // ---- Panel pieces ----

  iconButton(id, glyph, label, action, t, on = false, spinning = false) {
    return div().id(id).tooltip(label).accessibility_label(label).size(26).flex_none().flex().items_center().justify_center().rounded(6)
      .cursor_pointer().bg(on ? t.selected : t.background).text_color(on ? t.foreground : t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); action(cx); cx.notify(); })
      .child(spinning ? svg(icon(glyph)).size(14).spin(900) : svg(icon(glyph)).size(14));
  }

  empty(t, title, body, button) {
    return v_flex().flex_1().min_h(0).items_center().justify_center().gap(8).px(24).pb(30)
      .child(svg(icon("calendar")).size(26).text_color(t.muted))
      .child(div().text_size(14).font_semibold().text_center().child(title))
      .when(Boolean(body), (e) => e.child(div().max_w(290).text_center().text_size(12).text_color(t.muted).child(body)))
      .when(Boolean(button), (e) => e.child(div().id("cal-empty-action").mt(4).h(28).px(12).flex().items_center().rounded(7)
        .bg(t.solid).text_color(t.solid_foreground).text_size(12).cursor_pointer().on_click(button[1]).child(button[0])));
  }

  joinButton(id, e, prominent, t, label = "Join") {
    const press = (_e, cx) => { cx.stop_propagation(); openUrl(e.link); };
    if (!prominent) return div().id(id).tooltip("Join the meeting").accessibility_label("Join the meeting").size(26).flex_none().flex().items_center().justify_center().rounded(6)
      .cursor_pointer().text_color(t.muted).hover((s) => s.bg(t.selected).text_color(t.foreground)).on_mouse_down("left", stop).on_click(press)
      .child(svg(icon("video")).size(14));
    return h_flex().id(id).h(26).px(9).gap(5).flex_none().items_center().rounded(6).bg(t.solid).text_color(t.solid_foreground).text_size(12)
      .cursor_pointer().on_mouse_down("left", stop).on_click(press).child(svg(icon("video")).size(13)).child(label);
  }

  dayBar(day, t) {
    const nav = (id, glyph, label, to) => div().id(id).tooltip(label).accessibility_label(label).size(26).flex_none().flex().items_center().justify_center()
      .rounded(6).cursor_pointer().text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => this.go(to, cx)).child(svg(icon(glyph)).size(15));
    return h_flex().h(40).flex_none().px(8).gap(2).items_center().border_b(1).border_color(t.border)
      .child(nav("cal-prev", "chevron-left", "Previous day", this.offset - 1))
      .child(nav("cal-next", "chevron-right", "Next day", this.offset + 1))
      .child(h_flex().flex_1().min_w(0).pl(6).gap(8).items_center()
        .child(div().flex_none().font_semibold().text_color(day ? t.foreground : t.dim).child(day?.label ?? "Loading…"))
        .when(Boolean(day) && day.label !== day.date, (el) => el.child(div().min_w(0).truncate().text_size(12).text_color(t.dim).child(day.date))))
      .when(this.offset !== 0, (el) => el.child(div().id("cal-today").h(24).px(9).flex_none().flex().items_center().rounded(6).border_1().border_color(t.border)
        .text_size(12).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => this.go(0, cx)).child("Today")));
  }

  chip(text, fg, t) {
    return div().flex_none().px(5).rounded(4).border_1().border_color(t.border).text_size(10).text_color(fg).child(text);
  }

  // Your answer beside the title: a quiet check for the usual case, a chip for a meeting
  // still waiting on you or canceled. Nothing on events you aren't a guest of.
  answerMark(e, id, t) {
    if (e.canceled) return this.chip("Canceled", t.ansi1, t);
    if (e.response === "accepted") return div().id(id).flex_none().tooltip("Accepted").accessibility_label("Accepted")
      .text_color(t.ansi2).child(svg(icon("check")).size(12));
    if (e.response === "pending") return this.chip(ANSWER.pending, t.muted, t);
    if (e.response === "tentative") return this.chip(ANSWER.tentative, t.ansi3, t);
    return null;
  }

  eventRow(e, day, now, color, calendars, t) {
    const past = e.end <= now, live = !e.canceled && !e.allDay;
    const on = live && e.start <= now && now < e.end, lead = e.start - now, soon = live && lead > 0 && lead <= SOON;
    // On now in green, starting within ALERT in amber.
    const state = on ? [t.ansi2, `Now, ${span(e.end - now)} left`] : live && lead > 0 && lead <= ALERT ? [t.ansi3, `Starts in ${span(lead)}`] : null;
    const mark = this.answerMark(e, `cal-answer-${day.start}-${e.id}`, t);
    const place = e.location && !/^https?:\/\//i.test(e.location) && !/^microsoft teams meeting$/i.test(e.location) ? e.location : null;
    const sub = [place, calendars.get(e.calendar)?.title].filter(Boolean).join(" · ");
    const [top, bottom] = e.allDay ? ["All day", null] : e.start < day.start ? ["until", e.endLabel] : [e.startLabel, e.endLabel];
    return h_flex().id(`cal-${day.start}-${e.id}`).min_h(44).flex_none().px(8).py(5).gap(10).items_center().rounded(7).cursor_pointer()
      .when(on, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).when(past || e.canceled, (el) => el.opacity(0.5))
      .on_click((_e, cx) => this.openDetail(e, cx))
      .child(div().w(3).h(30).flex_none().rounded(2).bg(color(e, t.accent)))
      // Wide enough for a 12-hour "10:30 AM" on one line; a label never wraps.
      .child(v_flex().w(60).flex_none().text_size(11.5).whitespace_nowrap()
        .child(div().text_color(t.foreground).child(top))
        .when(Boolean(bottom), (el) => el.child(div().text_color(t.dim).child(bottom))))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().min_w(0).gap(6).items_center()
          .child(div().min_w(0).truncate().when(Boolean(e.canceled), (el) => el.line_through().text_color(t.muted)).child(e.title))
          .when(Boolean(state), (el) => el.child(div().id(`cal-state-${day.start}-${e.id}`).flex_none().tooltip(state[1]).accessibility_label(state[1])
            .text_color(state[0]).child(svg(icon("clock")).size(12))))
          .when(Boolean(mark), (el) => el.child(mark)))
        .when(Boolean(sub), (el) => el.child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(sub))))
      .when(Boolean(e.link) && !past && !e.canceled, (el) => el.child(this.joinButton(`cal-join-${e.id}`, e, on || soon, t)));
  }

  dayList(day, data, now, t) {
    const events = onDay(visible(data, { canceled: true }), day);
    if (!events.length) return [div().px(8).py(12).text_size(12).text_color(t.dim).child(day.offset === 0 ? "No meetings today" : "No meetings")];
    const color = colorOf(data), calendars = new Map((data.calendars ?? []).map((c) => [c.id, c]));
    return events.map((e) => this.eventRow(e, day, now, color, calendars, t));
  }

  // Which calendars show, by account; the choice applies to the status bar and reminders too.
  chooser(d, t) {
    const off = hidden(), cals = d.calendars ?? [];
    const shown = cals.filter((c) => !off.has(c.id)).length;
    const set = (ids) => setShared("calendar.hidden", [...ids]);
    const box = (state, color) => div().size(14).flex_none().flex().items_center().justify_center().rounded(3).border_1()
      .border_color(state === "off" ? t.muted : color).when(state !== "off", (el) => el.bg(color)).text_color("#FFFFFF")
      .when(state === "on", (el) => el.child(svg(icon("check")).size(11)))
      .when(state === "some", (el) => el.child(svg(icon("minus")).size(11)));
    const line = (id, state, color, label, action, strong = false) => h_flex().id(id).h(28).flex_none().px(8).gap(8).items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_click(action).child(box(state, color))
      .child(div().min_w(0).truncate().when(strong, (el) => el.font_medium()).child(label));
    const accounts = new Map();
    for (const c of cals) { if (!accounts.has(c.account)) accounts.set(c.account, []); accounts.get(c.account).push(c); }
    const rows = [line("cal-all", shown === cals.length ? "on" : shown ? "some" : "off", t.accent, "Select all",
      () => set(shown === cals.length ? cals.map((c) => c.id) : []), true)];
    for (const [account, list] of [...accounts].sort(([a], [b]) => a.localeCompare(b))) {
      rows.push(div().px(8).pt(8).pb(2).text_size(11).text_color(t.dim).truncate().child(account || "On this Mac"));
      for (const c of list) rows.push(line(`cal-c-${c.id}`, off.has(c.id) ? "off" : "on", c.color || t.accent, c.title, () => {
        const next = new Set(off);
        if (next.has(c.id)) next.delete(c.id); else next.add(c.id);
        set(next);
      }));
    }
    rows.push(div().id("cal-accounts").px(8).pt(8).pb(4).text_size(11).text_color(t.accent).cursor_pointer()
      .on_click(() => openUrl(ACCOUNTS)).child("Add an account in System Settings"));
    return v_flex().id("cal-choose").flex_none().max_h(300).overflow_y_scroll().p(6).border_b(1).border_color(t.border).text_size(12.5).children(rows);
  }

  // ---- One meeting ----

  detailView(dayLabel, now, t) {
    const det = this.detail, full = det.data?.event, e = full ?? det.summary;
    const color = full?.color || colorOf(this.data)(e, "") || colorOf(this.extra?.data)(e, t.accent);
    const ended = now >= e.end, on = !e.canceled && !e.allDay && e.start <= now && !ended;
    const status = e.canceled ? "Canceled" : e.allDay ? null : ended ? "Ended" : on ? `Now, ${span(e.end - now)} left` : e.start - now < 86_400_000 ? `Starts in ${span(e.start - now)}` : null;
    const place = e.location && !/^https?:\/\//i.test(e.location) && !/^microsoft teams meeting$/i.test(e.location) ? e.location : null;
    const line = (glyph, content) => h_flex().items_start().gap(10).child(svg(icon(glyph)).size(15).mt(1).flex_none().text_color(t.dim)).child(content);
    const heading = (text, extra) => h_flex().gap(8).items_center().text_size(11.5)
      .child(div().font_semibold().text_color(t.muted).child(text)).when(Boolean(extra), (el) => el.child(div().text_color(t.dim).child(extra)));
    const link = (id, text, action) => div().id(id).text_size(12).text_color(t.accent).cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(action).child(text);

    const sections = [];
    sections.push(h_flex().items_start().gap(10)
      .child(div().w(4).h(22).mt(1).flex_none().rounded(2).bg(color))
      .child(div().flex_1().min_w(0).text_size(16).font_semibold().when(Boolean(e.canceled), (el) => el.line_through().text_color(t.muted)).child(e.title)));

    sections.push(v_flex().gap(8).text_size(12.5)
      .child(line("clock", v_flex().gap(2)
        .child(div().child(full?.dateLabel ?? dayLabel))
        .child(h_flex().gap(8).items_center()
          .child(div().text_color(t.muted).child(e.allDay ? "All day" : `${e.startLabel} – ${e.endLabel} (${span(e.end - e.start)})`))
          .when(Boolean(status), (el) => el.child(div().text_size(11.5).text_color(e.canceled ? t.ansi1 : on ? t.accent : t.dim).child(status))))))
      .when(Boolean(full?.repeats), (el) => el.child(line("repeat", div().text_color(t.muted).child(full.repeats))))
      .when(Boolean(place), (el) => el.child(line("map-pin", div().child(place))))
      .when(Boolean(full?.calendarTitle), (el) => el.child(line("calendar", h_flex().min_w(0).gap(6).items_center()
        .child(div().size(8).flex_none().rounded(4).bg(color))
        .child(div().min_w(0).truncate().text_color(t.muted).child([full.calendarTitle, full.account].filter(Boolean).join(" · ")))))));

    if (e.link && !e.canceled) {
      const copied = this.copied === e.link;
      sections.push(v_flex().gap(6)
        .child(h_flex().gap(8).items_center()
          .child(this.joinButton("cal-detail-join", e, true, t, `Join ${service(e.link)}`))
          .child(h_flex().id("cal-copy").h(26).px(9).gap(5).flex_none().items_center().rounded(6).border_1().border_color(t.border).text_size(12)
            .text_color(copied ? t.foreground : t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => {
              copy(e.link); this.copied = e.link;
              cx.timer.after(1500, (cx) => { this.copied = null; cx.notify(); });
              cx.notify();
            })
            .child(svg(icon(copied ? "check" : "copy")).size(13)).child(copied ? "Copied" : "Copy link")))
        .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(e.link.replace(/^https?:\/\//, ""))));
    }

    if (det.loading) sections.push(div().text_size(12).text_color(t.dim).child("Loading details…"));
    else if (det.error) sections.push(div().text_size(12).text_color(t.ansi1).child(det.error === "helper" ? "The calendar helper isn't built." : `Couldn't read the details: ${det.error}`));
    else if (det.data?.found === false) sections.push(div().text_size(12).text_color(t.dim).child("This meeting is no longer in your calendar."));

    const guests = full?.attendees ?? [];
    const organizer = full?.organizer;
    if (guests.length || organizer) {
      const count = (s) => guests.filter((a) => a.status === s).length;
      const summary = [[count("accepted"), "yes"], [count("tentative"), "maybe"], [count("declined"), "no"], [count("pending"), "awaiting"]]
        .filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(" · ");
      const sorted = [...guests].sort((a, b) => (Boolean(b.organizer) - Boolean(a.organizer)) || (GUEST_ORDER[a.status] - GUEST_ORDER[b.status]) || guestName(a).localeCompare(guestName(b)));
      const listed = this.guestsOpen ? sorted : sorted.slice(0, GUESTS_SHORT);
      const mark = (s) => s === "accepted" ? svg(icon("check")).size(13).text_color(t.ansi2)
        : s === "declined" ? svg(icon("x")).size(13).text_color(t.ansi1)
        : div().text_size(12).font_semibold().text_color(s === "tentative" ? t.ansi3 : t.dim).child(s === "tentative" ? "?" : "•");
      const row = (key, name, status, tags) => h_flex().id(key).min_h(24).gap(8).items_center()
        .child(div().w(14).flex_none().flex().justify_center().child(mark(status)))
        .child(div().min_w(0).truncate().child(name))
        .when(Boolean(tags), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(tags)));
      const tagsOf = (a) => [a.me && "you", a.organizer && "organizer", a.role === "optional" && "optional", a.kind === "room" && "room"].filter(Boolean).join(", ");
      const orgListed = guests.some((a) => a.organizer);
      sections.push(line("users", v_flex().flex_1().min_w(0).gap(2).text_size(12.5)
        .child(heading(guests.length ? `${guests.length} ${guests.length === 1 ? "guest" : "guests"}` : "Organizer", summary))
        .when(Boolean(organizer) && !orgListed, (el) => el.child(row("cal-org", guestName(organizer), "accepted", organizer.me ? "you, organizer" : "organizer")))
        .children(listed.map((a, i) => row(`cal-guest-${i}`, guestName(a), a.status, tagsOf(a))))
        .when(sorted.length > GUESTS_SHORT, (el) => el.child(link("cal-guests-more", this.guestsOpen ? "Show fewer" : `Show all ${sorted.length}`,
          (_e, cx) => { this.guestsOpen = !this.guestsOpen; cx.notify(); })))));
    }

    const me = guests.find((a) => a.me);
    if (me && !me.organizer && ANSWER[me.status]) sections.push(div().text_size(12).text_color(t.muted).child(`Your answer: ${ANSWER[me.status]}`));

    if (full?.notes) {
      const long = full.notes.length > NOTES_SHORT;
      let text = full.notes;
      if (long && !this.notesOpen) { const cut = text.lastIndexOf("\n", NOTES_SHORT); text = `${text.slice(0, cut > NOTES_SHORT / 2 ? cut : NOTES_SHORT).trimEnd()}…`; }
      sections.push(line("notes", v_flex().flex_1().min_w(0).gap(6)
        .child(div().w_full().text_size(12.5).text_color(t.foreground)
          .child(TextView.markdown(`cal-notes-${det.key}-${this.notesOpen}`, notesMarkdown(text)).raw_html(false).selectable(true).on_link_click((url) => openUrl(url))))
        .when(long, (el) => el.child(link("cal-notes-more", this.notesOpen ? "Show less" : "Show all",
          (_e, cx) => { this.notesOpen = !this.notesOpen; cx.notify(); })))));
    }

    if (e.eventId) sections.push(link("cal-open", "Open in Calendar",
      () => openUrl(`ical://ekevent/${encodeURIComponent(e.eventId)}?method=show&options=more`)));

    const back = h_flex().h(40).flex_none().px(8).items_center().border_b(1).border_color(t.border)
      .child(h_flex().id("cal-back").h(26).pl(2).pr(10).gap(2).items_center().rounded(6).cursor_pointer().text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => { this.detail = null; cx.notify(); })
        .child(svg(icon("chevron-left")).size(15)).child(dayLabel));
    return [back, div().flex_1().min_h(0).relative()
      .child(v_flex().id("cal-detail").absolute().inset_0().overflow_y_scroll().px(16).py(14).gap(16).children(sections))
      .child(Scrollbar.vertical("cal-detail").absolute().inset_0())];
  }

  panel(t) {
    const d = this.data, f = feed(), now = Date.now(), busy = reading();
    const authorized = d?.status === "authorized" && (d.calendars ?? []).length > 0;
    const day = authorized ? today(d, now) : null;
    const left = day ? visible(d).filter((e) => !e.allDay && e.start < day.end && e.end > now).length : 0;
    const header = h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().font_semibold().child("Calendar"))
      .when(Boolean(day), (el) => el.child(div().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted)
        .child(left ? `${left} more today` : "Done for today")))
      .child(div().flex_1())
      .when(authorized, (el) => el
        .child(this.iconButton("cal-choose-btn", "filter", "Choose calendars", () => { this.choosing = !this.choosing; }, t, this.choosing))
        .child(this.iconButton("cal-refresh", "refresh", "Sync now", (cx) => {
          this.read(cx, "events", { refresh: true });
          if (this.extra) this.extra.at = 0;
        }, t, false, Boolean(busy))));
    // A popup is as tall as its content, which would leave the list (which fills what is left)
    // no room at all: it is given the height the popup was opened with.
    const root = v_flex().id("calendar").w_full().h(props()?.height ?? LIST_HEIGHT).min_h(0).overflow_hidden().bg(t.background)
      .text_color(t.foreground).text_size(13).child(header);

    if (busy?.mode === "authorize") return root.child(this.empty(t, "Waiting for your answer", "macOS is asking whether Herdr Calendar may read your calendars."));
    if (f.error === "helper") return root.child(this.empty(t, "The calendar helper isn't built", "Run mods/calendar/helper/build.sh in a terminal, then your meetings show here."));
    if (!d) return root.child(f.error ? this.empty(t, "Can't read your calendars", f.error) : this.empty(t, "Reading your calendars…"));
    if (d.status === "notDetermined") return root.child(this.empty(t, "See your meetings here",
      "Herdr Calendar reads the calendars on this Mac, so Google and Outlook show here once their accounts are in System Settings > Internet Accounts. macOS asks you once to allow it.",
      ["Allow calendar access", (_e, cx) => this.read(cx, "authorize")]));
    if (d.status !== "authorized") return root.child(this.empty(t, "Calendar access is off",
      "Turn on Herdr Calendar in System Settings > Privacy & Security > Calendars.", ["Open Privacy settings", () => openUrl(PRIVACY)]));
    if (!authorized) return root.child(this.empty(t, "No calendars on this Mac yet",
      "Add your Google and Outlook accounts in System Settings > Internet Accounts, with Calendars turned on.", ["Open Internet Accounts", () => openUrl(ACCOUNTS)]));

    const shown = this.shownDay(now);
    if (this.detail) return root.children(this.detailView(shown?.day?.label ?? "Back", now, t));
    const extraError = this.extra?.offset === this.offset ? this.extra.error : null;
    const body = shown ? this.dayList(shown.day, shown.data, now, t)
      : [div().px(8).py(12).text_size(12).text_color(extraError ? t.ansi1 : t.dim).child(extraError ? `Couldn't read this day: ${extraError}` : "Loading…")];
    return root
      .when(this.choosing, (el) => el.child(this.chooser(d, t)))
      .child(this.dayBar(shown?.day, t))
      .child(div().flex_1().min_h(0).relative()
        .child(v_flex().id("cal-list").absolute().inset_0().overflow_y_scroll().p(6).children(body))
        .child(Scrollbar.vertical("cal-list").absolute().inset_0()))
      .when(Boolean(f.error), (el) => el.child(div().flex_none().px(12).py(8).border_t(1).border_color(t.border).text_size(11.5).text_color(t.ansi1)
        .child(`Last sync failed: ${f.error}`)));
  }
}
