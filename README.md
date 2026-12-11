# herdr-layout

My Herdr setup: a layout, a theme, key bindings and the mods they use.
The repository is Herdr's home folder (`~/.config/herdr-app`) itself. Its `.gitignore`
tracks only what is listed there, so the app's own state and its built-in mods stay out.

## What's here

| Path | What it is |
| --- | --- |
| `layouts/main-graph.json` | The main layout: the sidebar's Spaces (each with its agents under it), MCP connectors and Claude usage on the left, a rail and a drawer on the right (Files, Changes, Docker, Calendar and Reminders), the status bar's chips (Git Graph, the space's JWT and agent task, memory), and only tabs along the top |
| `themes/atom-one-dark-cursor.json` | Atom One Dark, matched to Cursor's colours |
| `keys.json`, `settings.json` | Key bindings and app settings |
| `mods/git-graph` | [herdr-git-graph](https://github.com/rabeeh-ta/herdr-git-graph) with local changes (below) |
| `mods/tabs-graph` | The tab bar: tabs, the new-tab button and, only while a meeting is on or starts within 30 minutes, an alert with its title and countdown (green while on, amber before, filled in amber from 5 minutes before) that opens the calendar in the drawer. A file tab shows its file's icon, and a Git Graph tab shows the graph's icon and takes the keyboard when selected |
| `mods/files-edit` | The drawer's file tree, with Material Icon Theme's file icons (also on file tabs and in Git Changes), and an editor: a file opens in a tab of its own, or Cmd/Ctrl-click opens it beside the terminals. A search field above the tree finds files anywhere in the folder by name or path, also in folders the tree hasn't opened (in a repository it reads Git's listing, so what `.gitignore` hides stays out): each word narrows it, Up and Down pick a result, Enter opens it and Esc goes back to the tree. Files and folders dragged in from Finder are copied into the folder they are dropped on (onto a file: beside it; anywhere else: the folder the tree shows), asking before replacing a name already there, and a right-click on a row offers Reveal in Finder. Dragging a file or folder from the tree or the search onto a terminal types its path there (quoted, no Enter), as into Claude's prompt. Unsaved edits are kept as drafts (in `.files-edit-drafts.json` here, which git ignores) through closing, quitting and reloads, and Cmd-W on an edited file asks first. A file deleted or moved on disk while open says so, keeps its unsaved edits, and Save makes it again |
| `mods/git-changes` | Source control in the drawer: staged and unstaged lists, stage, unstage, discard, commit, and a diff tab; a file dragged onto a terminal types its path there, as into Claude's prompt; the header names the repo and branch, and the dialogs list the files. A repository shows only from a folder that is part of it (its top folder, or one it has files in, committed or staged): a stray `.git` further up, such as one left in the desktop or home folder, no longer puts its changes in every folder below it, which read as "Not a git repository" |
| `mods/rail` | The rail on the right edge: Files, Changes (with the number of changed files), Docker in a space whose project has containers (with a dot for their state: red when one crashed or is unhealthy in a group in use, amber while one starts, green while they run), Calendar (a green dot while a meeting is on, the minutes to the next one within 30 in an amber bubble) and Reminders (how many are due, in an amber bubble). Each opens the drawer beside it on that tool, and pressing the open one closes it; the drawer stays open on the same tool, or closed, when switching spaces. The palette has "Show Files", "Show Git Changes", "Show Docker", "Show Calendar", "Show Reminders" and "Toggle the right drawer" |
| `mods/project` | A space's project (set up below): Copy JWT and an agent task such as a Claude skill, as chips at the right of the status bar (none in a space without a project). The palette has "Copy JWT" and "Run project task" |
| `mods/docker` | The Docker panel, in the drawer: containers with their memory use, start, stop and restart, and compose up, optionally in groups per compose project (set up below), the space's project first. While an action runs, the header of the group it was pressed on shows it with a spinner and its seconds ("Starting Core first… 12 s"), then how it went; Update builds in a tab behind the shown one, and the header follows it (Building, Built, Build failed: click to see the tab) |
| `mods/calendar` | Meetings from macOS Calendar (Google and Outlook accounts added in Internet Accounts) in the drawer, one day at a time with each meeting's details, back on today each time it opens. The rail's Calendar button shows the meeting on now and the next one from 30 minutes before, and a reminder with a sound comes 10 minutes before and as it starts |
| `mods/reminders` + `claude-mods/reminders` | Reminders in the drawer: things to do at a set time, each with, when it has them, notes, links, the folder to do it in and the first message for the Claude chat that does it. Ask Claude Code for one ("remind me on Monday to check the bill": the `remind` skill writes that message so it makes sense in a new chat). The panel lists what is due, later today and upcoming, with the done ones folded at the bottom; a click on one shows it, with Open in Claude (a new tab in its folder, in the space already there or a new one, running Claude with that message), Done, Change time (type a day, 2026-12-08 or 8/12, and a time) and, from an hour before it's due, Snooze (an hour, tomorrow at 10:00, Monday at 10:00). As one falls due a toast comes with a sound, and one that fell due while Herdr was closed shows when it opens. Needs the Claude Code mods set up and jq (below) |
| `mods/claude-usage` + `claude-mods/usage-feed` | At the bottom of the left sidebar, the Claude plan's two limits, the 5-hour session and the week: an orange bar with the share used (red from 90%) and when each resets. Claude Code reports them after every reply, so the figures move once a session answers, and a reading older than 15 minutes says its age. The link icon in its header opens claude.ai's usage page. Needs the Claude Code mods set up (below) |
| `mods/mcp` | Above Claude usage in the left sidebar, the MCP servers Claude Code has in the focused terminal's project (its git root), each with its logo and a dot: green connected, amber connected without tools, red failed; servers that wait on a sign-in or are off fold into one line. It runs `claude mcp list` there (~15 s, it dials every server) at most every 30 minutes per project, or from the refresh button. A click on a server opens Claude Code's `/mcp` menu in a tab of its own |
| `mods/memory` | A status-bar chip with macOS memory pressure, the share in use and swap, and a list of what is using memory (apps summed), with Stop for your own processes outside apps |
| `claude-mods/reply-contrast` | A Claude Code mod, not a Herdr one: in the terminal transcript it frames each turn's final answer and dims the text written between tool calls, in a chat picked up again (`claude --resume`, `/resume`) too: it reads that chat's earlier turns from its transcript (set up below) |
| `claude-mods/copy-button` | A Claude Code mod: in the terminal transcript, a copy icon (⿻) under each block of Claude's reply copies its text as written (markdown, as `/copy` does), without the spaces and frame lines a mouse selection picks up. The click needs Claude Code's fullscreen layout (set up below) |
| `claude-mods/compact-diffs` | A Claude Code mod: in the terminal transcript, an Edit or Write result is one line of counts (`⎿  +12 −3`, or `+40 new file`) instead of the whole diff. Ctrl+O (or `--verbose`) shows the diff as before, and errors, held edits and other tools draw as usual |
| `mods/graph-chip` | A status-bar chip, Cmd-G and a palette entry ("Toggle Git Graph") that open the Git Graph in a pane to the right of the focused terminal and give it the keyboard, or close it again and give the keyboard back to the terminal. In a tab that is the graph alone, they do nothing |
| `mods/resume-chats` + `claude-mods/resume-chats` | Claude chats come back after a reboot or a logout: Herdr restores each tab with a bare shell, and this types `claude --resume` into every one that was running a chat (a chat with no message yet restarts as a new Claude), one at a time: the next waits until the one before it shows its state, 20 s at most, because a Claude that starts on a busy machine never shows one. Quitting Claude yourself closes the chat for good. The palette's "Resume Claude chats" also brings back a chat whose Claude crashed. Needs the Claude Code mods set up (below) |
| `mods/space-home` | Spaces that stay when their tabs close: every space keeps a Home tab (a house at the left of the tab bar, skipped by Cmd-1…9 and Ctrl-Tab), so closing all its other tabs leaves the space in the sidebar, asleep (dimmed, nothing running, its name kept) instead of closing it. Home shows the space's folder and branch, what runs there, New Claude chat (Cmd-Shift-T) and Terminal (Cmd-T) in the folder its terminals were in, and the folder's recent Claude chats with their titles: a click goes to one that is open or picks it up again with `claude --resume` in a new tab. Put to sleep (on Home or in the palette) closes every other tab at once to free their memory, asking once more while an agent is busy. Closing Home itself closes the space, as before |
| `mods/spaces-tree` + `claude-mods/background-agents` | The sidebar's one list (Herdr's built-in `spaces` and `agents` in one, which Herdr would overwrite on every start): each space, and under it, joined by tree lines, its agents with their state and how long they've been in it, an agent that reports no state listed too, with a `?` (quit it and start it again to see its state), and under each Claude session the sub-agents running in it: the Agent call's description, how long it has run and a spinner. A Claude session and each sub-agent show the model they run on ("Opus 5.5"); a new session's shows once its first prompt is sent (until then it has no model to show), and a switch of model (`/model`, `/config`) shows at once. After a space's name, in dim text, its git: the repo when it isn't the space's name and, behind a branch icon, the branch it is on, always: `main` and `master` too, and one named like the space (one word alone reads as a branch with the icon, a repo without it). A stray `.git` further up is not a space's repo, as in `git-changes`. The chevron on a space folds its agents away, and folded it shows how many and the most urgent state. A right-click on an agent offers Mark as read or Mark as unread (its "Done", also for the chat on screen until it's entered again), Stop while it works, Rename, Copy /resume command (`/resume <id>`, for any Claude Code prompt) and Close chat (asking first while it works or waits on you). A click on an agent goes to it, on a sub-agent to the session that started it (they run inside the claude process, so Herdr can't see them on its own). Cmd-] and Cmd-[ go through the agents in the list's order. On the narrowed sidebar, each space's agents are an icon and a state under its number. A new space (the + in its header, or Cmd-N, also with the sidebar hidden) starts at home, `~`, not in the folder of the terminal in front. The sub-agents need the Claude Code mods set up (below) |

Each mod's folder has a `RECIPE.md`, in the form herdr.dev asks for: what it shows, how it behaves, what it is built from and needs, and how to check a build. To add one mod to another Herdr, ask its agent to add it from that folder; it reads the recipe and the files.

### Local changes to git-graph

- A find bar (Cmd/Ctrl-F) over the loaded history.
- Branch, remote and tag labels show their full names.
- Stashes drawn in the graph, each above the commit it was made on, with Apply, Pop, Create branch and Drop.
- A Branches dropdown to show only some branches, remembered per repository. While some are picked, the × beside it (or All branches in the dropdown) shows every branch again.
- ↑ and ↓ move the selected commit.
- Dates read `30 Nov 2026 22:27`: the Date column shows each commit's day and time in full, in the hashes' monospace so the rows line up, and the details read `Sat 05 Dec 2026 21:11:07 GMT-0300` and add, for the last 30 days, how long ago (`· 3h`).
- A commit's details open inside the history, right under its row, as Git Graph for VS Code draws them: the commit, its parents, author, committer, date and whole message on the left, and the files it changed on the right, as a tree (a folder holding only one folder shares its row, `components / session`; a click on a folder closes it) or as a list of paths, each with its `( +3 | -1 )`. The icons on the right close the details or switch tree and list (remembered). A click on a parent opens that commit's details; a click on a file opens its diff in a strip along the bottom (drag its top edge for its height), and Esc closes the diff, then the details. The commit's lanes run on through the panel.
- Checking out a remote branch (`origin/main`) whose local branch sits on an older commit brings the local branch up to it by fast-forward, then checks it out. Double-click or right-click the label: on the checked-out branch it reads "Fast-forward main to origin/main". A branch with commits of its own is never moved. The checked-out branch's own label also has Pull….
- A click on a branch's label (local or remote) doesn't open the commit's details, so double-clicking it to check it out leaves them closed. A click anywhere else in the row opens them, as before, and the cursor says which: a pointer where a click opens the details, the arrow over a branch's label.
- An open button on each changed file, which opens it in `files-edit` (Cmd/Ctrl-click: beside the terminals; Cmd/Ctrl-click on the file's name also opens it).
- "Open Changes", in the uncommitted changes' details, opens the drawer on `git-changes`.
- A pane beside the terminals (`props.beside`, what `graph-chip` opens): it follows the focused terminal of its tab, reads only while its tab shows, and closing it (Cmd-G) gives the keyboard back to the terminal it was split from.
- A Hide button in the toolbar when the layout names the node it sits in (`props.hides`); the keyboard goes back to the terminal.
- Move to a tab (in the pane beside the terminals, or a section with `hides`): opens the graph in a tab of its own, next to the agents' tabs, on the repository it shows (`Git · repo`), or shows the one already open, and closes the pane; closing that tab is how it goes away.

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
when this was set up has no labels until Claude starts again in that tab. A chat resumed by
its id from another folder is labelled with the folder it started in and its file there, so
it comes back in its own folder.

`claude-mods/reminders` keeps the reminders in `~/.local/share/herdr-reminders/reminders.json`, on this
Mac and outside this folder, so what they say never reaches the repository. Its `remind.sh` (in
`skills/remind/`) adds, lists, closes and moves them, and needs `jq` (in macOS since 15, or
`brew install jq`); `mods/reminders` reads the file and writes Done, Change time and Snooze back to it.

`claude-mods/background-agents` labels the same terminal with the chat's model
(`claude.model`) and each sub-agent it has running (`claude.agent.<id>`, plus
`claude.agentdesc.<id>` and `claude.agentmodel.<id>` once known), and `mods/spaces-tree` lists
them under the chat in the sidebar. It starts in chats
opened after it was set up.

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
- `mods/files-edit`, `mods/git-changes`, `mods/tabs-graph`, `mods/spaces-tree` and the layout are
  modified from Herdr's built-in `files`, `changes`, `tabs`, `spaces` and `agents` mods and `main` layout, Apache License 2.0
  (`LICENSES/Apache-2.0.txt`).
- The connector logos in `mods/mcp/icons` are from [Iconify's logos set](https://github.com/gilbarbara/logos) and [Simple Icons](https://simpleicons.org), CC0 1.0 (`LICENSES/CC0-1.0.txt`); the brands are their owners' trademarks.
- Most icons are drawn after [Lucide](https://lucide.dev), ISC (`LICENSES/Lucide-ISC.txt`).
