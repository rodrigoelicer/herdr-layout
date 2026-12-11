# Resume Chats

Claude chats come back after a reboot or a logout. Herdr restores every tab, but herdr-core
gives each lost terminal a bare shell in its last folder and never runs its command again, so
the tabs come back without their chats. This mod finds the terminals that were running a
Claude chat and types `claude --resume <session>` into each, one at a time, then says how many
it picked up in a toast. A chat with no message yet comes back as a new Claude in the same
folder. Quitting Claude yourself closes the chat for good. The palette's "Resume Claude chats"
also brings back a chat whose Claude crashed while its terminal lived on. It needs its Claude
Code half, `claude-mods/resume-chats`, which labels each terminal with the chat it runs.

![Resume Chats](preview.png)

## What you see

Nothing of its own on screen: its block is 0px wide in the status bar. What shows:

- In each restored tab, its shell gets a line typed in and run, like
  `cd '/home/me/code/my-app' && claude --resume <session id>` (the chat's folder, absolute, in
  single quotes), and the chat reopens there.
- When it resumed any, a success toast: "Claude chats resumed", "2 chats picked up where they
  left off." ("1 chat picked up where it left off.").
- A chat whose folder no longer exists (a deleted worktree) isn't resumed, nor started in another
  folder: a warning toast, "1 Claude chat not resumed", "Its folder is gone (~/…): a deleted
  worktree, say. `claude --resume` picks it up anywhere." Its `claude.shell` still moves to the
  shell's pid, so it isn't tried again on every start, and the next chat doesn't wait for it.
- From the palette, when there is nothing to do, an info toast titled "Resume Claude chats":
  "No chat to resume." (no terminal is labelled) or "No chat to resume: Claude is running
  wherever one was open."
- One palette entry: "Resume Claude chats" (search words: claude resume restore chats sessions
  reboot restart).

## How it behaves

- **On its own**, every 3s, it looks at each live terminal with a `claude.session` label. Each
  terminal is looked at once per set of labels (address, session, shell): once decided, it is
  left alone until its labels change.
- **A chat to resume** is a live terminal whose process id is no longer the `claude.shell` it
  was labelled with (the terminal was restored: it has a new shell), with a session id that is
  a UUID, and with its shell itself in front (the foreground process is the shell).
- **A shell still starting up** (its startup files run programs in front: pyenv, nvm, a
  second or most of a minute right after a boot) is asked again on each look, for up to 5
  minutes from the first ask, then left alone. So is a terminal `hc get` can't answer for yet.
- **One at a time.** Starting several Claudes at once spikes CPU and memory, and a Claude that
  starts on a busy machine never shows its state. So each resume after the first waits until
  the chat before it has reported its state to the terminal: at least 1.5s, at most 20s.
- **The line it types**: `cd '<folder>' && claude --resume <session>`. The folder is the one
  the chat started in. When the chat's transcript file doesn't exist (a chat with no message
  yet: Claude saves none), it types `cd '<folder>' && claude` instead. Before typing, it moves
  `claude.shell` to the new shell's process id, so a resume that fails isn't tried again on
  every start.
- **From the palette** ("Resume Claude chats"), it looks at every labelled terminal again, and
  also resumes one that was never lost but whose Claude died (a crash, a kill): its shell is in
  front and its labels are still there. A terminal with any other program in front is someone
  using it, and is skipped.
- **Closed on purpose stays closed.** Quitting Claude (`/exit`, Ctrl-C, Ctrl-D) or logging out
  of it removes the labels, so that tab gets no chat back. A chat ended by a signal (shutdown,
  a killed terminal) keeps them: that is the case to resume.
- Only one sweep runs at a time, and a reload of the mod (saving a file) doesn't check or
  resume anything twice.

## Built from

**Layout** (`layouts/main-graph.json`): the column `work` ends with the 28px row `status`, and
in it the block `status-resume`: `{ "mod": "resume-chats" }`, `size: {px: 0}`, no props. It
needs a block somewhere in the layout to run; 0px is enough.

**Files**
- `mod.json`: `{"place": "none", "palette": [{"title": "Resume Claude chats", "command":
  "resume-chats.run", "words": "claude resume restore chats sessions reboot restart"}]}`.
- `main.js`: the view (renders an empty `div()`) and the sweeps. `init` returns at once under
  `checking()`, then starts two loops with `cx.spawn`: a sweep every 3s, and one waiting on
  `nextCommand()` for `run` (the palette entry), which sweeps with every terminal looked at
  again.

**Herdr**: `terminals` (the labelled live terminals), `hc`, `exec`, `checking`, `notify`,
`nextCommand`. No art, no keys.

**Programs** (through `hc` and `exec`):
- `hc get <address> --json`: `state`, `labels`, `pid` (the terminal's shell), `foreground.pid`
  (what is in front), and `reported` (the program has reported its state since the terminal
  started; it starts false again in a restored terminal).
- `hc label <address> claude.shell=<pid>`.
- `/bin/test -f <transcript>`.
- `hc send <address> "<line>"`: the line typed into the shell.

**State**: on `globalThis[Symbol.for("herdr.resumeChats")]`, so it outlives a reload:
`decided` (a Set of terminal keys), `since` (when a terminal was first asked again), and
`busySince` (a sweep in progress; it lapses after 60s, in case a reload cut one off). Each
field is filled on its own, as an object made by an older build survives the reload.

**The Claude Code half: `claude-mods/resume-chats`.** It keeps four labels on the herdr-core
terminal each chat runs in (`hc get <t>` shows them):
- `claude.session`: the session id, for `claude --resume`;
- `claude.cwd`: the folder it started in, where it is resumed: `CLAUDE_PROJECT_DIR`, not the
  event's `cwd`, which follows the session's `cd`s;
- `claude.transcript`: the session's file, which Claude writes only once it has a message;
- `claude.shell`: the terminal's process id now; a restored terminal has a new one.

Its files: `.claude-plugin/plugin.json` (`name` `resume-chats`, `version` `0.1.0`),
`hooks/hooks.json`, which runs `"${CLAUDE_PLUGIN_ROOT}/hooks/label.sh"` on `SessionStart` and
`SessionEnd` with a 10s timeout, and `hooks/label.sh`, which reads the hook's JSON on stdin and:
- leaves at once unless `HC_TERMINAL_ID` is set and `hc` is on the PATH, for a sub-agent's
  event (one with an `agent_id`), and unless the terminal's foreground process
  (`hc get $HC_TERMINAL_ID --json`, `foreground.pid`) is its parent (`$PPID`): only the
  terminal's own `claude`, not one something inside it started;
- on `SessionStart`: labels the four, with `claude.shell` the terminal's `pid`. When the
  `transcript_path` Claude gives doesn't exist (a chat resumed by its id from another folder:
  its file stays under the folder it started in), it looks for
  `<projects folder>/*/<session_id>.jsonl`, takes that file, and takes the first `"cwd"`
  recorded in it as the folder, when that folder exists;
- on `SessionEnd` with reason `prompt_input_exit` or `logout`: clears the four labels
  (`hc label <t> claude.session= claude.cwd= claude.transcript= claude.shell=`). Any other
  reason keeps them.

Set up: Claude Code loads it from the `env` block of `~/.claude/settings.json` (a folder of
mods loads each one):

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "~/.config/herdr-app/claude-mods" } }
```

## Watch out

- Guard `init` with `checking()`: `herdr-app check` runs it for real, and `hc send` would type
  into live terminals.
- Type only into a bare shell: the foreground process must be the terminal's own `pid`. Never
  into a terminal that wasn't restored unless the person asked from the palette.
- `SessionStart` fires again on every compaction; the labels are rewritten with the same
  session, and `CLAUDE_PROJECT_DIR` keeps the folder from following the session's `cd`s.
- A Claude that starts while the machine is busy asks the terminal once, as it starts, whether
  it takes state reports, and gives up after 2s, never to report. That is why chats start one
  at a time, each after the one before has `reported`, 20s at most.
- The session must look like a UUID before it goes on a command line; the folder is quoted
  with single quotes (a `'` inside becomes `'\''`). The line uses `cd … && …`, so the shell
  must take `&&`, and `claude` must be on that shell's PATH.
- The transcript check runs on this computer (`exec` without `on`): a chat on another machine
  whose transcript path doesn't exist here comes back as a new Claude.
- `label.sh` uses macOS's `plutil` to read JSON. It prints nothing and always exits 0.
- A chat already open when the Claude Code mod was set up has no labels until Claude starts
  again in that tab.
- Without the Claude Code mod nothing is labelled, and the mod does nothing.

## Done when

- `herdr-app check mods/resume-chats` passes, and nothing is typed anywhere during the check.
- With the Claude Code mod set up, a new `claude` in a Herdr tab gets `claude.session`,
  `claude.cwd`, `claude.transcript` and `claude.shell` labels (`hc get <t> --json`); `/exit`
  removes them.
- After a reboot (or a logout) with two chats open, each restored tab runs
  `cd '<folder>' && claude --resume <session>`, the second only once the first shows its state,
  and one toast says "2 chats picked up where they left off."
- A chat that never got a message comes back as a plain `claude` in its folder.
- Killing a chat's `claude` process leaves its shell and its labels; "Resume Claude chats" in
  the palette resumes it.
- "Resume Claude chats" with every chat running shows "No chat to resume: Claude is running
  wherever one was open."
- A chat resumed by its id from another folder (`claude --resume <id>` in `~/code/api`) comes
  back after a reboot in the folder it was started in.
