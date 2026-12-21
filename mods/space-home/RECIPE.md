# Space Home

Herdr closes a space with its last tab. With this mod every space keeps a Home tab, so closing
all of a space's other tabs leaves the space in the sidebar, asleep: nothing runs in it (its
programs, Claude chats included, have ended and freed their memory) and it shows its Home.
Home is the space's own page: its name, folder and branch, whether anything runs there, New
Claude chat and Terminal, and the folder's recent Claude chats, any of which a click picks up
again in a new tab. A house at the left of the tab bar opens Home any time, and Put to sleep
there closes every other tab at once.

## What you see

**In the tab bar** (`tabs-graph`): the house button left of the tabs (see its recipe). Home is
never one of the tabs in the strip, and Cmd-1…9, Ctrl-Tab and the wheel skip it while another
tab shows (it is settled). On Home, which showing unsettles, Cmd-1…9 still pick the space's
first to ninth other tab.

**In the sidebar** (`spaces-tree`): an asleep space that isn't shown has its avatar at 45%
opacity and its name in `muted`. It keeps the name it had while it ran (see below).

**Home**, the pane of the Home tab, on the theme's `background`, its pane header reading
"Home". A column at most 640px wide, centered, 32px side padding, 44px above and 32px below,
28px between its parts; it scrolls when taller than the pane:

- **The space**: a 40×40 avatar (rounded 10) in the space's color (shared `space.colors`, the
  same six as the sidebar; `#22a99a` for `~`) with its first letter or leading emoji (19px
  bold, `#ffffff`); beside it the name (21px semibold, `foreground`) and, under it, 12.5px
  `dim`: the folder (with `~` for the home folder), and a 12px branch icon and the branch when
  the folder is in a git repo.
- **Its state**, 14px under that, 12.5px: asleep, a 13px moon (`moon.svg`, `dim`) and "Asleep:
  nothing is running here. Your chats are saved; pick one up below." in `muted`; else a 13px
  terminal icon in `ansi2` and, in `foreground`, `2 tabs · 1 agent · 1 busy` (agents and busy
  only when there are any; busy is working or waiting for you).
- **Buttons**, 34px tall, rounded 8, 14px side padding, 13px medium, 8px apart:
  - **New Claude chat** (`solid` with `solid_foreground` text, 90% opacity on hover), with
    the Claude icon (`icons/claude.svg`, 15px) and `⌘⇧T` (11.5px, 70% opacity);
  - **Terminal** (`raised`, 1px `border`, `hover` under the pointer), with the 15px terminal
    icon and `⌘T` in `dim`;
  - while anything runs, pushed to the right: **Put to sleep** with the moon. With an agent
    busy, the first click turns it into "2 agents busy: sleep anyway?" with a `blocked` border
    and text for 5s; a click then puts the space to sleep.
- **Recent chats**: "RECENT CHATS" (11.5px semibold `dim`, a spinning 11px spinner beside it
  while reading), then one 46px row per chat (rounded 8, 10px padding, `hover` background):
  the Claude icon (15px, 55% opacity unless the chat is open now), its title (13px,
  `foreground`) over its last prompt (11.5px `dim`, only when it differs from the title), both
  cut with an ellipsis; an "open" chip (18px, rounded 5, `raised`, 1px `border`, 10.5px
  `muted`, a 6px dot in the agent's state color, `ansi2` when it reports none) when a live
  terminal runs it; how long ago it was last written (11px `dim`, `now`, `12m`, `3h`, `2d`,
  `4mo`, right-aligned in 34px). Ten chats, then "More chats" (12px `muted`) lists 40, and
  "Fewer" goes back. Instead of rows: "Reading…", "No Claude chats in this folder yet.",
  "Chats on another machine aren't listed here." or "Couldn't read the chats: <why>".
- **Footer**, 11.5px `dim`: "Closing this tab closes the space." and "Close space" (`muted`,
  `blocked` under the pointer).

## How it behaves

- **Every space gets a Home tab.** The keeper looks every 1.5s and on every change Herdr
  reports. A space without one gets `tab.new {space, mod: "space-home", props: {space}, name:
  "Home", focus: false}`; Home is moved first (`tab.move {index: 1}`), settled whenever it
  isn't the shown tab (`tab.settle`), and its pane named "Home" (`pane.rename`). Each ask is
  made once per 4s at most, and only for machines whose layout is `ready`.
- **Closing the last other tab** leaves the space on Home: Herdr shows Home (which unsettles
  it). Closing Home itself while it is the only tab closes the space, and Herdr asks first.
- **Its name stays.** A space nobody named is called after its first terminal; with none it
  would go back to the folder it was made in. While a space has terminals, the keeper keeps
  its name, its first terminal's folder (`place`) and up to 6 folders its terminals and
  Claude chats were in (the `claude.cwd` labels of `claude-mods/resume-chats`, then the
  terminals' folders), in shared `space-home.spaces`: `{[space id]: {name, place, folders,
  frozen, machine}}`. When the last terminal goes, it renames the space to that name (`frozen`
  remembers it was the keeper); when a terminal is back and the name is still the keeper's,
  it renames it to "" so Herdr names it again. A name the person gave is never touched.
  Records go with their space, except for a machine that isn't answering.
- **New tabs from Home** start in `place` (else the space's folder): New Claude chat is
  `tab.new {space, folder, name: "Claude Code", argv: ["claude"]}`, Terminal the same without
  `argv` and `name`. Cmd-Shift-T and Cmd-T do the same while Home has the keyboard
  (`keys.json`'s `mod:space-home` section sends `space-home.claude` and `space-home.shell`;
  the copy whose Home is on screen acts). Cmd-1…9 there send `space-home.select-1`…`-9`, which
  select the Nth of the space's other unsettled tabs (`tab.select {id}`): Herdr's own
  `tab.select:N` counts Home too while it shows.
- **New tabs outside Home** start where the space is too. Cmd-T and Cmd-Shift-T anywhere else
  in the `main-graph` layout send `space-home.new-terminal` and `space-home.new-claude` to the
  keeper (`keys.json`'s `layout:main-graph` section). With a terminal focused (`focused().terminal`)
  the keeper runs `tab.new {space}` (Claude: with `name: "Claude Code", argv: ["claude"]`), and
  Herdr starts it in that terminal's folder. With a mod focused instead (the Git Graph alone in
  its tab, an editor) it adds `folder: place` (else the space's folder): Herdr would start it in
  the folder the space was made in, the home folder for a space made from the sidebar, and the
  space would then be named after that terminal ("~"). With no space open, `tab.new` alone.
- **A terminal split beside Home** (Cmd-D on Home) counts as one of the space's terminals: the
  space is awake while it runs, and Put to sleep closes it (`pane.close`) with the other tabs.
- **Chats** are read from `~/.claude/projects/<folder with every character but letters and
  digits as "-">/*.jsonl`, for each remembered folder (else `place`), newest first by the
  file's modification time, merged and cut to 10 (or 40). A chat's title is its last
  `customTitle` (`/rename`), else its last `aiTitle`, else its last `lastPrompt`; titles are
  read once per file and modification time, and only for the chats shown. They are read when
  Home shows, when its folders change, and every 20s while it shows (the window visible).
  Only for spaces on this computer.
- **A click on a chat**: open in a live terminal (its `claude.session` label, and that terminal
  runs Claude now, `program.key === "claude"`: the label outlives a Claude that crashed or was
  killed, leaving a bare shell) goes there (`agent.focus`); else `tab.new {space, folder: <its folder>, argv: ["claude", "--resume",
  <id>]}`.
- **Put to sleep** (Home's button, or the palette's "Put this space to sleep" for the shown
  space) selects Home and closes every other tab (`tab.close {id, confirmed: true}`): their
  programs end. From the palette, with an agent busy, it does nothing and says so in a
  warning toast that opens Home when clicked.
- **Palette**: "Space home" (shows the shown space's Home) and "Put this space to sleep".

## Built from

**Layout** (`layouts/main-graph.json`): the keeper, in the status row after `status-resume`:
the block `status-space-home`, `{ "mod": "space-home", "props": { "view": "keeper" } }`,
`size: {px: 0}`. Home panes are made by the keeper, with props `{space}`.

**Keys** (`keys.json`): `"mod:space-home": { "cmd-t": "space-home.shell", "cmd-shift-t":
"space-home.claude", "cmd-1": "space-home.select-1", … "cmd-9": "space-home.select-9" }` and
`"layout:main-graph": { "cmd-t": "space-home.new-terminal", "cmd-shift-t":
"space-home.new-claude" }`.

**Files**
- `mod.json`: `{"place": "none", "title": "Home", "palette": [...]}` with `space-home.show`
  and `space-home.sleep`.
- `main.js`: picks the part by `props()` (`view: "keeper"`, else a Home page).
- `keeper.js`: the keeper (a 0px `div()`); its sweep, its palette commands, the new tabs
  outside Home.
- `home.js`: the Home page.
- `common.js`: what both use: the Home tab of a space, its other tabs and terminals, busy
  agents, putting a space to sleep, a space's place.
- `chats.js`: the chat list, through two `/bin/sh` scripts: one lists `<mtime>\t<file>`
  newest first (`ls -t`, `stat -f %m`, so macOS), the other prints `@<file>` and then the last
  of each title key, found with `grep -oE` and kept with `awk`.
- `house.svg`, `moon.svg`: Lucide's house and moon, 24×24 strokes in `currentColor`.

**Herdr**: `spaces`, `panes`, `terminals`, `agents`, `machines`, `focused`, `shared` / `setShared`, `run`,
`exec`, `notify`, `nextCommand`, `props`, `checking`, `window`, `theme`, `home`.

**Other mods**: `tabs-graph` draws the house; `spaces-tree` dims asleep spaces and reads
`place` from `space-home.spaces` for their git. `claude-mods/resume-chats` labels the
terminals with their chat (`claude.session`, `claude.cwd`); without it Home still lists chats
but can't say which are open.

## Watch out

- Read props with `props()` from `"herdr"`: `init`'s first argument doesn't carry a pane's
  props.
- Guard the keeper with `checking()`: `herdr-app check` runs `init` for real.
- Settled is this screen's (`view.json`); another Herdr client sees Home as a plain tab until
  its own keeper settles it.
- The new tab from a click on `+` starts at `place` too only through `new-menu-here`, the
  tab bar's copy of Herdr's menu, which reads `space-home.spaces`. Herdr's own `new-menu`
  starts it where Herdr chooses: the focused terminal's folder, and with a mod focused the
  folder the space was made in.
- Cmd-T and Cmd-Shift-T go through the keeper only in the `main-graph` layout: the keeper's
  block is in its status row, and a mod command reaches shown copies only. Another layout needs
  the keeper's block and the two keys in its own section.
- Claude Code cuts very long folder names and adds a hash to the project folder's name; chats
  of such a folder aren't found.

## Done when

- `herdr-app check mods/space-home` passes.
- Every space has a Home tab, first and settled, its pane header reading "Home", and the tab
  bar shows a house before the tabs.
- Closing every other tab of a space leaves it in the sidebar, dimmed when not shown, with the
  name it had, on its Home; a new terminal from Home starts where its first terminal was, and
  the space's name follows that terminal again.
- With the Git Graph alone in its tab and no terminal left in the space, Cmd-T opens a terminal
  where the space's terminals were, not in the folder the space was made in, and the space keeps
  its name. With a terminal focused, Cmd-T opens one in that terminal's folder.
- Home lists the folder's chats with their titles; one open in a terminal has "open" and a
  click goes to it; another opens in a new tab with `claude --resume <id>` in its folder.
- Put to sleep closes the other tabs, asking once more when an agent is busy.
- Closing Home when it is the only tab asks, then closes the space.
