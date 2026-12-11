# Docker

A Docker panel in the right drawer. It lists this computer's containers grouped by compose
project, with the shown space's project first. Each container shows its state as a coloured dot,
its published ports, its memory, and buttons to start, stop, restart or open a shell. A click on
a container shows its logs under the list. A compose project can be split into named groups,
such as a "Core" the others need and a "Shop", set per space in `projects.json`. Starting
anything else brings the core group up first. A hammer button rebuilds with
`docker compose up --build` in a tab behind the shown one, and the group's header follows the
build. A second copy, invisible, sits in the status bar and keeps a health summary up to date
for the Docker button on the rail.

![Docker](preview.png)

## What you see

The panel fills the drawer's Docker block (the rail mod opens the drawer 368 px wide by
default). Background `chrome`, text `foreground` at 13 px in the UI font. Top to bottom:

1. **Header**, 42 px, 14 px side padding, a 1 px `border` line below. "Docker" in semibold.
   Once containers are listed, a small outlined badge "3 of 7 containers running" (10 px,
   `muted`, 1 px `border` outline, radius 4). On the right, "1.2 GB in use" (11 px, `muted`)
   when running containers use memory. When grouped projects are on screen, one more icon
   button: collapse ("Collapse all groups"), or expand ("Expand all groups") when every group
   is folded.
2. **The list**, scrolling, 6 px padding, with an overlay vertical scrollbar. For each compose
   project:
   - A **project header**, 30 px, 11.5 px `muted`: the project's name in semibold ("Other
     containers" for containers compose didn't make), a count pill "2/5" (running of all,
     10.5 px, `raised` background, radius 8), then its buttons on the right.
   - Without groups, one row per container, sorted by service name.
   - With groups, a **group header** per group, 28 px, 12 px, radius 6, `hover` background on
     hover: a 12 px chevron (`dim`; right folded, down open), a 6 px dot in the group's worst
     state colour, the group's name in semibold `foreground`, the count pill, the memory its
     running containers use (10.5 px `dim`), then its buttons. Its containers follow,
     indented 12 px. Core groups come first, then the rest in the file's order, then "Other"
     for containers no group lists (only when there are some). A core group's name has the
     tooltip "Shared by the other groups: starting any of them starts these first".
   - A **container row**, 40 px, radius 7, `hover` on hover, `selected` while its logs show:
     an 8 px state dot; the service name (`foreground` when running, `muted` otherwise) and
     each published TCP host port as a small chip ":5432" (11 px `accent`, radius 4); a second
     line in 11 px `dim`. For a running container it reads "healthy · 120 MB · Up 3 hours"
     (health, memory, then Docker's status without its parenthesis). For a stopped one it is
     Docker's status as written ("Exited (0) 2 hours ago"). Then its buttons.
3. **Logs**, only while a container is selected. The list shrinks to its content's height
   (at least 60 px) with a line below it, and the logs fill the rest. A 32 px bar (11.5 px):
   "Logs" in `muted`, the service name in semibold, a "Follow in a tab" link (`accent`) and a
   "×" (`dim`). Below it, the last 500 lines in the terminal font (`settings().font_family`,
   else JetBrains Mono) at the terminal size minus 1 (12 px when unset), each row 1.7 times
   the size. Lines don't wrap: the area scrolls sideways to the longest line, and a line over
   2000 characters is cut with " …". "Loading logs…" or "No logs yet" while empty.
4. **Footer notes**, each a line of 11.5 px with a line above: a `projects.json` error in
   `ansi3`, and the last failed action's message in `ansi1`.

State colours, for dots: `ansi1` (red) failing, meaning running but unhealthy, dead, or exited
with a code other than 0, 137 or 143; `ansi3` (amber) starting, meaning the health check is
starting, or restarting, or paused; `ansi2` (green) running; `dim` stopped.

**Buttons** are 24 px squares, radius 5, with a 13 px icon in `muted`. Hover gives `selected`
and `foreground`, a press `border`. Each has a tooltip:

- Project header: hammer "Update all: create what's missing, rebuild and recreate what changed
  (docker compose up --build, in a tab behind this one)" (compose projects only); play
  "Start all" when something is stopped; restart "Restart all running" and stop "Stop all"
  when something runs.
- Group header: hammer "Update: create what's missing, …", ending ", with what's stopped of
  the core group" when it would bring those too; play, restart and stop as above. A core
  group's stop reads "Stop all (the other groups need these)".
- Container row: when running, terminal "Open a shell in a new tab", restart "Restart", stop
  "Stop"; when stopped, play "Start".
- A start button names the core group it starts first while that group is down:
  "Start all (Core first)", "Start (Core first)".

**Status pills** sit in a header or row, before the buttons: 22 px, 11 px text, `raised`
background, radius 6, with an 11 px icon.

- While an action runs, the buttons are hidden and the pill reads "Starting… 12 s",
  "Stopping… 3 s" or "Restarting… 5 s" with a spinner, in `muted`. It reads "Starting Core
  first… 12 s" while the core is what it waits on. Seconds count up, "1:05" past a minute.
- "Opening build…" with a spinner while the Update tab is being made.
- "Building 12 s" in `ansi3` with a spinner while the Update tab's build runs. The buttons
  stay hidden.
- For 4 s after an action: a check and "Started", "Stopped" or "Restarted" in `ansi2`, or an ×
  and "Failed" in `ansi1` (tooltip: the error).
- After a build, while its tab is open: a check and "Built" (`ansi2`), or an × and "Build
  failed" (`ansi1`, tooltip "The build exited 1: click to see why"), beside the buttons.
- The build pills are clickable: they select the build's tab.

**Empty states**, centred: the 26 px Docker icon in `muted`, a 14 px semibold title and a
12 px `muted` line at most 280 px wide.

- "Reading containers…"
- "Docker isn't available": "The docker command wasn't found on your PATH."
- "Docker isn't answering": "docker ps took over 15 s: Docker Desktop may be starting, or short
  of memory. It's asked again in a moment." When `docker ps` runs out of its 15 s (it used to
  read as "isn't available"); `docker.health` is cleared, so the rail's dot doesn't keep an old
  colour.
- "Docker isn't running": "Start Docker Desktop and your containers show here." On macOS, a
  "Start Docker Desktop" button (28 px, radius 7, `solid` with `solid_foreground` text).
- "Can't read containers", with Docker's error text.
- "No containers": "Containers you start show here."

The status-bar copy draws nothing.

## How it behaves

- **Reading.** While the panel is on screen it runs `docker ps -a` every 3 s, `docker stats
  --no-stream` every 10 s (only when something runs), and the selected container's logs every
  2 s. All of it runs five times slower while the window is in the background, and stops
  while the window can't be seen (`window().visible` false), catching up when it can. Off
  screen (the drawer closed, or another tool picked) the panel reads nothing.
- **Health for the rail.** The status-bar copy reads `docker ps -a` only while the panel is
  off screen: every 30 s, every 90 s with the window in the background, never while the
  window is hidden, and at once when it shows again. Both copies publish shared
  `docker.health`, written only when it changes. For each compose project it holds
  `{ state, up, total }`. `state` is the worst state among the groups in use (a group with at
  least one running container). A project without groups counts as one group, and nothing in
  use reads `stopped`. The rail draws it as a dot on its Docker button and the tooltip
  "Docker: 2 of 5 containers running".
- **Order.** The shown space's compose project first, then the other projects A to Z, then
  containers compose didn't make.
- **Folding.** A click on a group header folds or opens it. Folds are kept in shared
  `docker.folded` (a list of `"<project>/<group>"`), so they survive restarts. The header's
  fold-all button folds every group on screen, or opens them all when all are folded; groups
  of projects not on screen keep theirs.
- **Logs.** A click on a row shows its logs; a second click, or "×", closes them. They follow
  the end while you're at the bottom, and stay put while you scroll back. A container that
  disappears closes its logs. "Follow in a tab" opens a tab "<service> logs" running
  `docker logs -f --tail 200 <name>`.
- **Ports.** A click on a port chip opens `http://localhost:<port>` in the browser.
- **Shell.** Opens a tab "<service> shell" running `docker exec -it <name> sh -c "command -v
  bash >/dev/null 2>&1 && exec bash || exec sh"`.
- **Start.** A compose container starts through `docker compose -p <project> -f <file>… up -d
  --no-build --no-recreate <services>` in the project's folder. So compose's depends_on order
  and health conditions hold, and containers are reused as they were created. A container
  whose service the compose file no longer defines (checked with `docker compose … --profile
  '*' config --services`), or one compose didn't make, gets `docker start <ids>`.
- **Core first.** When the project has a core group, the thing started holds no core
  container, and some core containers are stopped or still starting, those come up first
  with `--wait --wait-timeout 90`. The rest starts only once they are running and healthy. If
  the core fails, the footer says "Core isn't up, so the rest wasn't started." and the reason.
  Starting the core group itself waits on nothing.
- **Clicks while busy.** Containers an action is already working on are skipped. Core
  containers another click is still starting are waited on, so a second start can't run
  ahead of the first one's core.
- **Stop and restart** run `docker stop` or `docker restart` on the containers' ids.
- **After any action** the outcome pill shows for 4 s and the list and memory are read again
  at once. A compose error keeps its last three lines, with colour codes removed.
- **Update** (hammer) opens a tab named "<project> update" or "<group> update" behind the
  shown one, in the compose project's folder. It runs `docker compose -p … -f … up -d --build
  -V [services]` through a small shell script. The script sets the terminal title to "docker
  update: running", then "docker update: done" or "docker update: failed <code>". It prints
  "Done." or "Failed (exit N).", then waits for Enter before the tab closes. The header reads
  that title to show Building, Built or Build failed. A group's Update passes the services of
  the group that the compose file knows. For a group that isn't core, it puts the core
  services that aren't running in front. Errors go to the footer: "No container of <project>
  says where its compose file is." and "The compose file has none of <group>'s services."
- **`projects.json`** is read with every list read and parsed only when its text changes. A
  broken file keeps the groups it last had and shows its error in the footer.

## Built from

- **Layout** (`layouts/main-graph.json`):
  - `drawer-docker`: a block `{ "mod": "docker" }` with no props. It is one of five blocks in
    the `drawer` column (with Files, Changes, Calendar and Reminders) between the terminals
    and the 44 px `rail` block. The rail mod sizes it: `weight: 1` while Docker is picked,
    `px: 0` otherwise. The whole `drawer` column is `px: 0` while closed.
  - `status-docker`: a block `{ "mod": "docker", "props": { "view": "health" } }` at `px: 0`
    in the 28 px `status` row.
- **`mod.json`**: `{ "place": "none" }`. No palette entries; the rail has "Show Docker".
- **`main.js`**: one View for both copies. `props().view === "health"` picks the status-bar
  copy, which runs a 5 s timer and renders an empty `div()`. The panel runs a 1 s timer. It
  decides whether it is on screen by walking `layout()`: the block with `mod: "docker"` and
  no `view` is on screen unless it or an ancestor is `hidden` or `px: 0`, and in a stack only
  the active child counts.
- **`herdr`**: `exec`, `readTextFile` (`appHome()/projects.json`), `layout`, `panes` (the
  Update tabs' titles), `spaces` (tabs by name, the active space), `shared` and `setShared`
  (`docker.health`, `docker.folded`, and it reads `project.spaces`), `theme`, `settings`
  (`font_family`, `font_size`), `window` (`active`, `visible`, `platform`). Commands:
  `tab.new {name, folder?, argv, focus?}` and `tab.select {id}`.
- **gpui-kit**: `v_virtual_list` with a `VirtualListScrollHandle` for the logs
  (`scroll_to_bottom`, and `offset`, `viewport_size`, `content_size` to tell whether you're
  at the end), `Scrollbar.vertical`, `svg(...).spin(900)` for the spinner,
  `cx.timer.every` and `cx.timer.after`.
- **`docker ps -a --format`**: tab-separated `{{.ID}}`, `{{.Names}}`, `{{.State}}`,
  `{{.Status}}`, `{{.Ports}}`, and the labels `com.docker.compose.project`,
  `com.docker.compose.service`, then `{{.Image}}`, then the labels
  `com.docker.compose.project.working_dir` and `com.docker.compose.project.config_files`.
  Health comes from the status text ("(healthy)", "(unhealthy)", "health: starting"), the
  exit code from "Exited (N)", and ports from `:HOST->PORT/tcp`. The compose command for a
  container is `compose -p <project> -f <each config file>`, run in its working dir.
- **`docker stats --no-stream --format "{{.ID}}\t{{.MemUsage}}"`**: the part before "/" (B,
  kB, MB, GB, KiB, MiB, GiB, TiB). Sizes show as "120 MB" under 1 GiB and "1.2 GB" above.
- **Logs**: `sh -c 'docker logs --tail "$2" "$1" 2>&1'` with 500 lines; ANSI escapes and
  carriage returns are removed.
- **Programs**: `docker` with the compose plugin, `sh`, and `open` (macOS), `explorer`
  (Windows) or `xdg-open` (Linux) for ports. "Start Docker Desktop" runs `open -a Docker`.
- **Works with**: the `project` mod, which publishes `project.spaces`
  (`{ "<space name>": { "compose": "<compose project>" | null } }`); the `rail` mod, which
  opens the drawer on Docker, offers the button only in a space whose project names a compose
  project, and draws `docker.health`; and Herdr's shipped `workspace-chrome`, whose
  `mods/workspace-chrome/spinner.svg` is the spinner.
- **`projects.json`**, in Herdr's home, written by the person and not part of the mod. It is
  keyed by space name; Docker reads only each project's `docker`:

  ```json
  {
    "my-app": {
      "docker": {
        "compose": "my-app",
        "groups": [
          { "name": "Core", "core": true, "services": ["db", "cache"] },
          { "name": "Shop", "services": ["api", "web"] }
        ]
      }
    }
  }
  ```

  `compose` is the compose project name (its `com.docker.compose.project` label). Each group
  needs a `name` and a list of compose service names in `services`; `core: true` marks a
  core group. A container goes in the first group that lists its service, in the order the
  services are listed. Groups are keyed by compose project, not by space. `compose` alone,
  without `groups`, still puts that project first and gives the space a Docker button.
- **Art**: `docker.svg` (also the rail's Docker button), `chevron-down.svg`,
  `chevron-right.svg`, `collapse.svg`, `expand.svg`, `hammer.svg`, `play.svg`,
  `restart.svg`, `stop.svg`, `terminal.svg`, `check.svg` and `x.svg`. They are 24×24 stroke
  icons drawn after Lucide (ISC, `LICENSES/Lucide-ISC.txt`) and drawn with `svg()`, so they
  take the text colour.
- **Keys**: none.

## Watch out

- Never hide the drawer's blocks with `hidden: true`: Herdr starts a copy only once it shows.
  They stay in the layout at 0 px. The panel's own check counts 0 px as off screen, so it
  stops reading Docker while you can't see it.
- Each `docker ps` starts a process of 25 to 40 MB. Keep the off-screen copy slow and quiet
  while the window is hidden.
- Write `docker.health` only when it changes: every `setShared` redraws every mod.
- Never start a compose container with a bare `docker start`, or its depends_on order and
  health conditions are skipped.
- Update needs one existing container of the project: the compose files and folder come from
  its labels. A project with no containers at all isn't listed. A configured group with no
  containers still shows, so Update can create them, as long as another group has one.
- A crashed container turns the rail's dot red only while its group is in use. An old crash
  in a group nobody started since would otherwise keep it red for days.
- The build's state lives only in the Update tab's terminal title and its tab name. A
  finished build's pill stays until that tab is closed.
- While logs show, the list is capped at its own height, which the mod adds up: 12 px, plus
  30 per project, 28 per group and 40 per row. The logs' virtual list needs that definite
  height left over, or it draws nothing.
- "Docker isn't running" is told from other errors by the error text: `cannot connect`,
  `daemon` or `docker.sock`.
- Time limits: `docker ps` 15 s, `docker stats` 20 s, logs 15 s, `config --services` 30 s,
  start, stop and restart 180 s, and a core start 90 s of waiting plus 90 s.
- It reads the Docker on this computer only, whichever machine the space is on.
- It assumes `docker` with the compose plugin on the PATH, and the `project` and `rail` mods.
  Without `project`, the shown space's project isn't put first and the rail never offers
  Docker. Without `rail`, nothing opens the drawer on it.

## Done when

- `herdr-app check mods/docker` passes.
- With Docker running and a compose project up, opening the drawer on Docker lists its
  containers under the project's name, with a "running/all" pill, green dots, and memory on
  each running row.
- With a space named `my-app` and the example `projects.json`, that project is listed first,
  with Core above Shop.
- With Core stopped, Shop's play button reads "Start all (Core first)". Pressing it shows
  "Starting Core first… N s", then "Started", and both groups run.
- Stop on a running row shows "Stopping…", then "Stopped", and its dot turns `dim`.
- A click on a row shows its logs at the bottom. "Follow in a tab" opens a tab running
  `docker logs -f`, and "×" closes the logs.
- The hammer opens "<name> update" behind the shown tab. The header shows "Building N s",
  then "Built", and clicking that selects the tab.
- A port chip opens `http://localhost:<port>` in the browser.
- Breaking `projects.json` shows its error in amber at the bottom and keeps the groups.
- With Docker Desktop quit, the panel says "Docker isn't running" and offers to start it.
- With the drawer closed, the rail's Docker dot turns amber or red within about 30 s when a
  container of a running group starts or fails.
