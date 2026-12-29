# Spaces Tree

The left sidebar's one list. Each space is a row with a colored avatar, its name and, in dim
text after it, its git: the repo when the name doesn't already say it, and the branch behind a
branch icon. Under each space, joined to its avatar by thin tree lines, are the agents running
in it, each with its state and how long it has been in that state. Under a Claude Code session
are the sub-agents running inside it (what each is doing, the model it runs on, how long it has
run, a spinner), and each session shows its own model ("Opus 5.5"). It is Herdr's built-in
`spaces` and `agents` mods merged into one block and changed (Apache License 2.0, see
`LICENSES/Apache-2.0.txt`). It has a name of its own because Herdr replaces its shipped mods on
every start.

![Spaces Tree](preview.png)

## What you see

One block in the left sidebar, on the theme's `chrome` color, 13px text in the UI font.

- **Header**, 31px tall: "Spaces" on the left (16px in, 11.5px, `dim`), and on the right a
  26×26 button (rounded 6) with a 14px plus icon that makes a new space.
- **The list** below it scrolls (vertical scrollbar always shown), with 8px at the sides and
  14px at the bottom. For each space, top to bottom:
  - **The space's row**, 30px, rounded 8, 8px side padding, 9px gaps: an 18×18 avatar
    (rounded 5) filled with the space's color and holding its first letter in upper case, or
    its whole leading emoji (10.5px bold, `#ffffff`); the name in `foreground` (a space
    asleep, with no terminal left and only its Home tab (`space-home`), and not shown: the
    avatar at 45% opacity and the name in `muted`); then the git
    tail, pushed right, 11.5px in `dim`: `my-app ·` when the repo's name isn't the space's
    name, an 11px branch icon and the branch (`main` too; `(detached)` on a detached HEAD),
    then `↑2` in `ansi2` and `↓1` in `ansi1` when it is ahead of or behind its upstream. Name
    and tail each keep at least 48px and give way in proportion when the row is full. Last,
    when the space has agents, its fold chevron (11px, in an 18px-tall button, `dim`). The
    shown space's row has the `selected` background; the others get `hover` under the pointer.
  - **A worktree space** (a linked git worktree of a repo another space has checked out) sits
    right under that space, 28px tall, indented 22px, with a 13px branch icon in `dim` in
    place of the avatar and no repo name.
  - **Its agents**, one row each, 30px, rounded 8: tree lines, the program's icon (16px), the
    row's name, a pencil while a Claude chat has unsent text in its prompt box (12px
    `square-pen.svg`, `muted`, tooltip "Has a draft you haven't sent"; the focused chat's too),
    a model chip for a Claude session, the machine's name for an agent on another
    machine (10px `dim`), a chevron when it has sub-agents, how long it has been in its state
    (11px `dim`: `<1m`, `12m`, `3h`, `2d`) and its state mark. The focused agent's row has the
    `selected` background. The name is `muted` while the agent is idle (or silent) and not
    focused, else `foreground`.
  - **Its sub-agents**, under their agent, 26px rows, 12.5px text, one tree step further in
    per level: a 14px icon (`icons/agent.svg` in `muted` for a Claude sub-agent, the program's
    icon for a terminal the agent started), the name in `muted`, its model chip, how long it
    has run (11px `dim`) and a small state mark. The one that is the focused agent has a
    `raised` background and `foreground` text.
- **Tree lines**: 1.5px in the theme's `input` color. Each step is 9px wide with 4px after it.
  `├` and `└` join a row to the icon above it (the line starts 6px above the row's top), `└`
  turns with a 6px rounded corner, `│` carries the line past a row to a later sibling. A
  space's lines start 16px in (under the avatar), a worktree space's 36px in (under its icon).
- **Model chip**: 16px tall, 4px side padding, rounded 4, 1px `border`, 10.5px `dim`.
  `claude-opus-5-5` reads `Opus 5.5`, `claude-haiku-4-5-20251001` reads `Haiku 4.5`; an id in
  any other shape shows as it is. Nothing shows until the model is known.
- **State marks**, at the end of an agent row:
  - working: a spinner (`mods/workspace-chrome/spinner.svg`, 12px, `working`, one turn per 900ms);
  - blocked: a "Needs you" pill, 18px tall, 6px side padding, rounded 5, `blocked` at 15%
    alpha (`26`) behind 10.5px semibold `blocked` text; where room is short (sub-agent rows,
    the folded count, the rail) a 14×14 `!` in the same colors;
  - done: a 7px dot in `done`;
  - idle: a 7px ring, 1.5px, in `idle`;
  - silent (an agent program that reports no state): a `?` in `dim`, 14×14, 10.5px.
- **Space colors**: six, the same in light and dark: `ansi6` `#22a99a`, `ansi3` `#e3814f`,
  `ansi4` `#5b8def`, `ansi5` `#8b7cf6`, `ansi2` `#3fae6a`, `ansi1` `#d9649a`. A new space gets
  the one used least so far. A stored value starting with `#` is drawn as it is. The home
  space (named `~`) gets none and draws in `#22a99a`.
- **Machine groups**: only once another machine is known (a space on it, or one in
  `hc machine ls`). A 26px header per machine, "This computer" first, then the others by name,
  11px `dim`: a 13px monitor or server icon, the name, its state in words when it isn't
  connected (`asleep`, `needs login`, ...), a `+` when connected, a 6px dot (`ansi2` when
  connected, else `dim`) and a fold chevron. Under it, its spaces, or "Loading…" (12px `dim`),
  or a "+ New space there" row. A machine that needs a login shows "needs a login: run"
  (`blocked`), the command `hc machine login <name>` and a Copy button (`raised`).
- **The rail**: when the sidebar is narrower than 160px, the same block draws a rail. The
  header is only the plus button. Each space is a 32×26 cell (rounded 6) with its number
  (`foreground` when shown, else `muted`) and a mark 5px from its right edge: `●` when blocked
  or done, else `·`, in the color of the space's state (`unknown` when it has none). Under it,
  each agent is a 32×22 cell with its 12px icon and its short state mark (an idle one with a
  draft: the pencil, 11px, in place of the ring). A machine header
  becomes its icon, with a 6px status dot for another machine.

## How it behaves

- **Spaces.** A click shows the space (`space.select`). A right-click opens Herdr's space menu.
  Press a space and move onto another space of the same machine: the pressed row fades to 50%
  while the pointer is on another row, and a 2px `accent` line shows where it lands (under the target when moving down, above it
  when moving up); releasing moves it there (`space.move`). The header's plus makes a space
  (`space.new`), a machine header's plus makes one on that machine. A new space on this computer
  starts at home (`folder: home()`), not in the focused terminal's folder as Herdr's would; on
  another machine Herdr's default stays. Cmd-N makes one the same way, on the focused space's machine,
  also while Cmd-B has the sidebar hidden.
- **Folding a space.** Its chevron (tooltip "Hide its agents" / "Show its agents") folds its
  agents away. Folded, it shows how many agents the space has and, unless they are all idle,
  the most urgent state among them and their sub-agents (blocked > done > working > idle), as
  the short mark; the draft pencil (11px) comes before the count when one of its chats has a draft.
  Folds are remembered across restarts. Pressing the chevron never selects the
  space or starts a drag. The rail has no chevrons: it always shows every agent.
- **Agents.** A click on an agent row focuses its pane (`pane.focus {pane}`), switching space
  and tab. Cmd-] and Cmd-[ (`agent.next`, `agent.prev`) go through the agents in the order the
  list shows them, spaces top to bottom.
- **An agent's right-click menu** (also on the rail's agent cells; not on sub-agent rows), a
  popup at the pointer styled like Herdr's menu (`popover`, 5 px padding, 31 px rows, a 14 px
  `muted` icon, 12.8 px text, the hovered or keyboard row `selected`; Up, Down, Enter, Esc):
  - **Mark as read**, for an agent whose turn ended and nobody has looked at yet ("done"), and
    **Mark as unread** for one already looked at ("idle"), so it shows "done" again; the chat on
    screen too, which stays unread until it is entered again. Herdr keeps what was looked
    at on the terminal, for every Herdr client: the core counts finished turns (`turn` in `hc get
    <t> --json`), and Herdr labels the terminal `herdr.seen=<turn>` once its last one was seen; a
    smaller `herdr.seen` reads as done. So read writes `herdr.seen=<turn>` and unread
    `herdr.seen=<turn - 1>` (`hc label`, through `exec` with `on` for another machine). Both go
    by `turn` and `herdr.seen`, offered when the core's state is "done" or "idle" and `turn` is
    above 0: a chat resumed after the core restarts (a reboot) reports "idle" though it keeps its
    turns, and a smaller `herdr.seen` still shows it done. Neither shows for an agent with no
    finished turn, or one working or waiting on you.
  - **Stop**, while it is working: presses its stop key (`hc interrupt <t> --timeout 3`, Esc for
    Claude), started before the popup closes.
  - **Rename**: `tab.rename {id: <its tab>}`; Herdr asks for the name, which the row then reads.
  - **Copy /resume command**, for a Claude chat with a `claude.session` label
    (`claude-mods/resume-chats`): `/resume <session>` to the clipboard (`cx.write_to_clipboard`),
    to paste at any Claude Code prompt, with a success toast "/resume command copied" showing it.
  - **Close chat** ("Close <program name>" for an agent other than Claude), after a line: closes
    its tab (`tab.close {id, confirmed: true}`), or only its pane (`pane.close`) when other
    terminals share the tab. While it is working or blocked, Herdr's `confirm` dialog asks first
    (420 × 190): "Close <row's name>?", "It is still working: closing ends it mid-turn." (or "It
    is waiting for you.") and, for Claude, "The chat is saved: its space's Home lists it to pick
    up again."
- **Sub-agents.** The chevron on an agent folds its sub-agents (tooltip "Hide its sub-agents" /
  "Show its sub-agents"); folded, it shows their count in the color of the most urgent one.
  This fold is not remembered. A click on a Claude sub-agent focuses its session's pane
  (switching space and tab) and shows the sub-agent's own chat in its place, read only (below). Its
  tooltip reads like "Explore sub-agent on Opus 5.5, running for 3m. Click to read its chat". A terminal the agent started with
  `hc run` is focused if it has a pane, else peeked (`terminal.peek`). A sub-agent is never
  "done" (its parent's done is the news): a terminal's `error` shows as blocked, `done` as idle.
- **A sub-agent's chat**, in place of the terminal panes (all of the tab's, when it is split), drawn like
  the Claude Code session it stands in for: a 1px `accent` frame with 10px corners, `background`, the terminal's font and size, 18px lines, answers in `foreground`, the rest in `ansi7` and `dim`. The
  sub-agent runs inside the `claude` process, with no terminal and no input, so this reads the
  transcript Claude Code writes for it; nothing can be sent, and it takes the keyboard, so
  typing doesn't reach the session behind it. Esc, the ×, a click on an agent's row, or going to
  another pane, tab or space brings the panes back. While it is shown its row is highlighted. In a
  layout without the stack below it is a dialog, 1000 wide and 85% of the window tall.
  - Header, 30px, like a pane's: `icons/agent.svg` in Claude's orange (`#d97757`), its description,
    "general-purpose · Haiku 5.5" in `dim`, the ×.
  - Rows, a blank line apart, each with its mark in the first two columns: `❯` its task and any
    message its session sent it, on a faint band (over 1,500 characters: the first 700 and "… show
    all"); `●` its answers, Markdown with headings as bold text; `✻` visible thinking and
    "Conversation compacted", dimmed; a tool call as `● Read(file)`, the dot `ansi2` when done,
    `ansi1` on error, pulsing while it runs, and under a `⎿` the first 3 lines of its output and
    "… +37 lines (click to expand)" (a click shows its whole input and output); its final report in
    an orange frame.
  - At the bottom, in place of a prompt: an animated "✻ Working… (3m)" in orange, then "Finished
    after 3m" in `dim`; a line; "read only · esc to close".
  - It opens at the newest row and follows new ones unless you scrolled up. It draws the newest 120
    rows; "… n earlier (click to show more)" adds 120 more.
  - It reads every 1.5s while the sub-agent runs. When it ends, its sidebar row goes but an open
    chat stays, with its report, until closed. Four more reads catch its last lines. If the
    sub-agent is resumed, the open chat goes on.
- **Silent agents.** A pane running a known agent program (Claude, Codex: the `knownAgents()`
  keys) that never reported a state is listed anyway, with `?`, no duration, and the tooltip
  "Not reporting its state. Quit it and start it again to see when it works or needs you."
- **Row names.** An agent row reads the name someone gave its tab. Otherwise it reads the
  agent's live title, without the status glyph or spinner the agent puts in front; a title
  that is a path, the terminal's address, the program's name, or has an `@`, is skipped. An
  automatic tab number reads the program's name ("Claude Code") instead, unless two rows in the
  space would read a number. Several agents in one tab each read their own title.
- **Durations** count from the agent's last change of state, done and idle counting as one
  (looking at a done agent doesn't reset it). They redraw every 30s and are kept across
  restarts, forgotten 30 days after the agent is gone. A Claude sub-agent's counts from its
  start.
- **Git.** Each space's place is its first terminal's live folder (asleep: where its first
  terminal last was, which `space-home` keeps in shared `space-home.spaces`; else the folder
  it was made in), on its machine. It is looked at when it is new, when a command or an agent's turn in
  that space ends (and then every place in the same repo), when its machine comes back, when
  the repo's git folder changes on disk (this computer only), and every 60s while the window
  is in front for repos shown in an unfolded group. A folder that is inside a repo but is
  neither its top nor holds any of its files (committed or staged) has no git: a stray `.git`
  in the home folder doesn't claim every folder below it.
- **While the window can't be seen** (`window().visible` false: minimized, covered, another
  Space, the display asleep) its timers do nothing: no checks for new places (every 250 ms
  otherwise), no `hc machine ls` (every 15 s), no label checks (every 2 s), no redraws for the
  durations (every 30 s). Each catches up on its first tick after.
- **Order.** A worktree space is listed under its repo's space, and the mod moves it there in
  Herdr too (`space.move`), so Ctrl-1…9 and `space.next` follow the list. A new space waits up
  to 1.5s for its git before it shows, so a worktree appears under its repo instead of jumping.
- **Scrolling.** The shown space scrolls into view when it changes, when its place in the list
  moves, and when the list's height changes (a block above growing, the window resizing).
- **Machines.** A click on a header folds the group (remembered). On the rail, a click on a
  machine that needs a login opens Settings at Machines. A `⚠` in `blocked` shows on a machine
  whose agents stop when you disconnect; a click opens Herdr's add-machine dialog. A machine
  rebuilt or replaced (another core answers at its address) shows "rebuilt ·" and Connect,
  which removes and adds it again (`Connecting…` meanwhile; an error shows in `blocked` and the
  next try picks up where it stopped, even after a restart). Machines are listed again every
  15s; temporary ones (`--temp`) are left out.

## Built from

**Layout** (`layouts/main-graph.json`): the root row's first child is the column `sidebar`
(268px, `min` 44, `max` 480, `background: "chrome"`, `resizable: false`). Top to bottom it
holds `brand` (shipped `workspace-chrome`, 46px, `window_drag: true`), the column
`sidebar-lists` with one block, `spaces`, `{ "mod": "spaces-tree" }`, `size: {weight: 1}`,
`min` 90, no props, then the `mcp` (120px), `claude-usage` (74px) and `workspace-chrome`
`{footer: true}` (69px) blocks. There is no separate agents block: this list is both.
A second copy, `status-spaces-keys` `{ "mod": "spaces-tree", "props": { "view": "keys" } }`, 0px
in the `status` row, only takes Cmd-N: a `<mod>.<command>` reaches only copies on screen, and the
sidebar copy isn't while Cmd-B hides it. It draws nothing and starts none of the list's work.

The panes sit in a stack, `chat-stack` (`active: "main"`): the tab block `main`, and `subagent-chat`
`{ "mod": "spaces-tree", "props": { "view": "chat" } }`, which draws a sub-agent's chat;
`layout.select` swaps them.

**Files**
- `mod.json`: `{"place": "none", "title": "Spaces", "cloned_from": {"name": "spaces", "version": "0.1.18"}}`.
- `main.js`: the view. Spaces in order with worktrees nested, machine groups and reconnecting,
  avatars and colors, the git tail and when to look again, drag to reorder, the rail.
- `agents.js`: `AgentTree`, the agents under each space: reported and silent agents, sub-agents
  (terminals with that `parent`, and the Claude labels below), row names, durations, state
  marks, model chips, the right-click that opens an agent's menu. It exports `status`,
  `SPACE_LINE` (16) and `WORKTREE_LINE` (36).
- `menu.js`: `AgentMenu`, an agent's right-click menu: this mod opened as a popup
  (`openOverlay {mod: "spaces-tree", kind: "popup", at: "pointer", width: 230, height: 143}`) with
  props `{menu: {terminal, pane, tab, name}}`; such a copy draws only the menu and starts none of
  the list's work. It reads the agent with `hc get <t> --json` as it opens.
- `chat.js`: a sub-agent's chat. `openChat` / `closeChat` swap the stack and tell the copy in it
  which chat to show (through `globalThis`, shared by copies of a mod); `ChatView` is that copy, or
  the dialog's (props `{chat: {owner, id, type, name, model, at}}`). Such copies draw only the chat.

**Herdr**: `spaces`, `machines`, `panes`, `agents`, `terminals`, `focused`, `knownAgents`,
`setAgentOrder` (on every render), `run`, `openOverlay`, `exec`, `hc`, `theme`, `shared`,
`setShared`, `watchFolder`, `window`, `layout`, `home`, `nextCommand`, `checking`; from `gpui-base`: `v_flex`, `h_flex`,
`ScrollHandle` (`scroll_to_item` keeps the shown space in view). Commands: `space.select`,
`space.move {id, index}`, `space.new {machine, folder?}`, `pane.focus {pane | terminal}`,
`terminal.peek {terminal}`, `app.settings {section: "machines"}`. Overlays: the shipped
`menu` (popup, 200 wide, at most 260 tall, props `{tab: "space", target: {id}}`), the
shipped `machine-add` (dialog, 560 wide), this mod's own agent menu (above) and the shipped
`confirm` (dialog, props `{title, detail, command}`). The agent menu also runs `tab.close`,
`pane.close`, `tab.rename`, and `hc get` / `hc label` / `hc interrupt` on the agent's terminal.

**Programs**: `git` in each place, at most 6 places at a time, two runs each:
`rev-parse --path-format=absolute --show-toplevel` and `--git-common-dir`; then
`rev-parse --show-prefix` and `rev-parse -q --verify HEAD:./`, and only when the folder isn't
in the last commit `--no-optional-locks ls-files -z -- .`; then `symbolic-ref -q HEAD` and
`rev-list --left-right --count HEAD...@{upstream}`. Ref reads only, no `git status`. `hc
machine ls --json`, and for Connect `hc machine rm <name> --json` and `hc machine add <target>
| --via <target> --name <name> [--session <s>] [--temp] --json`.

For a sub-agent's chat, `perl` on the session's machine (`exec` with `on`), given the id, a byte
offset and the session's `claude.transcript` label (`claude-mods/resume-chats`; without it, it looks
in `~/.claude/projects/*/*/subagents/`, or under `CLAUDE_CONFIG_DIR`). It prints
`agent-<id>.meta.json`, the new offset, and the chat's lines after the old one: `user`, `assistant`
and `queued_command` lines, without `toolUseResult`, strings cut to 4,000 characters in tool calls
and results and 30,000 elsewhere, the first line and the newest 5 MB.

**State**: shared `space.colors` (`{space id: color name}`); `localStorage` `agents.folded`,
`machines.folded`, `machines.reconnecting`, and `changed` (each agent's last state and when).

**Art**: `circle-dot.svg` (Mark as unread) and `copy.svg` (Copy /resume command), after Lucide
(ISC). It draws the shipped `mods/workspace-chrome/` icons `plus.svg`, `branch.svg`,
`spinner.svg`, `chevron-down.svg`, `chevron-right.svg`, `monitor.svg`, `server.svg`,
`circle-check.svg`, `square.svg` (Stop), `square-pen.svg` (Rename, and the draft pencil) and `x.svg`, the shipped `icons/agent.svg`, and each program's icon from Herdr's program
table (`program.icon`: `svg()` tinted when `tint`, else `image()`).

**Keys** (`keys.json`, global): `cmd-]` `agent.next`, `cmd-[` `agent.prev`, `ctrl-1`…`ctrl-9`
`space.select:<n>`, `cmd-alt-]` / `cmd-alt-[` `space.next` / `space.prev`, `cmd-b` `layout.toggle:sidebar`;
`cmd-n` is `spaces-tree.new` under `layout:main-graph` (a new space at home, through the `keys` copy),
and `space.new` in `global` for other layouts. The mod itself binds nothing.

**The Claude Code half: `claude-mods/background-agents`.** Sub-agents run inside the `claude`
process, so Herdr can't see them; this Claude Code mod writes them as labels on the herdr-core
terminal the session runs in, and `agents.js` reads them from `terminals()[i].labels`:
- `claude.model=<model id>`: the session's model. Its latest answer's, or its latest prompt's
  when that is newer; the new one at once after a switch (`/model`, `/config`).
- `claude.agent.<id>=<start, epoch seconds>|<agent type>` for each running sub-agent, plus,
  once known, `claude.agentdesc.<id>=<the Agent call's description>` (80 characters at most)
  and `claude.agentmodel.<id>=<model id>`.

Its files: `.claude-plugin/plugin.json` (`name` `background-agents`, `version` `0.1.0`),
`hooks/hooks.json` and `hooks/agents.sh`. Every hook runs `"${CLAUDE_PLUGIN_ROOT}/hooks/agents.sh"`
with a 10s timeout, on `SubagentStart`, `SubagentStop`, `UserPromptSubmit`, `Stop`,
`PostModelSwitch`, `SessionStart` (matcher `startup|resume|clear`) and `SessionEnd`. The
script reads the hook's JSON on stdin and:
- leaves at once unless `HC_TERMINAL_ID` is set, `hc` is on the PATH, and the terminal's
  foreground process (`hc get $HC_TERMINAL_ID --json`, `foreground.pid`) is its parent
  (`$PPID`): only the terminal's own `claude`, not one something inside it started;
- `SubagentStart`: labels `claude.agent.<id>` (the `agent_id`, kept to `A-Za-z0-9_-`) and the
  session's model, then, detached so the start isn't held up, waits up to 10s for
  `<transcript without .jsonl>/subagents/agent-<id>.meta.json` and labels its `description`,
  and up to 60s for the first answer's model in `subagents/agent-<id>.jsonl`; each is written
  only while `claude.agent.<id>` is still on the terminal;
- `SubagentStop`: clears that sub-agent's three labels (`hc label <t> key=` clears a label);
- `Stop` and `UserPromptSubmit` (the session's own) first clear sub-agents whose `SubagentStop`
  never came: Esc ends a turn with neither `Stop` nor `SubagentStop`, so its foreground agents
  stayed listed, spinning. From each agent's `subagents/agent-<id>.meta.json` beside the
  transcript (`"finished":true` once it ends; a background agent's is written around its start, a
  foreground one's only at its end): a finished one goes; at `Stop`, any but a running background
  one (one started under 30 s ago with no meta file yet stays); at `UserPromptSubmit`, one not known
  to run in the background whose `agent-<id>.jsonl` has been still for 5 minutes;
- `Stop` (the session's own, no `agent_id`): labels the model from the last 300,000 bytes of
  the transcript, the last match of `"message":{"model":"…"` (an answer) or
  `"attachment":{"type":"model","identity":{"modelId":"…"` (a prompt);
- `PostModelSwitch`: labels the event's `to_model`;
- `UserPromptSubmit`: when there is no `claude.model` yet, waits detached (up to 20s) for the
  prompt's model in the transcript and labels it, unless `Stop` labelled one meanwhile;
- `SessionStart` / `SessionEnd`: removes every `claude.agent*.<id>` and `claude.model` label a
  lost `SubagentStop` left behind, and on start labels the model of a resumed session.
- A chat resumed by its id from another folder has its transcript under the folder it started
  in: the script looks for `<projects folder>/*/<session_id>.jsonl` and reads that one.

**The draft pencil: `claude-mods/draft-flag`.** A Claude Code hooks module that labels the terminal
`claude.draft=1` while the prompt box holds anything but blanks, and removes the label when it is
sent, cleared or deleted, or Claude quits. It hears `prompt.edit` and `prompt.change` (and reads the
box at `session.start`), writes only when the box goes from empty to not or back, and never the
draft's text. Same rule as above: only the terminal's own `claude` (`foreground.pid` is `$PPID`).

Set up: Claude Code loads both from the `env` block of `~/.claude/settings.json` (a folder of
mods loads each one):

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "~/.config/herdr-app/claude-mods" } }
```

## Watch out

- The rail is decided by width, not a flag: the layout node with id `sidebar` narrower than
  160px. A layout whose sidebar has another id never gets the rail.
- Name it anything but `spaces` or `agents`: Herdr replaces its shipped mods on every start.
  Start from `mod.clone` of `spaces` and fold `agents` in, or write it fresh.
- Labels on a terminal don't always redraw the mod. It compares a key of every terminal's
  `claude.agent*` and `claude.draft` label names and `claude.model` value every 2s and redraws when it changes.
- Claude asks the terminal once, as it starts, whether it takes state reports, and gives up
  after 2s. A Claude started on a busy machine (several resumed after a boot) never reports,
  and `program.agent` stays false: hence the silent rows, found by `program.key` among
  `knownAgents()`. If `knownAgents()` fails, no silent row shows.
- A `claude.agent.<id>` label older than 6 hours is ignored (a sub-agent whose `SubagentStop`
  never came).
- Sorting writes to Herdr: `ordered()` runs `space.move` for each row out of place, then waits
  1s and for those machines' layouts to be ready before trying again. Watch for loops if you
  change the order rule.
- Git: all places at once would run out of open files (256 when started from the Dock on
  macOS) or past a machine core's 16 running execs; keep the limit (6). Only git's own "not a
  git repository" is remembered as no repo; any other failure is asked again. A folded machine
  group is not polled.
- The hooks need macOS (`plutil` reads the JSON), `hc` on the PATH, and a Claude started in a
  herdr-core terminal (`HC_TERMINAL_ID`). They print nothing and always exit 0: exit 2 from
  `Stop` or `SubagentStop` would keep Claude going.
- The description and the sub-agent's model come from files Claude Code writes beside the
  transcript (`subagents/agent-<id>.meta.json`, `subagents/agent-<id>.jsonl`): a background
  agent's meta file comes around its start, a foreground one's only at its end.
- A chat already open when the Claude Code mod was set up has no labels until Claude starts
  again in that tab. A new chat has no model to show until its first prompt is sent.
- `pane.focus` gives the pane the keyboard after the chat has asked for it: the chat asks again until
  it holds. After the command palette closes, the chat doesn't get it back until it is clicked.
- The stack's shown child survives a restart, the chat's id doesn't: with no chat, the copy selects `main`.
- A sub-agent's transcript can pass 100 MB (whole requests and images are in it), `readTextFile`
  stops at 1 MiB and `exec` at 8 MiB: filter and cut it before it reaches the mod, and read on
  from an offset. Perl gives up on a group repeated over 65,534 times, so the cut works in runs.
- A `TextView` ignores the `text_color` around it: dim it with `opacity`.
- `line_height(n)` is a multiple of the text size, not px.
- Markdown gets its full height after the first layout: scroll to the end when the rows'
  size changes, not once after adding them.
- A finished sub-agent has no row, so a closed chat can't be opened again from the list.
- Without the Claude Code mod, the list still works: no model chips, no Claude sub-agents.
- Needs the shipped `workspace-chrome`, `menu` and `machine-add` mods and `icons/agent.svg`.

## Done when

- `herdr-app check mods/spaces-tree` passes.
- Each space shows its avatar, name and branch behind the branch icon, `main` included. In a
  repo called `my-app`, a space named `my-app` shows no `my-app ·`; one named `api` does.
- A space in a folder under a stray `.git` (one the folder has no files in) shows no git tail.
- `git worktree add ../my-app-fix` and a space there: it lists under `my-app`'s space with a
  branch icon, and Ctrl-2 selects it when it is second in the list.
- A running Claude shows a spinner, then a dot when it finishes while you look elsewhere, a
  ring once seen, and "Needs you" when it asks; the duration resets on each change.
- After its first prompt, the session's row shows `Opus 5.5` (or its model); `/model` to
  another model changes the chip within about 2s.
- Typing in a Claude chat without sending shows the pencil on its row within about 2s, also after
  switching to another chat; sending or deleting the text removes it.
- An Agent call in that session adds a row under it with the call's description, a spinner,
  its model and its running time; the row goes when the sub-agent ends.
- A click on that row from another chat brings its session to the front with the sub-agent's chat
  in its place, growing as it works; when it ends the chat stays and shows its report; Esc brings the
  session back, and so does a click on the session's row.
- The space chevron folds its agents and shows their count and worst state; the fold survives
  a restart. Cmd-] steps through agents in list order.
- Dragging a space onto another moves it; right-click opens the space menu.
- Right-click on an agent that finished out of sight: Mark as read turns its "Done" to idle; on
  an idle one elsewhere, Mark as unread brings "Done" back (`hc get <t> --json` shows
  `herdr.seen` one below `turn`); also on a chat resumed after a restart, whose core state is
  "idle". Close chat on an idle chat closes its tab at once; on a working one it asks first.
- Narrowing the sidebar below 160px shows the rail with numbers and agent cells.
