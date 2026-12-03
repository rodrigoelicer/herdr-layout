// The reminders file, shared with Claude Code's reminders mod (claude-mods/reminders), which
// adds to it. It lives outside Herdr's folder, so what the reminders say never reaches this
// repository. Its shape:
//
//   { "version": 1, "reminders": [{
//       "id": "r-20261207-0900-1234", "title": "Check last week's cloud bill",
//       "due": "2026-12-07T09:00:00-03:00",       ISO time with its offset
//       "folder": "/Users/me/code/app",            where Open starts Claude (optional)
//       "prompt": "Compare the bill with…",        Claude's first message there (optional)
//       "notes": "…", "links": [{ "label": "…", "url": "https://…" }],   (optional)
//       "status": "pending" | "done", "done_at": "…", "created": "…" }] }
import { home, readTextFile, writeTextFile } from "herdr";

export const DIR = `${home()}/.local/share/herdr-reminders`, FILE = `${DIR}/reminders.json`;

const usable = (r) => r && typeof r === "object" && typeof r.id === "string" && typeof r.title === "string"
  && Number.isFinite(Date.parse(r.due));

// { reminders, skipped, error }: the ones it can show, how many it can't, and why the file
// can't be read at all (then reminders is null, so the last good reading stays).
export async function load() {
  let text;
  try { text = await readTextFile(FILE); } catch (e) { return { reminders: null, skipped: 0, error: String(e?.message ?? e) }; }
  if (text == null || !text.trim()) return { reminders: [], skipped: 0, error: null };
  let raw;
  try { raw = JSON.parse(text); } catch (e) { return { reminders: null, skipped: 0, error: `${FILE} isn't valid JSON (${e?.message ?? e})` }; }
  const list = Array.isArray(raw?.reminders) ? raw.reminders : [];
  const reminders = list.filter(usable).map((r) => ({ ...r, at: Date.parse(r.due) }));
  return { reminders, skipped: list.length - reminders.length, error: null };
}

// Applies change(list) to the file as it is now and writes it only if nothing changed it in
// between (Claude may be adding one at that moment), trying again on a clash.
export async function update(change) {
  for (let attempt = 0; ; attempt++) {
    const text = await readTextFile(FILE);
    let raw = {};
    if (text != null && text.trim()) {
      try { raw = JSON.parse(text); } catch { throw new Error(`${FILE} isn't valid JSON`); }
    }
    const list = Array.isArray(raw.reminders) ? raw.reminders : [];
    const next = { ...raw, version: raw.version ?? 1, reminders: change(list) };
    try { await writeTextFile(FILE, `${JSON.stringify(next, null, 2)}\n`, text ?? null); return; }
    catch (e) { if (attempt >= 3) throw e; }
  }
}

// ---- Time ----

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n) => String(n).padStart(2, "0");
const clock = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const DAY = 86_400_000;

// Midnight `days` days after the day of `ms`, at `hour`, in this Mac's time.
export function dayAt(ms, days, hour = 0) {
  const d = new Date(ms);
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}
const dayDiff = (ms, now) => Math.round((dayAt(ms, 0) - dayAt(now, 0)) / DAY);

// As the file keeps times: 2026-12-07T09:00:00-03:00, with this Mac's offset.
export function iso(ms) {
  const d = new Date(ms), off = -d.getTimezoneOffset(), a = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${clock(d)}:${pad(d.getSeconds())}`
    + `${off >= 0 ? "+" : "-"}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

// "12 min", "3 h", "2 d".
export function span(ms) {
  const mins = Math.max(1, Math.round(ms / 60_000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours} h` : `${Math.round(hours / 24)} d`;
}

// "Today 15:00", "Tomorrow 09:00", "Mon 09:00" within the week, else "Mon 7 Dec 09:00".
export function dateLabel(ms, now) {
  const d = new Date(ms), diff = dayDiff(ms, now);
  if (diff === 0) return `Today ${clock(d)}`;
  if (diff === 1) return `Tomorrow ${clock(d)}`;
  if (diff === -1) return `Yesterday ${clock(d)}`;
  if (diff > 1 && diff < 7) return `${DAYS[d.getDay()]} ${clock(d)}`;
  const year = d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : "";
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${year} ${clock(d)}`;
}

// When a pending reminder is due, from now.
export function dueLabel(at, now) {
  if (at <= now) return now - at < 60_000 ? "Due now" : `${span(now - at)} overdue · ${dateLabel(at, now)}`;
  return dayDiff(at, now) === 0 ? `${dateLabel(at, now)} · in ${span(at - now)}` : dateLabel(at, now);
}

export const SNOOZES = [
  { id: "hour", label: "1 hour", at: (now) => now + 3_600_000 },
  { id: "tomorrow", label: "Tomorrow 10:00", at: (now) => dayAt(now, 1, 10) },
  // The coming Monday, a week ahead on a Monday.
  { id: "monday", label: "Monday 10:00", at: (now) => dayAt(now, (8 - new Date(now).getDay()) % 7 || 7, 10) },
];

// Pending ones by when they're due, split into due, later today and later; done ones last
// done first.
export function groups(list, now) {
  const pending = list.filter((r) => r.status !== "done").sort((a, b) => a.at - b.at);
  const tomorrow = dayAt(now, 1);
  const doneAt = (r) => Date.parse(r.done_at ?? "") || r.at;
  return {
    due: pending.filter((r) => r.at <= now),
    today: pending.filter((r) => r.at > now && r.at < tomorrow),
    later: pending.filter((r) => r.at >= tomorrow),
    done: list.filter((r) => r.status === "done").sort((a, b) => doneAt(b) - doneAt(a)),
  };
}
