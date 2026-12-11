# herdr-layout

My mods for [Herdr](https://herdr.dev), the desktop app for terminals and coding agents,
and a few for Claude Code. Pick the ones you want: you don't need the rest of my setup.
Everything here runs on macOS.

## Adding a mod

**A Herdr mod** (`mods/<name>`): in a Claude Code session inside Herdr, ask

> Add the mod `mods/spaces-tree` from https://github.com/rodrigoelicer/herdr-layout

Each mod's folder has a `RECIPE.md`, a brief of what it does and how it's built. Herdr's agent
reads it with the files, adds the mod to your window without overwriting anything of yours,
and asks before taking a key you already use. Where a mod needs a Claude Code mod as well,
the list below says so.

**A Claude Code mod** (`claude-mods/<name>`): copy its folder into a folder of your own, say
`~/.claude/mods/`, point Claude Code at that folder once in `~/.claude/settings.json`, and
start Claude again:

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "~/.claude/mods" } }
```

## The mods

### Left sidebar

| Mod | What it does |
| --- | --- |
| `spaces-tree` | Your spaces and their agents in one list: each agent's state and for how long, its model, the sub-agents it's running, and each space's git branch. Right-click an agent to mark it read or unread, stop it, rename it, copy its `/resume` command or close it. Takes the place of Herdr's own spaces and agents lists. *Sub-agents and models need `claude-mods/background-agents`.* |
| `mcp` | The MCP servers Claude Code has in the project you're in, with whether each one connects. A click on one opens `/mcp`. |
| `claude-usage` | How much of your Claude plan's 5-hour and weekly limits you've used, and when each resets. *Needs `claude-mods/usage-feed`.* |

### Tabs

| Mod | What it does |
| --- | --- |
| `tabs-graph` | A tab bar with file icons, and a countdown to your next meeting that opens the calendar. *The meeting alert comes from `calendar`, the icons from `files-edit`.* |
| `space-home` | Every space keeps a Home tab, so closing its other tabs leaves the space asleep instead of closing it. Home shows what runs there, starts a Claude chat or a terminal, and lists the folder's recent Claude chats to pick up again. |

### Right drawer

| Mod | What it does |
| --- | --- |
| `rail` | A thin bar of icons on the right that opens one tool at a time in a drawer, with badges: changed files, Docker's state, the next meeting, reminders due. *Opens the five mods below.* |
| `files-edit` | A file tree with search, file icons and an editor that keeps your unsaved edits as drafts. Drag a file onto a terminal to type its path there, for Claude's prompt. |
| `git-changes` | Source control: stage, unstage, discard, commit and diffs. Drag a file onto a terminal to type its path there. |
| `docker` | Your containers with their memory, start, stop, restart and compose up, grouped by project. *Groups come from a `projects.json` (see its recipe).* |
| `calendar` | Today's meetings from macOS Calendar with Join buttons, and a toast with a sound before each one. *Its small helper app is built once with `mods/calendar/helper/build.sh` (Xcode's command line tools).* |
| `reminders` | Reminders you ask Claude for ("remind me on Monday to check the bill"): a toast when one is due, and Open in Claude starts the task in its folder. *Needs `claude-mods/reminders` and `jq`.* |

### Status bar, git and in the background

| Mod | What it does |
| --- | --- |
| `git-graph` | Your repository's history, as Git Graph for VS Code draws it: branches, stashes, a find bar, and a commit's details and diffs under its row. My version of [herdr-git-graph](https://github.com/rabeeh-ta/herdr-git-graph). |
| `graph-chip` | Cmd-G opens Git Graph beside the terminal you're in, and closes it again. *Needs `git-graph`.* |
| `memory` | Your Mac's memory pressure in the status bar; a click lists what's using memory, with Stop for your own processes. |
| `project` | Per-space buttons: copy a JWT from a command, or start an agent on a set task. *Needs a `projects.json` (see its recipe).* |
| `resume-chats` | After a reboot, brings back the Claude chats your tabs had open, one at a time. Nothing to see: it works in the background. *Needs `claude-mods/resume-chats`.* |

### Claude Code

These work in any terminal, with or without Herdr:

| Mod | What it does |
| --- | --- |
| `reply-contrast` | Frames each final answer and dims the text Claude writes between tool calls, so the answer stands out. |
| `copy-button` | A copy icon under each block of Claude's reply that copies its text as written, without the spaces a mouse selection picks up. The click needs Claude Code's fullscreen layout. |
| `compact-diffs` | An edit or a new file shows as one line of counts (`+12 −3`) instead of the whole diff; Ctrl+O shows it. |

And these feed the Herdr mods above: `background-agents` (for `spaces-tree`), `usage-feed`
(for `claude-usage`), `reminders` (for `reminders`) and `resume-chats` (for `resume-chats`).

---

## My own setup

The rest is for me. This repository is Herdr's home folder (`~/.config/herdr-app`) itself; its
`.gitignore` tracks only what is listed there, so Herdr's own state and built-in mods stay out.
Besides the mods it holds my layout (`layouts/main-graph.json`), theme
(`themes/atom-one-dark-cursor.json`), `keys.json` and `settings.json`.

### Setting it up on a Mac

With Herdr installed and closed:

```sh
cd ~/.config/herdr-app
git init -b main
git remote add origin https://github.com/rodrigoelicer/herdr-layout.git
git fetch origin
git checkout -f -B main origin/main   # replaces keys.json and settings.json with these
git branch upstream/git-graph origin/upstream/git-graph
```

Then build the calendar's helper (`mods/calendar/helper/build.sh`), point Claude Code at
`~/.config/herdr-app/claude-mods` (`CLAUDE_CODE_PLUGIN_DIRS`, as above), open Herdr and pick
the `main-graph` layout. `projects.json` (git ignores it) gives spaces their JWT command, task
and Docker groups; its format is in the `project` and `docker` recipes. Reminders live in
`~/.local/share/herdr-reminders/`, outside this folder, so what they say never reaches the
repository.

File icons are Material Icon Theme's, the release in `mods/files-edit/material/`. To move to
another release, run `scripts/update-file-icons.py [version]` and commit the result.

### Updating git-graph

The `upstream/git-graph` branch holds git-graph exactly as released, and `main` holds it with
my changes. To take a new release:

```sh
scripts/update-git-graph.sh v0.3.4
```

The script puts the release on `upstream/git-graph` and merges it into `main`, keeping my
changes, and stops on any conflict. If a release was copied straight over `mods/git-graph`
instead, undo that first (`git restore --staged --worktree mods/git-graph && git clean -fd
mods/git-graph`), then run the script.

My changes to it: a find bar; full branch names; stashes in the graph with Apply, Pop, Create
branch and Drop; a branch filter remembered per repository; ↑ and ↓ to move between commits;
full dates; a commit's details and diffs inside the history; fast-forwarding a local branch
when checking out its remote; Open in `files-edit` and Open Changes; the pane beside the
terminals (`graph-chip`) and Move to a tab.

### Two warnings

- Herdr rewrites `layouts/main-graph.json` as you use it (which panel is open, sizes), so it
  often shows as changed. Commit it when the layout changed on purpose.
- Never run `git clean -x` here: it would delete Herdr's own state, which git ignores.

## Credits and licences

- `mods/git-graph` is [herdr-git-graph](https://github.com/rabeeh-ta/herdr-git-graph) by
  Rabeeh T A, MIT (`mods/git-graph/LICENSE`), with the changes listed above.
- `mods/files-edit`, `mods/git-changes`, `mods/tabs-graph`, `mods/spaces-tree` and the layout are
  modified from Herdr's built-in `files`, `changes`, `tabs`, `spaces` and `agents` mods and `main` layout, Apache License 2.0
  (`LICENSES/Apache-2.0.txt`).
- File icons are [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme)'s, MIT (`LICENSES/Material-Icon-Theme-MIT.txt`).
- The connector logos in `mods/mcp/icons` are from [Iconify's logos set](https://github.com/gilbarbara/logos) and [Simple Icons](https://simpleicons.org), CC0 1.0 (`LICENSES/CC0-1.0.txt`); the brands are their owners' trademarks.
- Most icons are drawn after [Lucide](https://lucide.dev), ISC (`LICENSES/Lucide-ISC.txt`).
