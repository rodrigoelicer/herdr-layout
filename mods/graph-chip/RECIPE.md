# Git Graph Chip

A "Git Graph" chip in the status bar at the bottom of the window. A click on it, Cmd-G, or
"Toggle Git Graph" in the command palette opens the Git Graph section along the bottom of the
window and hands it the keyboard, so the arrow keys move through commits at once. The same
again hides the section and gives the keyboard back to the terminal. The chip is bright while
the graph shows and dim while it is hidden. It is the switch for the `git-graph` mod; it draws
nothing of the graph itself.

![Git Graph Chip](preview.png)

## What you see

- One block in the status bar's row (28px high), 100px wide, between the workspace status on
  its left and the project chips on its right.
- The block is a bar on `theme.chrome` with a 1px `border` line along its top, 10px padding
  each side, its content against the right edge.
- The chip: the graph icon (`mods/git-graph/icons/graph.svg`, 13px, tinted) and the words
  "Git Graph", 11.8 text, 5px apart. `muted` while the section is hidden, `foreground` while
  it shows or the graph is open in a tab; `foreground` on hover either way.
- In a layout with no `graph-section` node, the block is the empty bar.

## How it behaves

- **Hidden section:** a click, Cmd-G or the palette entry shows the `graph-section` block,
  then, 150 ms later, tells the graph to take the keyboard. ↑ and ↓ then move through the
  commits without clicking first. Tooltip: "Show Git Graph (Cmd-G)".
- **Shown section:** the same hides it and gives the keyboard back to the terminal pane that
  had it. Tooltip: "Hide Git Graph (Cmd-G)". The graph's own Hide button (the chevron in its
  header) does exactly the same.
- **Graph in a tab:** when any tab of the shown space holds a `git-graph` pane (the graph's
  Move to a tab button put it there), the chip stays bright, its pointer is the arrow, its
  tooltip reads "Git Graph is open in a tab", and click, Cmd-G and the palette do nothing.
  Closing that tab is how the graph goes away; the chip then works again.
- The chip follows the layout live: hiding the section with the graph's Hide button, or opening
  a graph tab, changes the chip at once.

## Built from

**Layout** (`layouts/main-graph.json`). Two blocks:

```
status (row, 28px)
├─ status-main    { "mod": "workspace-status" }
├─ status-graph   { "mod": "graph-chip" }, size { "px": 100 }
└─ … the project, memory and other status chips

work-split (column)
├─ work-body (the shown tab's panes)
└─ graph-section (block) { "mod": "git-graph", "props": { "hides": "graph-section" } },
   size { "px": 340 }, min 140, max 900, "hidden": true, padding 8
```

The chip takes no props. It finds the section by the id `graph-section`, written in the code
(`SECTION`). The graph in that block needs `props.hides` set to the same id: that is what gives
the graph its Hide button and makes it answer `git-graph.hide`.

**`mod.json`**:

```json
{
  "place": "none",
  "palette": [{ "title": "Toggle Git Graph", "command": "graph-chip.toggle",
                "words": "git graph history commits log branches" }]
}
```

**`main.js`**, one View:
- `init`: returns at once under `checking()`; otherwise loops on `nextCommand()` and runs
  `toggle` on `"toggle"`.
- `toggle`: finds `graph-section` in `layout()`. Does nothing when it is missing or when a
  pane with `mod === "git-graph"` sits in a tab of the active space (`spaces()`, `panes()`).
  Shown: `run("git-graph.hide")`. Hidden: `run("layout.show", { id: "graph-section" })`, then
  `cx.timer.after(150, …)` and `run("git-graph.focus")`.
- `render`: the bar and the chip, from `theme()`, `layout()`, `spaces()` and `panes()`; a
  click runs `toggle`.

**Herdr functions:** `layout`, `run`, `theme`, `nextCommand`, `checking`, `spaces`, `panes`;
gpui-kit `View`, `div`, `svg`; gpui-base `h_flex`. No programs, no files, no network.

**Works with `git-graph`** (required). The pair splits the work:
- The chip only shows the section and asks for focus. The graph decides what focus means: its
  copy in the section takes the keyboard; a copy in a tab only while its tab is shown.
- To hide, the chip sends `git-graph.hide` instead of hiding the block itself. The graph's
  `hide()` runs `layout.hide` on its `hides` id and `pane.focus` on the pane that was focused,
  so the keyboard goes back to the terminal.
- The icon is the graph mod's `icons/graph.svg`.

**Keys** (`keys.json`), in the layout's own section so Cmd-G stays free in other layouts:

```json
"layout:main-graph": { "cmd-g": "graph-chip.toggle" }
```

**Art:** none of its own.

## Watch out

- `graph-chip.toggle` reaches only a shown copy of this mod, listening with `nextCommand()`.
  Without the `status-graph` block in the layout, Cmd-G and the palette entry do nothing.
- Likewise `git-graph.focus` and `git-graph.hide` reach only shown copies of the graph. A
  section that was hidden counts as shown only from its next frames (and its graph copy starts
  then, the first time): send `focus` right after `layout.show` and nobody hears it. The
  150 ms wait is what makes the keyboard land.
- The section id is fixed in the code and must match both the layout node's id and the graph's
  `props.hides`. Rename one, rename all three.
- The key sits under `layout:main-graph`. A layout with another name needs the key in its own
  section (or in `global`).
- The section is part of the layout, not of a space. While it is open, switching to a space
  that has a graph tab makes the chip do nothing; the graph's Hide button still closes it.
- Assumes the `git-graph` mod is installed under that name: the icon path and both commands
  name it.

## Done when

- `herdr-app check` passes on the folder.
- In the `main-graph` layout the status bar shows "Git Graph" with the graph icon, dim.
- Cmd-G opens the bottom section with the history of the focused terminal's repository, the
  chip turns bright, and ↓ moves the selection without a click first.
- Cmd-G again hides the section, the chip dims, and typing goes to the terminal.
- A click on the chip and "Toggle Git Graph" in the palette do the same as Cmd-G.
- After the graph's Move to a tab, the chip stays bright with the tooltip "Git Graph is open in
  a tab" and Cmd-G does nothing; closing that tab makes Cmd-G open the section again.
