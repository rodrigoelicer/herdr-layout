# Memory

A chip at the right end of the status bar for macOS memory. A dot shows the memory pressure
(green normal, amber warning, red critical), then "Memory 63%", then swap once it passes 1 GB.
A click on the chip opens a popup listing what uses the most memory: apps summed over their
processes, and developer tools such as test runners, dev servers and agents one by one, with
a Stop button for your own processes. A toast warns once when pressure turns critical. It is
for macOS only.

![Memory](preview.png)

## What you see

- **The chip's block**, 240 px wide, in the 28 px status bar, after the project chips.
  Background `chrome`, a 1 px `border` line along the top, 12 px side padding, text 11.8 px in
  `muted`, everything right-aligned.
- **The chip**: a 7 px round dot (`ansi2` normal, `ansi3` warning, `ansi1` critical), then
  "Memory 63%", in the dot's colour at warning and critical, else `muted`. Then " · swap 2.1
  GB" in `dim` once swap in use reaches 1 GB. On hover the text turns `foreground`. Tooltip:
  "Memory pressure: Normal. 63% of 8.0 GB in use, 1.2 GB of 2.0 GB swap. Click for what's
  using it." Nothing shows until the first reading.
- **The popup**, 440 px wide, up to 500 px tall (at least 240), opening above the chip.
  Background `background`, 13 px text.
  - Header, 14 px side padding, 12 px top and bottom, a line below: "Memory" in semibold and
    an outlined pressure badge "Normal", "Warning" or "Critical" (10.5 px, outline and text
    in the pressure colour, radius 4). Under it, "63% of 8.0 GB in use · swap 1.2 GB of 2.0
    GB" in 12 px `muted`.
  - The list, scrolling, 6 px padding, with an overlay scrollbar. Rows at least 40 px tall,
    radius 7, `hover` on hover:
    - the name, cut to fit;
    - a second line in 11 px `dim`: "running 3 h · pid 4242" for a process, "12 processes"
      for an app;
    - the size on the right, 12 px: `foreground` from 1 GB, else `muted` ("850 MB", "1.4
      GB");
    - for a process you may stop, a Stop button: 78 × 24 px, radius 6, a 1 px `border`
      outline, 11.5 px `muted`, `selected` on hover. Its tooltip is the full command line, cut
      at 300 characters.
  - Footer, 11 px `dim`, a line above: "Apps are summed over their processes. Stop is offered
    for your own processes outside apps."
  - "Reading processes…" in `dim` before the first list, or the error in `ansi1` if the first
    read fails.

## How it behaves

- **The chip** reads every 5 s, at most every 15 s while the window is in the background, and
  not while it can't be seen (`window().visible` false). It redraws only when what it shows changed.
  Pressure 1 is Normal, 2 Warning and 4 Critical. In use is 100 minus
  `kern.memorystatus_level`.
- **Critical pressure** brings a toast "Memory is critically low" / "Click to see what's using
  it." (warning, 30 s). Clicking it runs `mod.open {name: "memory"}`. It comes once per spell
  and is armed again when pressure is back to normal. It never warns at warning, where 8 GB
  Macs often sit.
- **A click on the chip** opens the list as a popup above the press, reaching left from it.
  The popup's top-left corner is at x = press x + 60 − 440 and y = press y − height − 14,
  each at least 8 px. Its height is the press's y − 22, kept between 240 and 500. A second
  click on the chip closes it, as do Esc and a click elsewhere.
- **The palette's "What's using memory"** runs `mod.open {name: "memory"}`, which opens the
  same list at 440 × 500.
- **The list** reads again every 4 s while open: the pressure, then every process's memory
  (its footprint, what Activity Monitor shows: `top -l 1 -o mem -stats pid,mem`), then each
  one's owner, age and command line (`ps -axo pid=,uid=,etime=,command=`). Apps are summed over
  all their processes, so one with many small helpers isn't undercounted; the 60 rows using the
  most are listed.
- **Grouping**, in this order:
  - "Docker (OrbStack)" for anything under `/OrbStack.app/`, and "Virtual machines (Docker
    Desktop, Colima)" for `com.apple.Virtualization.VirtualMachine`;
  - an app, named by the first `<Name>.app/` in the command's path, summed over its
    processes;
  - "macOS" for commands under `/System/`, `/usr/libexec/`, `/usr/sbin/`, `/sbin/` or
    `/Library/Apple/`, and for `kernel_task` and `launchd`;
  - anything else, one row each.
- **Naming a single process**: "Claude Code" when the program is `claude`. Then the first
  tool whose pattern is in the command line: vitest, jest, vite, Next.js, TypeScript server,
  tsc, ESLint, pytest, uvicorn, gunicorn, celery, Django (`manage.py runserver`), Playwright,
  Pyright, Ruff (`ruff server`), "MCP server" (any "mcp"). Then an interpreter with its script
  ("node server.js", "python3 main.py"; for node, python, ruby, java, bun, deno and uv). Else
  the program's name.
- Rows are sorted by size, biggest first. Ages read "N d", "N h" or "N min".
- **Stop** is offered only for a single process you own, never for one whose command
  mentions "herdr" or whose program is `hc`: they hold the terminals.
  - The first click turns the button into "Stop it?", filled `ansi1` with `background` text,
    for 4 s.
  - The second click sends `SIGTERM`; the button reads "Stopping…" and the list reads again.
  - If the process is still listed 3 s later, the button reads "Force stop" in `ansi1`. It
    asks "Force stop?" the same way, then sends `SIGKILL`.

## Built from

- **Layout** (`layouts/main-graph.json`): the block `status-memory`,
  `{ "mod": "memory", "props": { "view": "status" } }`, at `px: 240`, in the 28 px `status`
  row. The list has no block: it is an overlay of the same mod without `view`.
- **`mod.json`**:

  ```json
  {
    "place": "none",
    "overlay": { "width": 440, "height": 500 },
    "palette": [{ "title": "What's using memory", "command": "mod.open", "args": { "name": "memory" }, "words": "ram swap processes memory pressure" }]
  }
  ```

- **`main.js`**: one View. `props().view === "status"` is the chip; anything else is the list.
  The chip opens the popup with `openOverlay({ mod: "memory", kind: "popup", width: 440,
  height, props: { height }, at })`. The open popup's overlay id is kept on
  `globalThis[Symbol.for("herdr.memoryPopup.v1")]` as `{ id, closedAt }`. The list's copy sets
  `id` in `init` and clears it in `close()`, stamping `closedAt`.
- **`herdr`**: `exec`, `theme`, `window` (`active`), `props`, `openOverlay`, `closeOverlay`,
  `notify` (with `action`), `checking`. Elements: `on_mouse_down` for the press's position,
  `on_click`, `Scrollbar.vertical`, `cx.timer.after` for the 4 s "Stop it?".
- **Programs** (all in macOS):
  - `sysctl -n kern.memorystatus_vm_pressure_level kern.memorystatus_level hw.memsize
    vm.swapusage`. Swap comes from `vm.swapusage`'s "used = …M" and "total = …M".
  - `top -l 1 -o mem -stats pid,mem` (every process). Lines are read as a pid and a size with a `B`,
    `K`, `M` or `G` unit, maybe followed by `+` or `-`.
  - `ps -axo pid=,uid=,etime=,command=`, kept for the pids top listed. Ages come from `etime`
    (`[[dd-]hh:]mm:ss`).
  - `id -u`, to know which processes are yours.
  - `kill -TERM <pid>`, and `kill -KILL <pid>`.
- **Art**: `memory.svg` (a memory-stick icon drawn after Lucide, ISC, `LICENSES/Lucide-ISC.txt`)
  ships in the folder, but the code doesn't draw it.
- **Keys**: none.

## Watch out

- It is macOS only and doesn't check the platform: the `sysctl` keys and `top`'s flags are
  macOS's.
- A popup opens with its top-left corner at `at`. Placed at the pointer, it would hang below
  the window from the status bar, so it opens above the press. A click carries no position:
  take it from the `on_mouse_down` before it (window pixels).
- A press on the chip is also a press outside the open popup, which closes it, maybe before
  the chip hears the click. So the chip remembers when the popup closed. A press within
  200 ms of that, or while it is open, means close, not open again.
- A popup is as tall as its content, and the list fills what is left, which would be
  nothing. Give the list's root the height the popup was opened with (`props().height`, 500
  from the palette).
- Warn only at critical: 8 GB Macs sit at warning often.
- Never offer to stop Herdr's own processes or `hc`: they hold every terminal.
- Under `herdr-app check` (`checking()`), it reads nothing and starts no timer.

## Done when

- `herdr-app check mods/memory` passes.
- Within 5 s the status bar shows a dot and "Memory N%", and the tooltip's pressure matches
  Activity Monitor's.
- With 1 GB or more of swap in use, the chip adds "· swap N GB".
- A click on the chip opens the list above it; a second click closes it.
- The palette's "What's using memory" opens the same list.
- The list shows apps summed with "N processes", "macOS" as one row, and a dev server or test
  runner on its own row, with its age, pid and a Stop button.
- Stop, then "Stop it?", ends a process that honours `SIGTERM`, and its row goes. A process
  that ignores it offers "Force stop" after 3 s.
- Apps, macOS, Herdr, `hc` and other users' processes have no Stop button.
