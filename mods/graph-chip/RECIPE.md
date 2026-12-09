# Git Graph Chip

A "Git Graph" chip in the status bar at the bottom of the window. A click on it, Cmd-G, or
"Toggle Git Graph" in the command palette opens the Git Graph in a pane to the right of the
focused terminal, in the shown tab, and hands it the keyboard, so the arrow keys move through
commits at once. The same again closes that pane and gives the keyboard back to the terminal.
The chip is bright while the shown tab has the graph and dim while it doesn't. It is the switch
for the `git-graph` mod; it draws nothing of the graph itself.

![Git Graph Chip](preview.png)

## What you see

- One block in the status bar's row (28px high), 100px wide, between the workspace status on
  its left and the project chips on its right.
- The block is a bar on `theme.chrome` with a 1px `border` line along its top, 10px padding
  each side, its content against the right edge.
- The chip: the graph icon (`mods/git-graph/icons/graph.svg`, 13px, tinted) and the words
  "Git Graph", 11.8 text, 5px apart. `muted` while the shown tab has no graph, `foreground`
  while it has one (beside the terminals, or a tab that is the graph alone); `foreground` on
  hover either way.

## How it behaves

- **No graph in the shown tab:** a click, Cmd-G or the palette entry splits the focused pane
  to the right with a `git-graph` pane (Herdr's usual split, half and half), then, 150 ms
  later, tells the graph to take the keyboard. ↑ and ↓ then move through the commits without
  clicking first. Tooltip: "Open Git Graph (Cmd-G)".
- **Graph beside the terminals:** the same closes that pane and gives the keyboard back to the
  terminal pane it was split from (or the tab's first terminal if that one is gone). Tooltip:
  "Close Git Graph (Cmd-G)". The pane header's × closes it too.
- **A tab that is the graph alone** (the graph's Move to a tab button made it): the chip stays
  bright, its pointer is the arrow, its tooltip reads "Git Graph is open in this tab", and
  click, Cmd-G and the palette do nothing. Closing that tab is how it goes away. In any other
  tab the chip works as above.
- Each tab has its own: opening the graph in one tab doesn't add it to another, and the chip
  follows the shown tab live.

## Built from

**Layout** (`layouts/main-graph.json`). One block:

```
status (row, 28px)
├─ status-main    { "mod": "workspace-status" }
├─ status-graph   { "mod": "graph-chip" }, size { "px": 100 }
└─ … the project, memory and other status chips
```

The graph has no block of its own: it lives in the tab, as a pane.

**`mod.json`**:

```json
{
  "place": "none",
  "palette": [{ "title": "Toggle Git Graph", "command": "graph-chip.toggle",
                "words": "git graph history commits log branches" }]
}
```

**`main.js`**, one View:
- `graphHere()`: the panes of `focused().tab` (`panes()`); the one with `mod === "git-graph"`,
  and whether every pane there is the graph (`alone`).
- `init`: returns at once under `checking()`; otherwise loops on `nextCommand()` and runs
  `toggle` on `"toggle"`.
- `toggle`: `alone`: nothing. A graph pane: `run("git-graph.hide")`. None:
  `run("pane.split", { direction: "right", pane: <focused pane>, mod: "git-graph",
  props: { beside: <focused pane> } })` (without `pane` and with `beside: true` if no pane has
  focus), then `cx.timer.after(150, …)` and `run("git-graph.focus")`.
- `render`: the bar and the chip, from `theme()`, `focused()` and `panes()`; a click runs
  `toggle`.

**Herdr functions:** `run`, `theme`, `nextCommand`, `checking`, `panes`, `focused`; gpui-kit
`View`, `div`, `svg`; gpui-base `h_flex`. No programs, no files, no network.

**Works with `git-graph`** (required). The pair splits the work:
- The chip only opens the pane and asks for focus. The graph decides what focus means: a pane
  beside the terminals takes the keyboard only while its tab is shown.
- To close, the chip sends `git-graph.hide` instead of closing the pane itself. The graph's
  `hide()` runs `pane.close` on its own pane and `pane.focus` on the pane in its `beside` prop,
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
- Likewise `git-graph.focus` and `git-graph.hide` reach only shown copies of the graph. A new
  pane starts its graph copy on its next frames: send `focus` right after `pane.split` and
  nobody hears it. The 150 ms wait is what makes the keyboard land.
- The split is of the focused pane. In a tab already split in two, the graph goes to the right
  of the focused one only.
- The key sits under `layout:main-graph`. A layout with another name needs the key in its own
  section (or in `global`).
- Assumes the `git-graph` mod is installed under that name: the icon path, the split and both
  commands name it.

## Done when

- `herdr-app check` passes on the folder.
- In the `main-graph` layout the status bar shows "Git Graph" with the graph icon, dim.
- Cmd-G opens a pane to the right of the focused terminal with the history of its repository,
  the chip turns bright, and ↓ moves the selection without a click first.
- Cmd-G again closes the pane, the chip dims, and typing goes to the terminal.
- A click on the chip and "Toggle Git Graph" in the palette do the same as Cmd-G.
- Switching to another tab dims the chip; Cmd-G there opens a graph in that tab.
- After the graph's Move to a tab, that tab shows the chip bright with the tooltip "Git Graph
  is open in this tab" and Cmd-G does nothing there.
