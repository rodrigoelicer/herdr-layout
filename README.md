# herdr-layout

My Herdr setup: a layout, a theme, key bindings and the mods they use.
The repository is Herdr's home folder (`~/.config/herdr-app`) itself. Its `.gitignore`
tracks only what is listed there, so the app's own state and its built-in mods stay out.

## What's here

| Path | What it is |
| --- | --- |
| `layouts/main-graph.json` | The main layout: the tab bar, the sidebar's lists, a side panel (Calendar, or the space's project), a Git Graph section along the bottom (hidden until opened, drag its top edge to resize) and the status bar's chips |
| `themes/atom-one-dark-cursor.json` | Atom One Dark, matched to Cursor's colours |
| `keys.json`, `settings.json` | Key bindings and app settings |
| `mods/git-graph` | [herdr-git-graph](https://github.com/rabeeh-ta/herdr-git-graph) with local changes (below) |
| `mods/tabs-graph` | The tab bar, with a Calendar button (it always opens on today's meetings) and, in a space with a project, a button named after it whose dot is its containers' state: red when one crashed or is unhealthy in a group in use, amber while one starts, green while they run. A Git Graph tab shows the graph's icon and takes the keyboard when selected |
| `mods/files-edit` | The sidebar's file tree, with Material Icon Theme's file icons (also on file tabs and in Git Changes), and an editor: a file opens in a tab of its own, or Cmd/Ctrl-click opens it beside the terminals. Unsaved edits are kept as drafts (in `.files-edit-drafts.json` here, which git ignores) through closing, quitting and reloads, and Cmd-W on an edited file asks first |
| `mods/git-changes` | Source control in the sidebar: staged and unstaged lists, stage, unstage, discard, commit, and a diff tab; the header names the repo and branch, and the dialogs list the files |
| `mods/sidebar-tools` | The Files and Changes tabs over the sidebar's last section, which shows one of the two at a time (the Changes tab counts the changed files). Pressing the open tab or the chevron folds the section to its tabs; the palette has "Show Files" and "Show Git Changes" |
| `mods/project` | A space's project (set up below): its panel's head, with Copy JWT (Cmd-Shift-J) and an agent task (Cmd-Shift-U) such as a Claude skill, over the Docker panel. The palette has "Copy JWT", "Run project task" and "Toggle project panel" |
| `mods/docker` | The Docker panel, in the project panel: containers with their memory use, start, stop and restart, and compose up, optionally in groups per compose project (set up below), the space's project first |
| `mods/calendar` | Meetings from macOS Calendar (Google and Outlook accounts added in Internet Accounts), one day at a time with each meeting's details, an alert on the Calendar button from 30 minutes before, and a reminder with a sound 10 minutes before and as it starts |
| `mods/memory` | A status-bar chip with macOS memory pressure, the share in use and swap, and a list of what is using memory (apps summed), with Stop for your own processes outside apps |
| `claude-mods/reply-contrast` | A Claude Code mod, not a Herdr one: in the terminal transcript it frames each turn's final answer and dims the text written between tool calls (set up below) |
| `claude-mods/copy-button` | A Claude Code mod: in the terminal transcript, a copy icon (⿻) under each block of Claude's reply copies its text as written (markdown, as `/copy` does), without the spaces and frame lines a mouse selection picks up. The click needs Claude Code's fullscreen layout (set up below) |
| `mods/graph-chip` | A status-bar chip, Cmd-G and a palette entry ("Toggle Git Graph") that show the Git Graph section at the bottom and give it the keyboard, or hide it again and give the keyboard back to the terminal. While the graph is in a tab of its own in the space, they do nothing |
| `mods/resume-chats` + `claude-mods/resume-chats` | Claude chats come back after a reboot or a logout: Herdr restores each tab with a bare shell, and this types `claude --resume` into every one that was running a chat (a chat with no message yet restarts as a new Claude). Quitting Claude yourself closes the chat for good. The palette's "Resume Claude chats" also brings back a chat whose Claude crashed. Needs the Claude Code mods set up (below) |

### Local changes to git-graph

- A find bar (Cmd/Ctrl-F) over the loaded history.
- Branch, remote and tag labels show their full names.
- Stashes drawn in the graph, each above the commit it was made on, with Apply, Pop, Create branch and Drop.
- A Branches dropdown to show only some branches, remembered per repository.
- ↑ and ↓ move the selected commit.
- An open button on each changed file, which opens it in `files-edit`.
- "Open Changes" goes to `git-changes` in the sidebar.
- A Hide button in the toolbar when the layout names the node it sits in (`props.hides`), as the bottom section does; the keyboard goes back to the terminal.
- Beside it, Move to a tab: hides the section and opens the graph in a tab of its own, next to the agents' tabs, on the repository it shows (`Git · repo`); closing that tab is how it goes away.

## Setting up on a Mac

With Herdr installed and closed:

```sh
cd ~/.config/herdr-app
git init -b main
git remote add origin https://github.com/rodrigoelicer/herdr-layout.git
git fetch origin
git checkout -f -B main origin/main   # replaces keys.json and settings.json with these
git branch upstream/git-graph origin/upstream/git-graph
```

The calendar needs its helper app built once (it asks macOS for calendar access):
`mods/calendar/helper/build.sh`. Then open Herdr and pick the `main-graph` layout.

File icons (the Files tree, file tabs, the Git Changes list) are Material Icon Theme's, the
release in `mods/files-edit/material/` (license in `LICENSES/`). To move to another release,
run `scripts/update-file-icons.py [version]`, which downloads it from Open VSX, and commit
the result.

A space gets a project from `projects.json` in this folder, which git ignores, keyed by the
space's name; every part is optional. `jwt` is the command whose standard output is the
token, and the folder it runs in (a line it prints on standard error goes in the toast).
`task` is an agent's first message (here a Claude Code skill), the folder it starts in, the
tab's name and the button's label; `argv` picks the agent and defaults to `["claude"]`.
`docker` names the space's compose project and can split it into groups (below).

```json
{
  "my-app": {
    "jwt": { "dir": "~/code/my-app", "command": ["just", "local", "token"] },
    "task": { "label": "Update", "name": "Weekly update", "dir": "~/code/my-app", "task": "/weekly-update" },
    "docker": {
      "compose": "my-app",
      "groups": [
        { "name": "Core", "core": true, "services": ["db", "cache"] },
        { "name": "Shop", "services": ["shop-api", "shop-web"] }
      ]
    }
  }
}
```

The Claude Code mods load in every Claude session once Claude Code is pointed at their
folder, in the `env` block of `~/.claude/settings.json` (a folder of mods loads each one):

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "~/.config/herdr-app/claude-mods" } }
```

`claude-mods/resume-chats` labels the herdr-core terminal each chat runs in
(`claude.session`, `claude.cwd`, `claude.transcript`, `claude.shell`; `hc get <t>` shows
them), and `mods/resume-chats` reads them when the terminal comes back. A chat already open
when this was set up has no labels until Claude starts again in that tab.

A Docker group marked `core` holds what the others need: it is listed first, and starting
anything else in that project brings its core containers up first (healthy, where they have
a healthcheck). Containers no group lists go under Other.

Start runs `docker compose up --no-build --no-recreate`, so compose's depends_on order and
health conditions hold; start and stop reuse containers as they were created. The hammer button on a project or a
group runs `docker compose up -d --build -V` for it in a new tab instead, which creates
missing containers and rebuilds and recreates the ones whose image, compose file or
environment files changed.

## Updating git-graph

The `upstream/git-graph` branch holds git-graph exactly as released, and `main` holds it
with the changes above. To take a new release:

```sh
scripts/update-git-graph.sh v0.3.4
```

The script puts the release on `upstream/git-graph` and merges it into `main`, so the local
changes are kept, and it stops on any conflict for you to resolve. The mod's own update
window asks for the same.

If a release was copied straight over `mods/git-graph` instead, undo that first, then run
the script:

```sh
git restore --staged --worktree mods/git-graph && git clean -fd mods/git-graph
```

Two warnings for this folder:

- Herdr rewrites `layouts/main-graph.json` as you use it (which panel is open, sizes), so it
  often shows as changed. Commit it when you've changed the layout on purpose.
- Never run `git clean -x` here: it would delete Herdr's own state, which git ignores.

## Credits and licences

- `mods/git-graph` is [herdr-git-graph](https://github.com/rabeeh-ta/herdr-git-graph) by
  Rabeeh T A, MIT (`mods/git-graph/LICENSE`), with the changes listed above.
- `mods/files-edit`, `mods/git-changes`, `mods/tabs-graph` and the layout are modified from
  Herdr's built-in `files`, `changes` and `tabs` mods and `main` layout, Apache License 2.0
  (`LICENSES/Apache-2.0.txt`).
- Most icons are drawn after [Lucide](https://lucide.dev), ISC (`LICENSES/Lucide-ISC.txt`).
