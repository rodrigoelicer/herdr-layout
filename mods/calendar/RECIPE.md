# Calendar

Your meetings from macOS Calendar, in a drawer on the right of the window: one day at a time,
each meeting with its time, its calendar's colour, your answer and a Join button, and a click on
one shows it in full (guests, notes, the call link). Google and Outlook meetings show once their
accounts are in System Settings > Internet Accounts. Ten minutes before a meeting and as it
starts, a toast comes with a sound, and a click on it joins the call. The drawer is opened by the
`rail` mod's Calendar button, which also shows a green dot while a meeting is on and the minutes
to the next one.

![Calendar](preview.png)

## What you see

The panel fills its drawer block (368 px wide the first time the rail opens it). Background is
the theme's `chrome`, text 13 px in `foreground`. Top to bottom:

- **Header**, 42 px, 14 px side padding, a `border` line under it. "Calendar" in semibold, then
  a small chip (10 px text, 1 px `border`, radius 4, `muted`): "3 more today" (timed meetings
  today not yet ended) or "Done for today". At the right, two 26 px icon buttons (radius 6,
  14 px icon, `muted`, `hover` background on hover): a filter ("Choose calendars", stays
  `selected` while the chooser is open) and a refresh ("Sync now", spins while a read runs).
- **Calendar chooser**, only while the filter is on: up to 300 px tall, scrolls, `border` line
  under it, 12.5 px text. "Select all" first (its 14 px box in `accent`: a check when all show,
  a minus when some do, empty when none), then each account's name (11 px `dim`, "On this Mac"
  for local ones, accounts sorted by name) and its calendars, 28 px rows, each with a 14 px box
  in the calendar's own colour and a white check. Last, "Add an account in System Settings" in
  `accent`.
- **Day bar**, 40 px, `border` line under it: back and forward chevrons (26 px), the day's name
  in semibold ("Today", "Tomorrow", "Yesterday", else the weekday and date as macOS writes them)
  and, when the name isn't the date, the date in 12 px `dim`. Away from today, a bordered "Today"
  button (24 px tall) at the right.
- **The day's meetings**, a scrolling list with 6 px padding and a scrollbar. All-day events
  first, then by start. Each row is at least 44 px, radius 7:
  - a 3 × 30 px bar in the calendar's colour (`accent` if it has none);
  - a 60 px time column, 11.5 px, start in `foreground` over end in `dim` ("All day"; "until"
    and the end for one that began the day before). Labels come from macOS, so they follow the
    Mac's 12- or 24-hour clock;
  - the title, one line, truncated. Beside it a 12 px clock icon, `ansi2` (green) while it's on
    with "Now, 20 min left" as its tooltip, `ansi3` (amber) when it starts within 30 minutes
    ("Starts in 12 min"). Then your answer: a 12 px check in `ansi2` when accepted, a chip
    "Not answered" (`muted`), "Maybe" (`ansi3`) or "Canceled" (`ansi1`). Nothing on events
    you aren't a guest of;
  - under the title, 11 px `dim`: the place and the calendar's name ("Room 2 · Work"). A place
    that is only a URL or "Microsoft Teams Meeting" is left out;
  - at the right, when it has a call link and hasn't ended: a solid "Join" button (26 px,
    `solid` / `solid_foreground`, video icon) while it's on or starts within 10 minutes, else a
    26 px video icon alone.
  The meeting on now has a `selected` background; past and canceled ones are at 50% opacity;
  canceled titles are struck through in `muted`. Declined meetings never show. An empty day
  reads "No meetings today" (or "No meetings" on other days).
- **Footer**, only after a failed read: "Last sync failed: …" in 11.5 px `ansi1` over a
  `border` line.

**A meeting in full** replaces the bar and list. A 40 px bar with a chevron and the day's name
goes back. Below, scrolling, 16 px side padding, 16 px between sections:

- a 4 × 22 px colour bar and the title in 16 px semibold;
- a clock line: the full date ("Monday 7 December", the year only when it isn't this one; a
  range for several days), then "10:00 – 10:30 (30 min)" in `muted` and a status: "Now, 20 min
  left" in `accent`, "Starts in 2 h" (within a day) or "Ended" in `dim`, "Canceled" in `ansi1`;
- "Repeats: weekly" or "Repeats every 2 weeks"; the place; the calendar with an 8 px colour
  dot and its account ("Work · Google");
- with a call link: a solid "Join Google Meet" (or Microsoft Teams, Zoom, Webex, else the link's
  host) and a bordered "Copy link" that reads "Copied" with a check for 1.5 s, then the link
  without `https://` in 11 px `dim`;
- guests: "8 guests" and "5 yes · 1 maybe · 1 no · 1 awaiting". Organizer first, then
  accepted, maybe, not answered, delegated, declined, then by name. Each 24 px row has a mark
  (check `ansi2`, x `ansi1`, "?" `ansi3`, "•" `dim`) and tags in `dim` ("you", "organizer",
  "optional", "room"). The first 12 show, then "Show all 30" / "Show fewer";
- "Your answer: Accepted" (or Maybe, Not answered, Declined) when you're a guest and not the
  organizer;
- the notes as selectable text, every line kept, links clickable and shortened to 48
  characters. The first 1,500 characters show, then "Show all" / "Show less";
- "Open in Calendar" in `accent`.

While the details load, "Loading details…"; a meeting gone since reads "This meeting is no
longer in your calendar."

**Before the panel can read**, one centred message takes the body (a 26 px calendar icon in
`muted`, a 14 px semibold title, 12 px `muted` text up to 290 px wide, and a 28 px solid button):

| State | Title | Button |
| --- | --- | --- |
| helper not built | "The calendar helper isn't built" ("Run mods/calendar/helper/build.sh in a terminal, then your meetings show here.") | none |
| first read | "Reading your calendars…" (or "Can't read your calendars" and the error) | none |
| access never asked | "See your meetings here" | "Allow calendar access" |
| waiting on the prompt | "Waiting for your answer" | none |
| access refused | "Calendar access is off" | "Open Privacy settings" |
| no calendars | "No calendars on this Mac yet" | "Open Internet Accounts" |

A second copy of the mod sits in the status bar at 0 px and draws nothing.

## How it behaves

- **Opening:** each time the drawer shows the calendar it is back on today's list, details
  closed. Out of sight it draws nothing.
- **Days:** the chevrons move a day; "Today" comes back. The week ahead (today and six more
  days) is read for every copy at once; a day outside it is read on its own when shown.
- **Rows:** a click on a meeting opens it in full; Join opens the call link in the browser and
  doesn't open the meeting.
- **Choosing calendars:** a click on a calendar hides or shows it, "Select all" shows all (or
  hides all when all show). The choice applies everywhere: the list, the reminders, the rail's
  dot and countdown.
- **Sync now** asks the accounts to sync, then reads again. Otherwise the week is read every
  2 minutes while Herdr is the front app, every 5 while another app is, and every 10 while the
  window can't be seen (`window().visible` false: minimized, covered, another Space, the display
  asleep), checked every 15 s. Each read starts the helper app; reminders fire from the last read.
- **Allow calendar access** brings up macOS's own prompt for "Herdr Calendar"; the panel waits
  up to 150 s for the answer. "Open Privacy settings" opens Privacy & Security > Calendars;
  "Open Internet Accounts" opens Internet Accounts.
- **Reminders** (from the status-bar copy only): a toast 10 minutes before each timed meeting
  ("Starts in 10 min (10:00 to 10:30). Click to join.") with macOS's Glass sound, and one as it
  starts ("Starting now (…)") with Hero, still sent up to 2 minutes late (a Mac waking up),
  never later. Toasts stay 2 minutes. A click joins that toast's meeting when it has a link (with
  two meetings minutes apart, each toast its own), else opens the drawer on the calendar. The
  action is `calendar.join-<token>`, mod commands taking no arguments: the status copy keeps each
  token's meeting id and link (localStorage `joins`, 6 hours), and an unknown token joins as the
  palette does. Several at once make one sound (Hero wins). No sound when Herdr's
  Settings > Play sounds is off. All-day, declined, canceled and hidden-calendar events get none,
  and none repeats after a reload or restart.
- **Join from the palette:** "Join the current or next meeting" opens, in this order, the call
  of a meeting that started under 2 minutes ago, the next one starting within 10 minutes, one on
  now, then the next one today. With none: a 5 s toast "No meeting to join".
- **Canceled meetings:** a title Outlook prefixed with "Canceled:", "Cancelled:", "Cancelado:"
  or "Cancelada:" loses the prefix and counts as canceled. Canceled meetings show struck through
  in the list and never get a reminder or reach the rail.
- **The rail** (and `tabs-graph`'s tab-bar alert) read `calendar.alert`: the meetings on now and
  the next one starting within 30 minutes.

## Built from

**Layout blocks** (`layouts/main-graph.json`):

- `drawer-calendar`, a block in the `drawer` column, `{ "mod": "calendar" }` with no props,
  `size: { px: 0 }` until the rail picks it. Its id and the `drawer` column's id are fixed: the
  panel reads both sizes from `layout()` to know whether it shows.
- `status-calendar`, a block in the `status` row, `{ "mod": "calendar", "props": { "view":
  "status" } }`, `size: { px: 0 }`. This copy alone posts the reminders, publishes
  `calendar.alert` and listens for `calendar.join` (`nextCommand()`). Without it none of those
  happen.

**Files:**

- `mod.json`: `{"place": "none"}` and one palette entry, "Join the current or next meeting" →
  `calendar.join` (words: calendar meeting meet teams zoom).
- `feed.js`: runs the helper and reads its files; the shared week and who reads it; staleness;
  hidden calendars; the canceled prefix; `alertOf` (what the rail gets), `nowAndNext`, `span`
  ("12 min", "1 h 5 min"), call-service names; `openUrl` (`open <url>`) and `copy`
  (`printf %s | pbcopy`).
- `main.js`: the `View`. Both copies tick every 15 s; the status copy also reminds and publishes.
  Only the panel redraws on that tick, and only while shown with the window visible: every
  redraw redraws the whole window.
- `helper/main.swift`, `helper/Info.plist`, `helper/build.sh`: the Herdr Calendar app (below).
- Art: Lucide icons (ISC; `LICENSES/Lucide-ISC.txt`), 24 × 24, stroked in `currentColor`, used
  with `svg()`: `calendar`, `check`, `chevron-left`, `chevron-right`, `clock`, `copy`, `filter`,
  `map-pin`, `minus`, `notes`, `refresh`, `repeat`, `users`, `video`, `x`. The rail and
  `tabs-graph` borrow `mods/calendar/calendar.svg`.

**The helper app.** Herdr carries no calendar entitlement, so EventKit refuses a program Herdr
runs, without even asking. The helper is therefore its own app, `HerdrCalendar.app`, launched
with `open`: macOS then asks in its name and lists it under Privacy & Security > Calendars.

- `Info.plist`: bundle id `local.herdr-calendar`, name "Herdr Calendar", executable
  `herdr-calendar`, `LSUIElement` true (no Dock icon), `LSMinimumSystemVersion` 14.0, and
  `NSCalendarsFullAccessUsageDescription` / `NSCalendarsUsageDescription` ("Herdr's calendar
  panel shows your meetings from the calendars on this Mac.").
- `build.sh` (run once by the person, needs Xcode's command line tools for `swiftc`): makes
  `helper/build/HerdrCalendar.app`, compiles `main.swift` with `swiftc -O -target
  <arch>-apple-macos14.0` (Info.plist's minimum: swiftc's default target can name a macOS newer
  than the one running, which then refuses to open the app, error -10825), and signs it ad hoc
  with `codesign --force --sign - --requirements '=designated => identifier
  "local.herdr-calendar"'`, so macOS keeps the access it granted across rebuilds.
- `main.swift` (AppKit + EventKit, accessory activation policy) takes a mode and `--out FILE`
  and writes JSON there (sorted keys, atomic):
  - `events [--from N] [--days N] [--refresh]`: `status`, `generated` (ms), `from`, `days`
    (`start`, `end`, `label`, `date`, `offset`), `calendars` (`id`, `title`, `account`,
    `color` as `#RRGGBB`; birthday calendars left out) and `events` (`id` =
    `<itemId>@<start ms>`, `itemId`, `eventId`, `title` or "(No title)", `start`, `end`,
    `allDay`, `startLabel`, `endLabel`, `calendar`, `canceled`, and when present `response`,
    `link`, `location` up to 200 characters). `--days` is 1–31, `--from` ±3650. `--refresh`
    calls `refreshSourcesIfNecessary()`. Without full access it writes `status` alone and
    never prompts.
  - `authorize`: brings the app forward, calls `requestFullAccessToEvents`, then writes an
    `events` snapshot; it gives up after 120 s.
  - `event --id ITEM --start MS`: one occurrence in full, searched a day either side: adds
    `dateLabel`, `calendarTitle`, `account`, `color`, `notes` (HTML and Outlook's angle-bracket
    links turned into plain text, at most 20,000 characters), `repeats`, `organizer` and
    `attendees` (`status`, `role`, `kind`, `me`, `name`, `email`, `organizer`); `request` is
    `<id>@<start>`, `found` false when it's gone.
  - The call link is the first match, across the event's URL, location and notes, of Google
    Meet, Teams (`teams.microsoft.com/l/meetup-join/…` first, then the short
    `teams.microsoft.com/meet/<id>?p=…` newer invites carry, alone in some; also on
    `teams.cloud.microsoft` and `teams.live.com`), Zoom
    (`/j/`, `/my/`, `/w/`, `/s/`) or Webex, else the event's own http(s) URL. In `events` mode
    only that link leaves the helper, never the notes.
  - Day and time labels use the Mac's region settings; the mod never formats a date itself.

**How the mod runs it:** `exec("open", ["-W", "-g", "-j", "-n", app, "--args", mode, "--out",
file, …])` with a 20 s timeout (`authorize`: `["-W", "-n"]` and 150 s), where `app` is
`${appHome()}/mods/calendar/helper/build/HerdrCalendar.app` and the files are
`~/Library/Caches/herdr-calendar/{events,day,event}.json`. Stderr saying the app doesn't exist
means "helper not built".

**Shared values:** `calendar.feed` (`{at, error}`, when the week was last read), `calendar.reading`
(`{at, mode}` while a read runs), `calendar.hidden` (ids of hidden calendars),
`calendar.alert` (`{current: [{id, title, start, end, color}], next}` or null).

**`herdr` calls:** `exec`, `readTextFile`, `home`, `appHome`, `shared`, `setShared`,
`window()?.active`, `theme`, `notify` (with `action` `calendar.join-<token>` or `rail.calendar`),
`nextCommand`, `checking`, `props`, `settings()?.sounds?.enabled`, `layout`, and
`/usr/bin/afplay /System/Library/Sounds/{Glass,Hero}.aiff` for the sounds. From `gpui-base`:
`v_flex`, `h_flex`, `Scrollbar`, `TextView.markdown(…).raw_html(false).selectable(true)`.

**Works with:** `rail` (opens the drawer on it, `rail.calendar`; shows `calendar.alert`) and
`tabs-graph` (the tab-bar meeting alert). No keys in `keys.json`.

## Watch out

- macOS 14 or later only, and the person builds the helper once:
  `mods/calendar/helper/build.sh`. Keep `helper/build/` out of git. The first panel shows
  "Allow calendar access"; macOS asks once, for "Herdr Calendar", not for Herdr.
- Never run the helper binary directly with `exec`: it would read as Herdr and be refused
  without a prompt. It must go through `open`.
- A helper still running when `open -W` runs out of time (20 s; 150 s for access) is ended
  with `pkill -f <app>/Contents/MacOS/`: `-n` starts a new one each read, so a stuck one (EventKit
  after a wake) would pile up.
- `open -W` can return before a fast helper is seen, so its exit code proves nothing. A run
  counts only if the file's `generated` is no older than 2 s before the launch. Requests of one
  kind share one file, so a reply is kept only if it matches (`from` for a day, `request` for a
  meeting); otherwise a later request took it.
- Two copies run, and only the one with `props.view === "status"` may remind, publish or listen
  for `calendar.join`: otherwise every toast comes twice. The reminders it already sent are in
  that copy's `localStorage` (`reminded`, keyed `<stage>:<event id>`, dropped an hour after the
  start); changing its props resets that.
- Write a shared value only when it changes: every `setShared` redraws every mod. `calendar.alert`
  carries no countdown for that reason; readers count down themselves (15 s timers).
- Both copies may find the week stale. `calendar.reading` is the lock: a read older than 30 s
  (150 s while authorizing) counts as dead, since a quit mid-read leaves it in shared state.
- The panel finds whether it shows by reading `drawer-calendar` and `drawer` sizes: either at
  0 px means out of sight. Renaming those blocks breaks it and the rail.
- Limits: a week of 7 days shared; 12 guests and 1,500 characters of notes before "Show all";
  locations 200 characters; notes 20,000 characters from the helper.
- Meeting titles and notes end up in `~/Library/Caches/herdr-calendar/` and titles in Herdr's
  `shared.json` (`calendar.alert`). Neither belongs in a shared repository.
- The time column is 60 px, wide enough for "10:30 AM" on one line; labels never wrap.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/calendar` passes.
- Before `build.sh`, the drawer's Calendar shows "The calendar helper isn't built".
- After `build.sh`, "Allow calendar access" brings up macOS's prompt for "Herdr Calendar", and
  once allowed the list shows today's meetings, all-day ones first, with their calendar colours.
- The chevrons move by day (also past the seventh day) and "Today" comes back; closing and
  reopening the drawer lands on today.
- The filter hides a calendar's meetings from the list and from the rail's countdown.
- A click on a meeting shows its date, time, guests and notes; Copy link reads "Copied"; Join
  opens the call in the browser.
- A meeting 10 minutes away brings a toast with the Glass sound, once, and the rail's Calendar
  button counts down in amber; while it's on, the button has a green dot.
- "Join the current or next meeting" in the palette opens the call, or shows "No meeting to
  join".
