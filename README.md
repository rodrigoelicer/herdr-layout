# herdr-layout

Mods for [Herdr](https://herdr.dev) and Claude Code. To add one, ask Herdr's agent:
"Add the mod `mods/<name>` from https://github.com/rodrigoelicer/herdr-layout".

## Herdr

| Mod | What it does |
| --- | --- |
| `spaces-tree` | Sidebar with your spaces and their agents, sub-agents and git branch. Right-click an agent to mark it unread, stop, rename or close it. |
| `space-home` | A Home tab per space: closing the other tabs leaves the space asleep, with its recent Claude chats to pick up again. |
| `tabs-graph` | Tab bar with file icons and a countdown to your next meeting. |
| `rail` | Icons on the right edge that open Files, Changes, Docker, Calendar and Reminders in a drawer. |
| `files-edit` | File tree with search and an editor. Drag a file onto a terminal to paste its path. |
| `git-changes` | Stage, unstage, discard, commit and view diffs. |
| `git-graph` | Git history like VS Code's Git Graph, with stashes, branch filter and find. |
| `graph-chip` | Cmd-G opens Git Graph beside the terminal. |
| `docker` | Containers with start, stop, restart and compose up, grouped by project. |
| `calendar` | Today's meetings from macOS Calendar, with Join buttons and reminders before each one. |
| `reminders` | Reminders you ask Claude for, with Open in Claude when they're due. |
| `mcp` | The project's MCP servers and whether each connects. |
| `claude-usage` | Your Claude plan's 5-hour and weekly limits. |
| `memory` | Memory pressure in the status bar, and what's using memory. |
| `project` | Per-space buttons to copy a JWT or start an agent task. |
| `resume-chats` | Brings your Claude chats back after a reboot. |

## Claude Code

| Mod | What it does |
| --- | --- |
| `reply-contrast` | Frames Claude's final answer and dims the text between tool calls. |
| `copy-button` | A copy button under each block of Claude's reply. |
| `compact-diffs` | Edits show as one line of counts instead of the whole diff. |
| `background-agents` | Shows Claude's sub-agents and model in `spaces-tree`. |
| `usage-feed` | Feeds your plan's limits to `claude-usage`. |
| `reminders` | The skill that sets reminders for `reminders`. |
| `resume-chats` | Lets `resume-chats` know which chat each tab had. |
