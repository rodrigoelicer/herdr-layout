# Project

Two chips at the right of the status bar for the shown space's project. "JWT" copies a fresh
token to the clipboard by running the project's own command. The second chip opens an agent
in a new tab with the project's task as its first message, such as a Claude Code skill. Which
space has which project comes from a `projects.json` file the person writes, keyed by space
name. A space without a project shows no chips. The mod also tells the rail and the Docker
panel which compose project belongs to each space.

![Project](preview.png)

## What you see

- One block in the 28 px status bar, between the Git Graph chip and the memory chip. The mod
  sizes it to its chips plus 12 px, and to 0 px when the space has none.
- Background `chrome`, a 1 px `border` line along the top, 6 px side padding, chips
  right-aligned and 2 px apart, text 11.8 px in the UI font.
- Each chip is 20 px tall, 6 px side padding, radius 5: a 12 px icon and its label 5 px
  apart, in `muted`. Hover gives a `hover` background and `foreground` text; a press gives
  `border`.
  - **JWT**: a key icon and "JWT". It reads "Copying…" while the command runs, then shows a
    check and "Copied" in `ansi2` for 2 s. Tooltip: "Copy a JWT: runs just local token in
    <folder>", with the command and folder from the file (`~` expanded).
  - **Task**: a sparkles icon and the task's label ("Update"). Tooltip: "Weekly update: opens
    a tab running claude on "/weekly-update" in <folder>".
- Either chip shows only when its part of the project is complete.

## How it behaves

- Reads `projects.json` from Herdr's home at start, every 10 s (not while the window can't be
  seen, `window().visible` false), and again before every click or palette command, so an edit
  counts at once. It redraws only when the file changed. Switching spaces swaps the chips at once.
- **Copy JWT** (the chip, or the palette's "Copy JWT", `project.jwt`): runs `jwt.command` as
  given, with no shell, in `jwt.dir`, for at most 30 s.
  - Its standard output, trimmed, is the token. It goes to the clipboard and a toast says "JWT
    copied" (success, 4 s). The toast's body is what the command wrote on standard error,
    which can say whose token it is. Lines starting "error: recipe" (`just`'s own) are left
    out.
  - A non-zero exit or an empty output shows "JWT not copied" (error) with the standard error
    text, or "<command> exited <code>".
  - A click while one runs does nothing.
  - In a space with no JWT command: a warning toast "No JWT command for <space>: add one to
    projects.json in <Herdr's home>."
- **Run project task** (the chip, or the palette's "Run project task", `project.task`): opens
  a new tab in the shown space with `tab.new {name, folder, argv, task}`: the agent in
  `argv` starts in `dir` with `task` as its first message, in a tab named `name`. The new tab
  takes focus. In a space with no task: a warning toast "No task for <space>: …". If the tab
  can't open, an error toast "<name> not started". One run per press: a double-click's second
  click (`click_count` 2) and a second press within 2 s do nothing, and while an agent in a tab
  named `name` in the shown space is working or blocked, that tab is shown instead, with an info
  toast "<name> is still running".
- **A broken file** (invalid JSON, or not an object at the top) shows a warning toast
  "Projects" with "projects.json: <reason>", once per distinct error. The projects last read
  stay.
- **For other mods** it publishes shared `project.spaces`:
  `{ "<space name>": { "compose": "<compose project>" | null } }`, written only when it
  changes. The rail offers its Docker button in a space whose `compose` is set, and the
  Docker panel lists that compose project first.

## Built from

- **Layout** (`layouts/main-graph.json`): the block `status-project`,
  `{ "mod": "project" }`, starting at `px: 120`, in the `status` row (28 px tall). That row
  holds `status-main` (Herdr's `workspace-status`, filling the rest), `status-graph` (100
  px), `status-project`, `status-memory` (240 px), then zero-width blocks for other mods.
- **`mod.json`**: `"place": "none"` and two palette entries:
  `{ "title": "Copy JWT", "command": "project.jwt", "words": "token access bearer clipboard
  project" }` and `{ "title": "Run project task", "command": "project.task", "words": "claude
  agent prompt task …" }`.
- **`main.js`**: one View. `init` reads the file, starts a 10 s timer and a `nextCommand()`
  loop that answers `jwt` and `task`. `render` reads the active space from `spaces()` and
  draws its chips. The chips' row reports its width with `on_size_change`. The mod then calls
  `layout.resize {id: "status-project", px: width + 12}` (0 without chips), only when that
  differs by more than 1 px from the block's size in `layout()`.
- **`herdr`**: `readTextFile`, `appHome`, `home` (expands a leading `~`), `exec`, `notify`,
  `nextCommand`, `checking`, `spaces`, `layout`, `shared`, `setShared`, `theme`, and `run`
  with `tab.new` and `layout.resize`. The clipboard is `cx.write_to_clipboard(text)`.
- **Programs**: whatever the person's `jwt.command` names (the example uses `just`) and the
  task's agent (`claude` by default).
- **`projects.json`**, in Herdr's home (`~/.config/herdr-app`), written by the person and not
  part of the mod. It is an object keyed by space name, as the sidebar shows it:

  ```json
  {
    "my-app": {
      "jwt": { "dir": "~/code/my-app", "command": ["just", "local", "token"] },
      "task": { "label": "Update", "name": "Weekly update", "dir": "~/code/my-app", "task": "/weekly-update" },
      "docker": {
        "compose": "my-app",
        "groups": [{ "name": "Core", "core": true, "services": ["db"] }]
      }
    }
  }
  ```

  - `jwt.dir` (a string; `~` means home) and `jwt.command` (a non-empty list of non-empty
    strings) are both needed for the JWT chip.
  - `task.dir` and `task.task` (the agent's first message) are needed for the task chip.
    `task.argv` picks the agent and defaults to `["claude"]`. `task.name` (the tab's name)
    defaults to the task text, and `task.label` (the chip's text) to the name.
  - `docker.compose` names the space's compose project. `docker.groups` is read by the Docker
    mod, not this one.
  - Every part is optional. A part that is missing or malformed is dropped without a word;
    only invalid JSON, or a top level that isn't an object, is reported.
- **Works with**: the `rail` mod and the `docker` mod, through `project.spaces`.
- **Art**: `key.svg`, `sparkles.svg` and `check.svg`, 24×24 stroke icons drawn after Lucide
  (ISC, `LICENSES/Lucide-ISC.txt`), drawn with `svg()` so they take the text colour.
- **Keys**: none. The palette entries are the way in besides the chips; a key in `keys.json`
  could run `project.jwt` or `project.task`.

## Watch out

- Keep the block in the layout at 0 px, never `hidden`. A hidden copy never starts, so the
  palette commands would reach nothing and `project.spaces` would never be published (the
  rail would lose its Docker button).
- The block's id `status-project` is written in the code. Rename both together.
- Resize only on a real change. Every `layout.resize` is saved into the layout file and
  redraws the window.
- The chips' row is `flex_none`, so it keeps its natural width, and reports it, while the
  block around it is still 0 px wide.
- Projects are keyed by the space's name. Renaming a space loses its project until the file
  follows. A space nobody named is called after its repo or folder.
- The command runs without a shell. For a pipe, write `["sh", "-c", "…"]`.
- The token goes only to the clipboard: never into a toast, a log or the screen.
- `projects.json` holds the person's own project names and commands. It belongs outside any
  shared repo (this setup's `.gitignore` leaves it out).
- Under `herdr-app check` (`checking()`), it reads nothing and starts no timer or loop.

## Done when

- `herdr-app check mods/project` passes.
- Without a `projects.json`, the status bar shows no chips and the block is 0 px wide.
- With the example file and a space named `my-app`, that space shows "JWT" and "Update"; other
  spaces show none, and the block's width hugs the chips.
- Clicking JWT with a command that prints a token puts the token on the clipboard, shows
  "Copied" in green for 2 s and a "JWT copied" toast.
- A JWT command that fails shows "JWT not copied" with what it wrote on standard error.
- Clicking Update opens a tab "Weekly update" in `~/code/my-app`, running `claude` with
  "/weekly-update" as its first message.
- "Copy JWT" from the palette in a space with no project shows a warning naming the space.
- Breaking the JSON shows one "Projects" warning, and the chips stay as they were.
- `shared("project.spaces")` holds `{ "my-app": { "compose": "my-app" } }`, and the rail shows
  its Docker button in that space.
