# Tabs Graph

The tab bar along the top of the work area: the shown space's tabs, each with its program's
icon, its name and its agent's state, a + button for a new tab, and, only while a meeting is
on or starts within 30 minutes, a meeting alert with the meeting's title and a countdown
(green while it is on, amber before it, filled in amber from 5 minutes before). A click on the
alert opens the calendar in the right drawer. A file tab shows its file's icon, and a Git Graph
tab shows the graph's icon and gives the graph the keyboard when it is selected. It is modified
from Herdr's built-in `tabs` mod (Apache License 2.0, see `LICENSES/Apache-2.0.txt`).

![Tabs Graph](preview.png)

## What you see

A 42px bar in the theme's `chrome` color, with a 1px `border` line along its bottom. Left to
right, vertically centered, 3px apart:

- **Home**, when the space has a Home tab (a tab whose pane is the `space-home` mod): a 32×29
  button (rounded 7) with a 15px house (`mods/space-home/house.svg`), `dim`, styled like the
  shown tab (`raised`, 1px `border`, `foreground`) while Home is shown. A click selects it.
  When the space has other tabs, a 1×16px `border` line (3px either side) follows it. Home is
  never drawn in the strip.
- **The tabs**, in a strip that scrolls sideways when they don't fit. Each tab is 29px tall,
  10px side padding, 7px gaps, rounded 7, 12.8px text:
  - the shown tab: `raised` background, 1px `border`, `foreground` text, and a close icon at
    its right end (`mods/pane/close.svg`, 12px, `dim`);
  - the others: `chrome` background and border (no visible box), `muted` text; any tab gets
    the `hover` background under the pointer.
  - Inside, in order: the program's icon (14px: a tinted `svg` in `muted` when the program's
    icon is a one-color glyph, else the full-color image); for a file tab the file's own icon
    (14px, Material Icon Theme's, as in the Files tree), for another mod tab that mod's icon
    in `muted` (Files `mods/files-edit/file.svg`, Git Changes `mods/git-changes/changes.svg`,
    Git Graph `mods/git-graph/icons/graph.svg`); the name, at most 170px, cut with an
    ellipsis, with ` Z` after it while the tab is zoomed; then the state: a 12px spinner in
    `working` (`mods/workspace-chrome/spinner.svg`, one turn per 900ms) while an agent works,
    a 6px dot in `blocked` or `done`, nothing when idle.
- **The + button**, 26×26, rounded 6, `dim`, `hover` background and `foreground` text under
  the pointer.
- **The meeting alert**, only while there is a meeting to show. A 28px box, rounded 7, 1px
  border in `ansi3` (amber) when a next meeting is in it, else `ansi2` (green), on `raised`
  (`selected` while the drawer shows the calendar), 12.5px text, in one or two parts:
  - the meeting on now: a 14px calendar icon (`mods/calendar/calendar.svg`) in `ansi2`, its
    title (medium weight, `foreground`, at most 170px), and `12 min left` (semibold, `ansi2`);
  - a 1×14px `border` line between the two parts when both show;
  - the next meeting: the calendar icon in `ansi3` when it is alone, or the word `Next` in
    `muted` after a meeting on now; its title; `in 12 min` (semibold, `ansi3`). From 5
    minutes before it starts, this part is filled with `ansi3` and all its text and icon turn
    the theme's `background` color.
  - Each part is 8px side padding, 6px gaps, rounded 6. Countdowns read `12 min`,
    `1 h 5 min`, `1 h`, never less than `1 min`.
- **Window buttons**, only where the system draws none (`window().buttons`: Linux, Windows):
  minimize, maximize and close, 26×26 like the + button. On Windows they are 16px line icons
  (`win-min.svg`, `win-max.svg` or `win-restore.svg` when maximized, `win-close.svg`);
  elsewhere `−`, `□` and the 13px close icon.

On macOS with the layout's own title bar, the bar's left padding leaves room for the traffic
lights when the sidebar is narrow or hidden: `max(10, (traffic_lights[0] + 64) / zoom −
the sidebar's width)` px, 10px otherwise.

## How it behaves

- **Names.** A tab someone named keeps its name. A tab Herdr named (unnamed, or named after its
  program) follows its agent's live title, without the status glyph in front; a title that is
  a path, the terminal's address, the program's name, or has an `@`, is skipped. A tab with no
  agent reads its program's name, else "Terminal". The tab's lead pane is its first agent's,
  else its first pane.
- **Click** a tab: selects it (`tab.select`). The press only counts when it is released on the
  same tab without moving.
- **Double-click**: renames it (`tab.rename`, which asks for the name).
- **Middle-click**, pressed and released on the same tab: closes it, as in a
  browser. The × on the shown tab closes it too.
- **Right-click**: Rename, New tab and Close, looking like Herdr's own tab menu.
- **Closing asks first**, in Herdr's confirm dialog (420 × 190), from the ×, a middle click, the
  menu, Cmd-W, and Cmd-Shift-W on a tab's only pane: "Close <tab's name>?", with what is lost (an
  agent mid-turn or waiting for you, several panes, what runs in it, the space with its last
  tab). Enter closes it, Esc keeps it. Home closes without this dialog. A pane that isn't its
  tab's only one closes at once.
- **Drag**: after 4px of sideways movement the press becomes a drag. The tab stays in place at 35%
  opacity while a copy follows the pointer (29px, `raised`, 1px `accent` border, large
  shadow, `foreground` text), the hand cursor closes, and a 2px `accent` bar (4px from top and
  bottom, 3px outside the tab) shows on the side of the tab under the pointer where it will
  land. Releasing moves it (`tab.move`). A release outside the window drops the drag.
- **Wheel** over the bar: one tab per notch, a positive vertical delta running `tab.prev` and
  a negative one `tab.next`. A touchpad or smooth mouse: a short swipe (20px, about one
  smoothed notch) switches one tab, a longer one another tab per 60px, at most one every
  100ms so each shows; a 250ms pause or a change of direction starts a new swipe.
- **Keeping the shown tab in view**: the strip scrolls to the shown tab when it changes, when
  the strip resizes, and when a tab before it changes width (a rename, a state dot).
- **Git Graph tab**: whenever a tab whose only pane is the `git-graph` mod (not a tab with the
  graph beside terminals) becomes the shown one (a
  click, Cmd-1…9, `tab.next`), the bar runs `git-graph.focus-tab`, and the graph takes the
  keyboard.
- **+**: opens Herdr's new-tab menu as a popup.
- **Meeting alert**: a click on either part opens the right drawer on the calendar
  (`rail.calendar`); while the drawer already shows it, the click closes the drawer
  (`rail.toggle`). Tooltip: "Show today's meetings" / "Close the calendar". Hover gives a part
  the `hover` background (`ansi3` stays when filled). It redraws every 15s while there is an
  alert and the window can be seen (`window()?.visible`), for the countdown, and goes away by
  itself when the meetings are over.

## Built from

**Layout** (`layouts/main-graph.json`): the root row (with `"titlebar": "none"` and
`"traffic_lights": [12, 16]`) has the sidebar, then the column `work`, whose first child is
the block `tabs`: `{ "mod": "tabs-graph" }`, `size: {px: 42}`, `window_drag: true`, no props.
The mod reads three node ids from `layout()`: `sidebar` (its width and `hidden`, for the
traffic lights), and `drawer` and `drawer-calendar` (the drawer is open on the calendar when
`drawer`'s px is above 0 and `drawer-calendar`'s isn't 0).

**Files**
- `mod.json`: `{"place": "none", "title": "Tabs", "cloned_from": {"name": "tabs", "version": "0.1.17"}}`.
- `main.js`: the bar, and the `nextCommand()` loop for its two commands.
- `ask.js`: a tab's name, the close dialog, and what `close` and `close-pane` do.
- `menu.js`: a tab's right-click menu, this same mod as a popup with props `{menu: {id, space}}`.
- `win-min.svg`, `win-max.svg`, `win-restore.svg`, `win-close.svg`: 16×16 window icons, one
  1px `currentColor` stroke each (a line, a square, two offset squares, an ×), for Windows.
  They are part of what was modified from Herdr's `tabs` mod (Apache-2.0).

**Herdr**: `spaces`, `panes`, `run`, `openOverlay`, `theme`, `window`, `shared`, `layout`,
`settings` (for `zoom`); from `gpui-base`: `h_flex`, `ScrollHandle`; elements use
`on_window_mouse_move` / `on_window_mouse_up` (the drag follows the pointer anywhere),
`on_scroll_wheel`, `cursor_grabbing`, `shadow_lg`, `overflow_x_scrollbar`, `track_scroll`.
Commands: `tab.select {id}`, `tab.rename {id}`, `tab.new {space}`, `tab.close {id, confirmed: true}`,
`pane.close {pane}`, `tab.move {id, index}`,
`tab.next`, `tab.prev`, `window.minimize`, `window.maximize`, `window.close`. Overlays:
`new-menu-here` (this repo's copy of the shipped `new-menu`; popup, 250×512) the shipped
`confirm` (dialog, props `{title, detail, command}`), and itself as the tab menu (popup, 200 wide).

**Other mods it works with** (each optional: without it, that part doesn't show):
- `calendar`: its `{view: "status"}` copy publishes shared `calendar.alert`:
  `{current: [{id, title, start, end, color}], next: {id, title, start, end, color} | null}`
  (times in epoch ms; `next` only when it starts within 30 minutes), or null when there is
  nothing to show. The bar shows a `current` entry only while `start <= now < end`, and `next`
  only while `start > now`. Its icon `mods/calendar/calendar.svg`.
- `rail`: the commands `rail.calendar` (open the drawer on the calendar) and `rail.toggle`.
- `files-edit`: shared `files-edit.slots` (`{slot: {pane, file, root}}`) tells which file a
  file tab's pane shows. Its icon lookup is reached through
  `globalThis[Symbol.for("herdr.fileIcons.v1")].api` = `{iconPath(name, {light}), isLight(color),
  ready()}`, because a mod can't import another mod's files; `light` is
  `isLight(theme().chrome)`. The icons are Material Icon Theme's (MIT,
  `LICENSES/Material-Icon-Theme-MIT.txt`), kept in `mods/files-edit/material/`.
- `git-graph` (and the `graph-chip` that opens it): the command `git-graph.focus-tab`, and its
  icon `mods/git-graph/icons/graph.svg`.
- `git-changes`: its icon `mods/git-changes/changes.svg`.
- Shipped: `mods/pane/close.svg`, `mods/workspace-chrome/` `spinner.svg`, `square-pen.svg`, `plus.svg` and
  `x.svg`, `confirm`.

**Keys** (`keys.json`), so closing by key asks too:
`"layout:main-graph": { "cmd-w": "tabs-graph.close", "cmd-shift-w": "tabs-graph.close-pane" }`.
Otherwise it follows whatever selects tabs: in `keys.json`, `cmd-1`…`cmd-9`
`tab.select:<n>`, `ctrl-tab` / `ctrl-shift-tab` and `cmd-shift-]` / `cmd-shift-[`
`tab.next` / `tab.prev`, `cmd-t` `tab.new`, `f2` `tab.rename`.

## Watch out

- Only what goes through this mod asks. Herdr's own `tab.close` (the command palette, a script)
  and the × in a pane's header close at once.
- The file icons may load after the bar starts: it redraws every 300ms until
  `fileIcons().ready()` (30s at most), and shows the plain file icon meanwhile.
- The alert box clips its parts with `overflow_hidden`, which clips square: each part is
  rounded itself, 1px less than the box (6 inside 7), or a fill or hover shows square
  corners.
- Every control inside the bar stops its mouse-down (`cx.stop_propagation()`): the block is a
  `window_drag` area, and an unstopped press drags the window. Tabs stop it too, and handle
  their own drag.
- A drag ends on `on_window_mouse_up`; a mouse move that arrives with no button pressed means
  the release happened outside the window, and the drag is dropped.
- `git-graph.focus-tab` goes to every copy of the graph; only the copy in the shown tab takes
  the keyboard. The bar sends it only when the selection changes, not on every render.
- The traffic-light padding reads the sidebar node by the id `sidebar`; another id leaves 10px.
- Without `calendar`, `rail`, `files-edit` or `git-graph`, their parts quietly don't show and
  their icons are missing; the bar still works.

## Done when

- `herdr-app check mods/tabs-graph` passes.
- The shown space's tabs show with icons and names; the shown one is raised and has a ×.
- A working agent's tab shows a spinner, a finished one a dot; an unnamed Claude tab reads
  the chat's title.
- The ×, a middle click, the menu's Close and Cmd-W each ask before the tab closes; Esc keeps it.
- Click, double-click (rename), middle-click (close), right-click (menu) and the wheel each do
  their job; dragging a tab past another moves it, with the faded tab, the copy under the
  pointer and the accent bar.
- + opens the new-tab menu.
- A file opened in a tab from the Files drawer shows that file type's icon on its tab.
- Moving the Git Graph to a tab and selecting that tab with Cmd-<n> lets ↑ and ↓ move the
  graph's selection without a click.
- With a meeting starting within 30 minutes, the amber alert shows `in N min`; from 5 minutes
  before, it is filled amber; during the meeting it is green with `N min left`; a click opens
  the calendar in the drawer and a second click closes it.
- On macOS with the sidebar hidden (Cmd-B), the first tab starts clear of the traffic lights.
