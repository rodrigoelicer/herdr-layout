# Reminders

Things to do at a set time, in a drawer on the right of the window. You ask Claude Code for one
("remind me on Monday to check the bill") and it writes the reminder: a title, the time, the
folder to do it in and the first message for the Claude chat that will do it. The panel lists
what is due, later today and upcoming, with the done ones folded at the bottom. A click on one
shows it, with Open in Claude (a new tab running Claude with that message), Done, Change time and,
close to its time, Snooze. As one falls due a toast comes with a sound. The `rail` mod's bell
button opens the drawer and shows how many are due.

![Reminders](preview.png)

## What you see

The panel fills its drawer block (368 px wide the first time the rail opens it). Background
`chrome`, text 13 px in `foreground`. Top to bottom:

- **Header**, 42 px, 14 px side padding, a `border` line under it: "Reminders" in semibold and a
  chip (10 px text, 1 px `border`, radius 4): "2 due" in `ansi3` (amber), else "Nothing due" or
  "All done" in `muted`.
- **The list**, scrolling, 6 px padding, with a scrollbar. Sections, each under a heading (11 px
  semibold `muted`, 10 px above, 3 below): **Due**, **Later today**, **Upcoming**, oldest first.
  Each reminder is a row (8 px side and 7 px vertical padding, radius 7):
  - an 8 px dot: `ansi3` for due, `accent` for later today, `dim` for upcoming;
  - the title on one line, truncated (whole while open);
  - under it, 11 px, when it's due and the folder's name: "Due now", "25 min overdue · Today
    09:00", "Today 15:00 · in 2 h", "Tomorrow 09:00", "Mon 09:00" (within the week), "Mon 7 Dec
    09:00" (with the year when it isn't this one), then "· my-app". In `ansi3` for due ones,
    `dim` otherwise.
  When nothing is pending but some are done: "Nothing left to do."
- **Done (4)**, a fold at the bottom (13 px chevron, 11 px semibold `muted`): open, it lists the
  20 most recently done, each with a 12 px check in `dim`, the title in `muted` and "Done Today
  10:12".
- **Footer**, only on trouble, 11.5 px `ansi1` over a `border` line: why the file can't be read,
  or "2 reminders in the file can't be shown (no id, title or valid due time)."

**An open reminder** (a click on its row) has a `selected` background and, indented 18 px:

- its notes (12 px);
- its links, each with a 12 px external-link icon in `accent`, the label or the URL without
  `https://`;
- "Open starts Claude in ~/code/my-app with:" (11 px `dim`) over the message, 11.5 px `muted`
  with a 2 px `border` line on its left, cut at 600 characters with "…". Without a message:
  "Open starts Claude in ~/code/my-app.". Without a folder it says "the shown space";
- buttons, 26 px tall, radius 6, 12 px text: **Open in Claude** (solid: `solid` /
  `solid_foreground`), **Done** (check icon), **Snooze** (alarm clock, only from an hour before
  it's due) and **Change time** (calendar-clock). The others are bordered (`border`, `background`,
  `muted` text, `hover` on hover); Snooze and Change time stay `selected` with an `input` border
  while their part is open. A done reminder has **Not done** (undo icon) and **Remove** (trash).
- Snooze opens a row of three: "1 hour", "Tomorrow 10:00", "Monday 10:00".
- Change time opens two fields, day (106 px, "YYYY-MM-DD") and time (62 px, "HH:MM"), 26 px
  tall with an `input` border (`accent` while typing), and a solid **Save** (faded to 45% while
  the fields don't make a time). Under them, 11 px: what they read as, "Tue 8 Dec 09:30 · in 1
  d" in `dim`, or the problem in `ansi1`.

With no reminders at all: a 26 px bell in `muted`, "No reminders" (14 px semibold) and "Ask
Claude to remind you of something (“remind me on Monday to check the bill”). It shows here, and a
toast comes when it's due." Before the first read: "Reading reminders…".

A second copy sits in the status bar at 0 px and draws nothing.

## How it behaves

- **Opening the drawer** on Reminders opens the first due one, with Snooze and Change time
  closed. Out of sight the panel draws nothing.
- **A click on a row** opens or closes it (one at a time).
- **Open in Claude** starts `claude` with the reminder's message as its first message, in a new
  tab in the reminder's folder. The tab goes in the space already in that folder, the shown space
  first: one whose place is there (its first terminal's live folder, else the folder it was made
  in, the place its name shows), else one with any terminal there. A terminal in a subfolder
  counts when its git checkout's top folder is the reminder's folder. With no such space, a new
  space in that folder; without a folder, the shown space. If it can't, an error toast "Claude
  not started".
- **Done** closes the reminder; **Not done** reopens it; **Remove** deletes it.
- **Snooze** moves it to an hour from now, tomorrow at 10:00, or the coming Monday at 10:00 (a
  week ahead when today is Monday).
- **Change time** starts with its due time, or the next whole hour once that has passed, and
  puts the cursor in the time field. The day takes `2026-12-08`, `8/12`, `8.12`, `8-12` or
  `8/12/2026` (day first; a two-digit year means 20xx; without a year, the next 8 December from
  today). The time takes `09:30`, `9:30`, `930`, `9.30`, `9h30` or `9`. Errors: "Write the day as
  2026-12-08 or 8/12.", "Write the time as 09:30.", "That day doesn't exist.", "That time has
  already passed." Enter or Save moves it; Escape closes the editor.
- A change that fails shows an error toast ("Reminder not snoozed", "… not moved", "… not marked
  done", "… not reopened", "… not removed").
- **Toasts** (the status-bar copy only): as each reminder falls due, a toast with its title and
  "Due now · my-app. Click to see it." (or "Was due Today 09:00 · …" when 5 minutes or more late),
  staying 10 minutes, or until that reminder is done, snoozed, moved or removed (a toast for
  several goes once none of them is due). The `toast-close` mod's × closes one at once. Three or
  more at once make one toast, "3 reminders due", with their titles.
  One Glass sound per batch, none when Herdr's Settings > Play sounds is off. A click opens the
  drawer on Reminders. Each reminder gets its toast once per due time, so a snoozed one gets a
  new one later; one that fell due while Herdr was closed toasts when Herdr opens.
- The panel follows the file live: a reminder Claude adds shows at once.
- **The rail's bell** shows the number due in amber; its tooltip lists up to three titles.

**Asking Claude Code** (the `remind` skill): "remind me on Monday to check the bill", "recuérdame
el lunes…", "avísame el lunes…", or asking to see, close or move reminders. Claude reads the
clock (`date`: its context has the day, not the time) and works out the date and time (09:00 when
only a day is given, `+2h` for "in 2 hours"; it asks when the day is unclear). `remind.sh` refuses
a day or time that doesn't exist (BSD `date` would roll 2026-02-30 over to 2 March), a local time
skipped by a clock change, and one that has passed, saying the time now. Claude writes a short
title, takes the project's top folder (`git rev-parse --show-toplevel`, else the working
folder), and writes a first message that makes sense in a new chat that remembers nothing: what to
do and why, the facts it needs, what to report back, never passwords or tokens. It adds it and
says in a line or two when it comes up and what Open will do.

## Built from

**Layout blocks** (`layouts/main-graph.json`):

- `drawer-reminders`, a block in the `drawer` column, `{ "mod": "reminders" }` with no props,
  `size: { px: 0 }` until the rail picks it. The panel reads the sizes of `drawer-reminders`
  and `drawer` from `layout()`: either at 0 px means out of sight.
- `status-reminders`, a block in the `status` row, `{ "mod": "reminders", "props": { "view":
  "status" } }`, `size: { px: 0 }`. This copy alone posts the toasts and publishes
  `reminders.due`.

**Herdr mod files** (`mods/reminders/`):

- `mod.json`: `{ "place": "none", "title": "Reminders" }`.
- `feed.js`: the file's path, `load()` (keeps reminders with a string `id`, a string `title` and
  a `due` that `Date.parse` reads; counts the rest), `update(change)` (below), the time labels,
  the snoozes, the Change time parser, and `groups()` (due, later today, upcoming, done).
- `main.js`: the `View`. At start it runs `mkdir -p ~/.local/share/herdr-reminders`, reads the
  file, then loops on `watchFolder` of that folder, and also re-reads every 30 s. It redraws when
  what it read changed, and on that 30 s clock only for the panel while it shows and the window
  can be seen (`window()?.visible`): every redraw redraws the whole window.
- Art: Lucide icons (ISC; `LICENSES/Lucide-ISC.txt`), 24 × 24, stroked in `currentColor`, used
  with `svg()`: `alarm-clock`, `bell`, `calendar-clock`, `check`, `chevron-down`,
  `chevron-right`, `external-link`, `trash`, `undo`. The rail borrows `bell.svg`.

**The file**, `~/.local/share/herdr-reminders/reminders.json`, outside Herdr's folder so what the
reminders say never reaches a repository:

```json
{ "version": 1, "reminders": [{
  "id": "r-20261207-091500-1234", "title": "Check the bill",
  "due": "2026-12-07T09:00:00-03:00",
  "folder": "/path/to/my-app", "prompt": "Compare this month's bill with…",
  "notes": "…", "links": [{ "label": "Billing", "url": "https://…" }],
  "status": "pending", "created": "2026-12-04T16:20:00-03:00" }] }
```

`folder`, `prompt`, `notes` and `links` are optional. Done ones have `"status": "done"` and
`done_at`. Times are local with their offset. The panel writes with `update(change)`: it reads
the file, applies the change, and writes with `writeTextFile(file, text, expected)` where
`expected` is what it read, so a write that raced Claude's fails and is tried again (four tries).
It writes 2-space JSON with a final newline.

**Herdr calls:** `readTextFile`, `writeTextFile`, `watchFolder`, `home`, `exec` (`mkdir -p`,
`open <url>` for links, `/usr/bin/afplay /System/Library/Sounds/Glass.aiff`), `notify` (with
`action: { name: "rail.reminders" }`), `run("tab.new", { argv: ["claude"], task, folder, space
})` or `run("space.new", { argv, task, folder })`, `spaces()` and `panes()` (which local space
is in the folder), `exec("git", ["rev-parse", "--show-toplevel"], { cwd })` for a terminal in a
subfolder, `shared` / `setShared` (`reminders.due`: `{count, titles (first 3), next: {title, at}
| null}`, written only when it changes), `layout`, `props`, `checking`,
`settings()?.sounds?.enabled`, `theme`, `closeOverlay` (with the id `notify` returned, to take a
toast down once its reminders aren't due). From `gpui-base`: `v_flex`, `h_flex`, `Scrollbar`,
`InputState`, `Input`.

**The Claude Code half**, a Claude Code plugin folder (here `claude-mods/reminders/`):

- `.claude-plugin/plugin.json`: `{ "name": "reminders", "version": "0.1.0", "description":
  "Sets reminders for Herdr's Reminders panel: what to do, when, and the first message of the
  Claude chat that does it." }`
- `skills/remind/SKILL.md`: the `remind` skill, with this frontmatter description: "Sets a
  reminder that Herdr shows at a given time, with a button that opens a new Claude chat in a
  folder to do the task. Use when the person asks to be reminded of something later ("remind me
  on Monday to…", "recuérdame…", "avísame el lunes…"), or to see, close or move their
  reminders." Its body is the procedure under "Asking Claude Code" above (check that a named
  weekday matches the date; write every part in the person's language; `--notes` and `--link`
  are optional), the `remind.sh add` line to run from the skill's own folder (the base directory
  shown when the skill loads), the other commands, and that the file is changed only through
  `remind.sh`.
- `skills/remind/remind.sh` (bash, needs `jq`):
  - `add --title TEXT --due WHEN [--folder DIR] [--prompt TEXT] [--notes TEXT] [--link
    LABEL=URL]...` (title and due required; the folder must exist and is made absolute; empty
    fields are left out; the id is `r-<date>-<time>-<random>`);
  - `list [--all]` (pending ones by due time, or all); `done ID`; `remove ID`;
  - `snooze ID WHEN` (moves it and makes it pending again).
  - WHEN is `2026-12-07T09:00`, `2026-12-07 09:00`, a day alone (09:00 that day) or a time with
    its offset; it's stored with the Mac's offset, parsed with macOS's `date -j -f`.
  - It writes through a temporary file in the same folder and `mv`, so the panel never reads half
    a file. Two scripts take turns through a lock folder, `.lock` beside the file (`mkdir`; one
    left by a script that died is taken after 30 s), and each replaces the file only if its
    `cksum` is what it was before jq ran (else runs jq again, five times at most), so neither
    another Claude session's add nor the panel's Done, Change time or Snooze is lost. With no
    command it prints its usage.

**Setup the person does once:** point Claude Code at the plugin folder in the `env` block of
`~/.claude/settings.json` (a folder of plugins loads each one):

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "~/.config/herdr-app/claude-mods" } }
```

and have `jq` (in macOS since 15, or `brew install jq`).

**Works with:** `rail` (opens the drawer on it, `rail.reminders`; shows the due count) and
`toast-close` (the × on the toast). No keys in `keys.json`.

## Watch out

- Two copies run, and only the one with `props.view === "status"` may toast or publish, or every
  toast comes twice. Which reminders already toasted is in that copy's `localStorage`
  (`reminded`, `<id>@<due>`, dropped once a reminder is no longer due); changing its props
  resets it and repeats the toasts once.
- `watchFolder` needs the folder to exist (hence `mkdir -p` first) and can be reclaimed when idle;
  the 30 s re-read covers that and keeps the countdowns fresh.
- Write a shared value only when it changes: every `setShared` redraws every mod.
- A `writeTextFile` with `expected` is what keeps the panel from losing a reminder Claude adds at
  the same moment. Don't replace it with a plain write.
- `remind.sh` honours `HERDR_REMINDERS_DIR`, the panel doesn't: set it and the two use different
  files.
- `remind.sh` relies on BSD `date -j -f` (macOS). On Linux it needs GNU `date -d` instead.
- `readTextFile` reads up to 1 MiB, far more than this file needs.
- Open in Claude always runs `claude` (`argv: ["claude"]`) and matches spaces on this computer
  only, with trailing slashes trimmed. Don't match on a space's `folder` alone: a space keeps the
  folder it was made in after its terminals move elsewhere, so a space showing one project can
  hold another's folder, and that match opened a second space for a project already open.
- The status copy keeps the ids of its toasts in memory only: a toast posted before the mod
  reloaded (a saved file) or Herdr restarted isn't taken down when its reminder is done.
- Herdr shows reminders only while it runs; nothing reaches macOS's own Notification Centre.
- Limits: 20 done ones listed, 600 characters of the message shown, 3 titles in
  `reminders.due`, snooze from 60 minutes before.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/reminders` passes.
- With no file, the drawer's Reminders shows "No reminders", and
  `~/.local/share/herdr-reminders` exists.
- `remind.sh add --title "Check the bill" --due <two minutes from now> --folder ~/code/my-app
  --prompt "Compare the bill with last month's"` makes it appear under Later today at once; when
  it falls due a toast comes with the Glass sound, the rail's bell shows "1" in amber, and it
  moves to Due.
- Asking Claude Code "remind me tomorrow at 10 to check the bill" adds one through the skill.
- Open in Claude on it opens a tab in the space at `~/code/my-app` (or a new space there) running
  Claude with the message. With a space showing `my-app` (its first terminal there) that was made
  in another folder, the tab goes in that space, not a new one.
- Snooze → "1 hour" moves it to Later today; Change time with `8/12` and `930` saves 09:30 on 8
  December.
- Done moves it under Done (n) and its toast, if still up, goes at once (by the next 30 s
  re-read at the latest); Not done brings it back; Remove deletes it from the file.
- `remind.sh list --all` shows what the panel wrote.
