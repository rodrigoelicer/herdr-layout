# New Menu Here

The menu of the tab bar's `+`: Herdr's own (Terminal, the agents to start, New space, New
worktree, Open worktree), whose new tabs start where the space is. Herdr's starts a new tab in
the focused terminal's folder; with a mod focused instead (the Git Graph alone in its tab, an
editor, Home) and no terminal to take a folder from, it starts it in the folder the space was
made in: the home folder for a space made from the sidebar. This one starts it where the space's
terminals are, or were before the last one closed.

## What you see

Herdr's menu, unchanged: a popup 250 wide on `popover` with Terminal and its shortcut, "Start an
agent" and one row per agent (1…9 start them), a line, then New space, New worktree… and Open
worktree….

## How it behaves

- **A terminal focused** (`focused().terminal`, or the focused pane of the shown tab is a
  terminal): as Herdr's. Terminal is `tab.new {space}` and an agent `tab.new {space, argv}`, so
  Herdr starts it in that terminal's folder.
- **A mod focused**: the same with `folder`: the space's `place` in shared `space-home.spaces`
  (where its first terminal is, or was; kept by `space-home`'s keeper), else the space's own
  `folder`.
- **New worktree / Open worktree** get `folder` from the focused pane's folder as in Herdr's,
  and with a mod focused the same `place`.
- New space and the agent list are Herdr's.

## Built from

A copy of Herdr's shipped `new-menu` mod
(`herdr-app do mod.clone '{"name":"new-menu","as":"new-menu-here"}'`, Apache-2.0,
`LICENSES/Apache-2.0.txt`), with `folderFor(space)`: null while a terminal has the keyboard,
else the place above. `at(space)` turns it into `{folder}` (or `{}`) for the two `tab.new`.

**Opened by** `tabs-graph`'s `+` button: `openOverlay({ mod: "new-menu-here", kind: "popup",
width: 250, height: 512 })`.

**Mod files** (`mods/new-menu-here/`): `mod.json` (`{"place": "none"}` plus the `cloned_from`
the clone writes) and `main.js`.

**Herdr functions:** Herdr's (`theme`, `spaces`, `panes`, `knownAgents`, `run`, `openOverlay`,
`closeOverlay`, `props`, `window`, `keys`, `shared`, `setShared`) and `focused`.

**Works with `space-home`** (optional): without its records, a mod-focused new tab starts in
the space's own folder, as Herdr's does.

## Watch out

- It's a copy: when Herdr changes its shipped `new-menu`, this one doesn't follow. Compare
  `mods/new-menu/main.js` with this one after an update (the `cloned_from` version says which
  release it came from).
- Only the tab bar's `+` opens it. Cmd-T and Cmd-Shift-T outside Home go through `space-home`'s
  keeper (`keys.json`, `layout:main-graph`), which picks the folder the same way.

## Done when

- `herdr-app check mods/new-menu-here` passes.
- With the Git Graph alone in its tab and no terminal left in the space, `+` → Terminal opens a
  terminal where the space's terminals were, not in the folder the space was made in.
- With a terminal focused, `+` → Terminal opens one in that terminal's folder.
