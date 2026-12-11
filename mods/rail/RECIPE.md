# Rail

A narrow column of buttons on the window's right edge: Files, Changes, Docker, Calendar and
Reminders. Each opens a drawer beside it on that tool, and pressing the open one closes the
drawer. The buttons carry small badges, so they read with the drawer closed: how many files
changed, a dot for the project's containers, a green dot during a meeting and the minutes to the
next one, how many reminders are due. The drawer belongs to the window, not to a space: it stays
open on the same tool, or closed, when switching spaces.

![Rail](preview.png)

## What you see

The rail is 44 px wide, full height between the tab bar and the status bar, background `chrome`.
1 px `border` dividers (`accent` on hover) separate the terminals, the drawer and the rail. Buttons stack from the top: 8 px top padding, 6 px apart, centred.

Each button is 32 × 32 px, radius 7, with a 17 px icon. At rest: `chrome` background, icon in
`dim`. Hovered: `hover` background, icon in `foreground`. The tool the drawer shows: `selected`
background, icon in `foreground`. Top to bottom:

1. **Files** (a folder icon). No badge.
2. **Changes** (the source-control icon). While files have changed, a bubble at its top right
   (1 px from the top, 0 from the right; at least 15 px wide, 14 px tall, radius 7, `accent`
   fill, 9.5 px semibold number in `background`), "99+" above 99.
3. **Docker** (the whale), only in a space whose project names a compose project. A 9 px dot at
   its bottom right (4 px in), with a 2 px ring in the button's own background: `ansi1` when a
   container crashed or is unhealthy, `ansi3` while one starts, `ansi2` while they run, `dim`
   when they're stopped or nothing has been read yet.
4. **Calendar** (a calendar). While a meeting is on, the same 9 px dot in `ansi2`. When the next
   meeting starts within 30 minutes, a bubble at its top right (0 from the top, 2 px past the
   right edge) in `ansi3` with the minutes in `background`: "12m". Both can show at once.
5. **Reminders** (a bell). While reminders are due, a bubble like Changes' in `ansi3` with how
   many, "99+" above 99.

In the author's theme (Atom One Dark) `ansi1` is #e06c75, `ansi2` #98c379, `ansi3` #e5c07b,
`accent` #528bff and `chrome` #21252b.

Tooltips (also the accessibility labels) say the tool's name, or what its badge means:
"Changes: 3 files", "Docker: 4 of 5 containers running", "Calendar: Weekly sync: 20 min left ·
Design review in 12 min", "Reminders: 2 due (Check the bill · Renew the domain)" (three titles at
most, then "· …").

The drawer opens to the rail's left, at the width it had when last closed (368 px the first
time, never under 200 px, at most 900 px).

## How it behaves

- **Click a button:** the drawer opens on that tool. Click the button of the tool already shown:
  the drawer closes. Click another: the drawer switches to it.
- **Resize:** drag the drawer's left edge. The width is kept when the drawer closes and given back
  when it opens again.
- **Spaces:** switching spaces leaves the drawer as it is, open on the same tool or closed (each
  tool then shows the new space's folder). The one exception is Docker: open on Docker, switching
  to a space whose project has no compose project moves the drawer to Files. Right after Herdr
  starts, the drawer is as the layout had it, Docker included.
- **Badges** follow what the other mods publish, live; the Calendar countdown redraws every
  15 s while there is a meeting to show and the window can be seen.
- **Palette:** "Show Files", "Show Git Changes", "Show Docker", "Show Calendar", "Show
  Reminders" (each opens the drawer on that tool; they never close it) and "Toggle the right
  drawer" (closes it, or opens it on the tool it last showed, Files at first).
- **Other mods call it:** calendar and reminders toasts run `rail.calendar` / `rail.reminders`;
  `tabs-graph`'s meeting alert runs `rail.calendar` or `rail.toggle`; `git-changes.reveal` (Git
  Graph's "Open Changes") runs `rail.changes`.

## Built from

**Layout** (`layouts/main-graph.json`): inside the `work-area` row (a 1 px `border` divider,
`accent` on hover), after the terminals' column:

```json
{ "id": "drawer", "type": "column", "resizable": false, "size": { "px": 0 }, "max": 900,
  "background": "chrome", "children": [
    { "id": "drawer-files", "type": "block", "content": { "mod": "files-edit", "props": { "view": "tree" } }, "size": { "weight": 1 } },
    { "id": "drawer-changes", "type": "block", "content": { "mod": "git-changes", "props": { "view": "list" } }, "size": { "px": 0 } },
    { "id": "drawer-docker", "type": "block", "content": { "mod": "docker" }, "size": { "px": 0 } },
    { "id": "drawer-calendar", "type": "block", "content": { "mod": "calendar" }, "size": { "px": 0 } },
    { "id": "drawer-reminders", "type": "block", "content": { "mod": "reminders" }, "size": { "px": 0 } } ] },
{ "id": "rail", "type": "block", "content": { "mod": "rail" }, "size": { "px": 44 }, "min": 44, "max": 44 }
```

The status row also holds 0 px blocks that publish the badges: `docker` with `{view: "health"}`,
`calendar` and `reminders` with `{view: "status"}`.

**Files:**

- `mod.json`: `"place": "none"` and the six palette entries, commands `rail.files`,
  `rail.changes`, `rail.docker`, `rail.calendar`, `rail.reminders`, `rail.toggle`.
- `main.js`: the `View` and a fixed `TOOLS` list, each with its block id, command, label and
  icon. Art is borrowed from the tools' own folders: `mods/files-edit/folder.svg`,
  `mods/git-changes/changes.svg`, `mods/docker/docker.svg`, `mods/calendar/calendar.svg`,
  `mods/reminders/bell.svg`.

**How it opens and closes:** only `run("layout.resize", …)`. Open: the tool's block to
`{weight: 1}`, every other tool's block to `{px: 0}`, and, if the drawer is closed, `drawer` to
`{px: max(200, saved width || 368)}`. Close: save the drawer's px, then `drawer` to `{px: 0}`.
The drawer is open while its px isn't 0; the picked tool is the first whose block isn't at 0 px.

**What it reads:** `layout()` (sizes), `spaces()` (the active one), and shared values:
`git-changes.count` (a number, from `git-changes`), `project.spaces` (`{<space name>:
{compose}}`, from `project`), `docker.health` (`{<compose project>: {state, up, total}}`,
state `failing` | `starting` | `running` | `stopped`, from `docker`), `calendar.alert`
(`{current: [{title, start, end}], next}`, from `calendar`), `reminders.due` (`{count, titles}`,
from `reminders`).

**What it keeps:** `localStorage` `width` (the drawer's last px). Whether the drawer is open and
on which tool is the layout's own sizes, nothing of the rail's.

**`herdr` calls:** `layout`, `run`, `theme`, `nextCommand` (in a loop: a tool's command opens
it, `toggle` toggles), `checking`, `shared`, `spaces`, `window`. A 15 s `cx.timer.every` that redraws only
while `calendar.alert` is set and `window()?.visible` isn't false. No programs, no files, no network. No keys in `keys.json`.

## Watch out

- Hide the drawer's tools with 0 px, never `hidden`. Herdr starts a mod copy only once it shows,
  and a hidden copy hears no commands, so `git-changes` would stop counting for the badge. The
  drawer closes the same way, `drawer` at 0 px.
- The ids `drawer`, `drawer-files`, `drawer-changes`, `drawer-docker`, `drawer-calendar` and
  `drawer-reminders` are shared: `calendar`, `reminders`, `git-changes` and `tabs-graph` read the
  same sizes to know whether they show.
- **A missing tool.** The rail doesn't check which mods are installed. Files, Changes, Calendar
  and Reminders always get a button; Docker shows only when `project` publishes a compose
  project for the space, so without `project` (or with no `docker` in its `projects.json`
  entry) Docker never shows. Without a tool's mod, its icon file is missing (a blank button), its
  badge never shows (nobody publishes the value), and its drawer block names a mod that isn't
  there. To leave a tool out, remove it in three places: its entry in `TOOLS`, its palette entry
  in `mod.json`, and its block in `drawer`.
- Every tool in `TOOLS` needs its block in the layout. A block that isn't there has no size, and
  "not 0 px" then makes that tool count as picked, so the rail lights the wrong button and
  `rail.toggle` reopens the wrong tool.
- `rail.docker` from the palette opens Docker even in a space whose button is hidden.
- The drawer's width and which tool is open are layout sizes, which Herdr saves with the layout
  (it rewrites `layouts/main-graph.json` as they change), so the window reopens as it was left.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/rail` passes.
- The rail shows Files, Changes, Calendar and Reminders, and Docker only in a space whose project
  names a compose project.
- A click on Files opens the drawer at 368 px on the file tree with the button `selected`; a
  click on Changes switches to Git Changes; a second click on Changes closes the drawer.
- Dragging the drawer to 500 px, closing it and opening it again gives 500 px back.
- With the drawer open on Calendar, switching to another space keeps it open on Calendar; with it
  closed, it stays closed. Open on Docker, switching to a space without a compose project shows
  Files.
- Editing a file in the space's repo puts the count on Changes with the drawer closed.
- "Toggle the right drawer" and "Show Reminders" in the palette work.
- A calendar or reminder toast's click opens the drawer on that tool.
