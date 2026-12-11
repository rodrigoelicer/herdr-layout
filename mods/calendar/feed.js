// The calendars on this Mac, read by the Herdr Calendar helper app (helper/, built by
// helper/build.sh). The week ahead is shared by every copy of this mod: whichever copy
// finds the last read stale runs the helper, and the others reload its file when
// "calendar.feed" changes. The events stay in files; shared values carry only when
// they were read. A day outside that week and one event's details are read on demand.
import { exec, readTextFile, home, appHome, shared, setShared, window } from "herdr";

export const DAYS = 7;
// How long a read may take before it is taken to have died (Herdr quit mid-read leaves its
// marker in shared state, which is kept on disk); authorize waits on a person.
const FRESH = 120_000, BACKGROUND = 300_000, HIDDEN = 600_000, READING = 30_000, AUTHORIZING = 150_000;
const app = () => `${appHome()}/mods/calendar/helper/build/HerdrCalendar.app`;
const file = (name) => `${home()}/Library/Caches/herdr-calendar/${name}.json`;

export const feed = () => shared("calendar.feed") ?? { at: 0, error: null };
// The read in progress, or null; one older than its limit counts as none.
export function reading() {
  const r = shared("calendar.reading");
  return r && Date.now() - r.at < (r.mode === "authorize" ? AUTHORIZING : READING) ? r : null;
}

// A read is redone after two minutes while Herdr is in front, five while another app is, and ten
// while the window can't be seen (minimized, covered, on another Space, the display asleep). Each
// read starts the helper app; reminders fire from the last read, and Sync now reads at once.
export function stale(at = feed().at) {
  const w = window();
  return Date.now() - at >= (w?.visible === false ? HIDDEN : w?.active === false ? BACKGROUND : FRESH);
}

// Outlook renames a meeting its organizer canceled to "Canceled: …"; that prefix counts as
// canceled too, and leaves the title, since the panel says so on its own.
const CANCELED = /^(?:canceled|cancelled|cancelado|cancelada)\s*:\s*/i;
function tidy(data) {
  for (const e of [...(data?.events ?? []), data?.event]) {
    if (!e?.title || !CANCELED.test(e.title)) continue;
    e.title = e.title.replace(CANCELED, "") || e.title;
    e.canceled = true;
  }
  return data;
}

async function load(name) {
  try {
    const text = await readTextFile(file(name));
    return text ? tidy(JSON.parse(text)) : null;
  } catch { return null; }
}
export const loadFeed = () => load("events");

export class HelperMissing extends Error {}

// Runs the helper once and returns what it wrote. `open -W` can miss a helper that
// exits before it looks, so the file's own timestamp, not the exit code, says whether
// this run happened. `matches` rejects a file a later run of the same kind overwrote.
async function helper(mode, args, name, { visible = false, timeout = 20_000, matches = () => true } = {}) {
  const started = Date.now();
  const flags = visible ? ["-W", "-n"] : ["-W", "-g", "-j", "-n"];
  let r;
  try { r = await exec("open", [...flags, app(), "--args", mode, "--out", file(name), ...args], { timeout }); }
  finally {
    // Out of time, `open -W` stops waiting but the helper (stuck in EventKit after a wake, say)
    // would stay, and each later read starts another (-n): it is ended here.
    if (Date.now() - started >= timeout - 1000) await exec("pkill", ["-f", `${app()}/Contents/MacOS/`]).catch(() => {});
  }
  if (/does not exist|unable to find application/i.test(r.stderr)) throw new HelperMissing();
  const data = await load(name);
  if (!data || data.generated < started - 2000) throw new Error(r.stderr.trim() || "The calendar helper did not answer.");
  if (!matches(data)) return null;
  return data;
}

// The shared week. mode "authorize" brings up macOS's calendar access prompt and waits
// for the answer; `refresh` asks the accounts to sync first.
export async function read(mode = "events", { refresh = false } = {}) {
  if (reading()) return;
  setShared("calendar.reading", { at: Date.now(), mode });
  let error = null;
  try {
    await helper(mode, ["--days", String(DAYS), ...(refresh ? ["--refresh"] : [])], "events",
      mode === "authorize" ? { visible: true, timeout: AUTHORIZING } : {});
  } catch (e) { error = e instanceof HelperMissing ? "helper" : String(e?.message ?? e); }
  setShared("calendar.feed", { at: Date.now(), error });
  setShared("calendar.reading", null);
}

// One day, `offset` days from today; null when a newer request took the file.
export const readDay = (offset) => helper("events", ["--from", String(offset), "--days", "1"], "day", { matches: (d) => d.from === offset });

// One occurrence in full: notes, organizer, guests.
export const readEvent = (e) => helper("event", ["--id", e.itemId, "--start", String(e.start)], "event", { matches: (d) => d.request === `${e.itemId}@${e.start}` });

export function openUrl(url) { exec("open", [url]).catch(() => {}); }
export function copy(text) { return exec("sh", ["-c", 'printf %s "$1" | pbcopy', "copy", text]).catch(() => {}); }

export const PRIVACY = "x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars";
export const ACCOUNTS = "x-apple.systempreferences:com.apple.Internet-Accounts-Settings.extension";

export const hidden = () => new Set(shared("calendar.hidden") ?? []);

// The chosen calendars' meetings, without declined ones. Canceled ones only with
// `canceled`: the day list shows them struck through, while the reminders and
// the rail's alert never count them.
export function visible(data, { canceled = false } = {}) {
  const off = hidden();
  return (data?.events ?? []).filter((e) => !off.has(e.calendar) && (canceled || !e.canceled) && e.response !== "declined");
}

export function today(data, now) {
  return (data?.days ?? []).find((d) => d.start <= now && now < d.end) ?? null;
}

// The events on one day, all-day ones first.
export function onDay(events, day) {
  return events.filter((e) => e.start < day.end && (e.end > day.start || e.start >= day.start))
    .sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start) || (a.end - b.end));
}

// The meetings on now and the next one today. All-day events are not meetings.
export function nowAndNext(data, events, now) {
  const day = today(data, now);
  const timed = events.filter((e) => !e.allDay);
  return {
    current: timed.filter((e) => e.start <= now && now < e.end),
    next: timed.find((e) => e.start > now && (!day || e.start < day.end)) ?? null,
  };
}

export const ALERT = 30 * 60_000;

// What the rail's Calendar button warns about ("calendar.alert"): the meetings on now
// and the next one starting within ALERT. Only fields that don't change by the minute, so
// the shared value changes when the meetings do, not on every tick; the button counts down.
export function alertOf(data, now) {
  if (data?.status !== "authorized") return null;
  const color = colorOf(data);
  const pick = (e) => ({ id: e.id, title: e.title, start: e.start, end: e.end, color: color(e, "") });
  const { current, next } = nowAndNext(data, visible(data), now);
  const soon = next && next.start - now <= ALERT ? next : null;
  return current.length || soon ? { current: current.map(pick), next: soon && pick(soon) } : null;
}

export function span(ms) {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

export const colorOf = (data) => {
  const map = new Map((data?.calendars ?? []).map((c) => [c.id, c]));
  return (e, fallback) => map.get(e.calendar)?.color || fallback;
};

const SERVICES = [[/meet\.google\.com/i, "Google Meet"], [/teams\.(microsoft|live)\.com/i, "Microsoft Teams"], [/zoom\.us/i, "Zoom"], [/webex\.com/i, "Webex"]];
export function service(url) {
  const hit = SERVICES.find(([re]) => re.test(url));
  if (hit) return hit[1];
  return /^https?:\/\/([^/]+)/i.exec(url)?.[1] ?? "Meeting link";
}
