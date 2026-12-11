# Git Changes

Source control in the right drawer, as Cursor's Source Control panel lays it out. It shows the
focused terminal's repository and branch, its staged and unstaged files in two lists with
their line counts, and a commit box at the bottom. Hovering a file shows its buttons: stage,
unstage, discard. A click on a file opens its diff in a tab of the space, which follows the
file as it changes. Discarding, and staging a conflicted file, ask first in a dialog that
names the repository, the branch and the files. The rail's Changes button shows how many files
have changed, even with the drawer closed.

![Git Changes](preview.png)

Modified from Herdr's built-in `changes` mod (0.1.18), Apache License 2.0
(`LICENSES/Apache-2.0.txt`).

## What you see

One mod, two views: the list in the drawer and the diff tab.

**The list** fills the right drawer when the rail's Changes button is picked (the drawer is
368 px wide by default; that is the rail's). Fill `chrome`, text `foreground` at 13 px. Top
to bottom:

- **Head**, 26 px tall, 14 px side padding, 6 px gap, 11 px `dim` text: the repository's
  folder name and branch, `my-app · main` (`detached at 1a2b3c4` on a detached HEAD),
  truncated, with the repository's path as tooltip. At the right, the total lines added and
  removed across both lists: `+120` in `ansi2`, `−14` in `ansi1` (a true minus sign, U+2212),
  each only when above zero.
- **The lists**, scrolling, with a vertical scrollbar, 8 px side padding.
  - **Staged**, only when something is staged, then **Changes**, only when something changed.
    Each starts with a header row: 26 px, 6 px side padding, 11 px `muted` text, the title
    in semibold and its count in a pill (6 px side padding, 8 px corners, fill `raised`,
    10.5 px). While the pointer is on the header, its buttons show at the right.
  - A file row: 26 px, 6 px left and 4 px right padding, 6 px gap, 6 px corners. In order:
    the status letter in a 12 px column at 11 px; the 16 px Material file icon (shared by the
    `files-edit` mod; nothing until it is loaded); the file name (at most 170 px, truncated);
    its folder in 11 px `dim`, truncated; and at the right `+3` in `ansi2` and `−1` in
    `ansi1` at 11 px. While the pointer is on the row, the counts give way to its buttons.
  - Status letters: `M` modified in `blocked`; `A` added and `U` untracked in `ansi2`; `D`
    deleted and `!` conflicted in `ansi1`.
  - The file whose diff is open has the `selected` fill. Hover: `hover`.
  - Buttons: 22 px squares, 5 px corners, a 14 px icon in `muted` (`dim` and inert while a
    git command runs); hover fills `selected` and turns the icon `foreground`. Each has a
    tooltip. `plus.svg`: Stage, Mark resolved (a conflicted file), Stage all changes.
    `minus.svg`: Unstage, Unstage all. `undo.svg`: Discard changes, Delete file (an
    untracked one), Discard all changes.
  - With no files, one line (6 by 4 px padding, 12 px, `dim`): "Loading changes…", "No
    uncommitted changes", "No folder", "Not a git repository" or git's error.
- An 11 px `dim` line when over 1,000 files changed: "Showing the first 1,000 changed files".
- An 11 px `ansi1` line when a command failed: "Stage failed: …", "Unstage failed: …",
  "Discard failed: …" or "Commit failed: …".
- **Commit box**: 8 px side padding, 6 px above, 8 px below, 6 px gap. The message field is
  30 px tall, 7 px corners, fill `background`, 1 px border in `border` (`accent` while
  typing), 12 px text, placeholder "Commit message". The **Commit** button beside it is 30 px
  tall, 12 px side padding, 7 px corners, 12 px text: fill `solid` with `solid_foreground`
  text when it can commit, else fill `raised` with `dim` text. With nothing staged its tooltip
  says "Stage files to commit them". It reads "Working…" while a command runs.

**The diff tab**, one per space, named after the file (`app.ts`, or `app.ts (staged)`). Fill
`background`, 13 px.

- **Header**, 34 px, 12 px side padding, 8 px gap, 1 px bottom border in `border`: the
  file's folder in `dim` (truncated) and its name in `foreground` at 12 px, the path as
  tooltip; a chip, "Unstaged", "Staged", "Untracked" or "No changes left" (10 px `muted`,
  1 px `border`, 4 px corners, 6 by 1 px padding); then `+3` in `ansi2` and `−1` in `ansi1`
  at 11 px.
- **The diff**, in the terminal font and size (`settings().font_family`, falling back to
  "JetBrains Mono", and `font_size`). Rows are `ceil(size × 1.8)` px tall (20 px at 11 px).
  A hunk line (`@@ -12,7 +12,8 @@`) has 12 px side padding, fill `raised`, `dim` text. Each
  other line has a right-aligned line number in `dim` (the new file's number for added and
  unchanged lines, the old file's for removed ones), 10 px gap, then the text. Added lines
  are tinted `ansi2` at alpha `18`, removed lines `ansi1` at alpha `18`. Long lines scroll
  sideways; a vertical scrollbar runs on the right.
- Instead of the diff, a 12 px line with 12 px padding, in `dim` (`ansi1` for an error):
  "Pick a changed file in Changes", "Loading diff…", "This file has no uncommitted changes
  now." or "Cannot preview this diff (too large or unreadable): …". Inside the diff, single
  lines can say "Binary file changed", "No text diff available", "Binary file · no text
  diff" or "Cannot preview this file (binary, too large, or unreadable)".

## How it behaves

**Which repository.** The list shows the repository of the focused terminal's folder. While a
pane without a terminal has the keyboard, it uses the first terminal in that tab. In a file
tab (a `files-edit` editor alone in its tab) it uses the folder the file was opened from. In
the diff tab it stays on the repository of that space's last diff, else on the folder it last
showed in this space, else where the space is: for one asleep on its Home (`space-home`, no
terminals), where its first terminal last was (shared `space-home.spaces[<id>].place`), else the
space's folder, the one it was made in, which can be another project or home. It never takes a folder from another space,
since Stage all, Discard all and Commit act on it. A space on another machine is read there.

**Only a folder that is part of the repository.** Git answers with the nearest `.git` up the
tree, so a stray one in the home or desktop folder would claim every folder below it. The list
shows a repository only from its top folder or from a folder that has files in it, committed
or staged. From any other folder it reads "Not a git repository".

**The lists.** Each `git status` entry goes into the lists as Cursor does: a staged change
under Staged (`A`, `D` or `M`), a change in the working tree under Changes (`D` or `M`), an
untracked file under Changes as `U`, and a conflict (either side `U`, or `AA`, `DD`) under
Changes as `!`. A file changed again after staging is in both lists. Renames show as a
deletion and an addition. The line counts are Git's (`+` and `−` per file); untracked and
binary files have none.

**Refreshing.** The list reloads when anything in the repository changes (a folder watch, on
this machine), after each of its own commands, and every 10 seconds while the window is active.
It catches up when the window comes back. When `git status` is slow (500 ms or more), it waits
5 times as long, up to a minute, before the next one. While the drawer is closed or on another
tool, it still runs `git status` for the rail's count, but not the branch or line counts; those
are read once it shows again.

**Hover and click.** On a file in Changes: Discard changes (Delete file for an untracked one;
none on a conflict) and Stage (Mark resolved on a conflict). On a file in Staged: Unstage. On
the Changes header: Discard all changes (when any file isn't conflicted) and Stage all
changes. On the Staged header: Unstage all. A click on a file opens its diff. A file dragged
onto a terminal (not a deleted one) has its path typed there, quoted and without Enter, as into
Claude's prompt (`.drag_paths([<repo>/<path>], { on: <its machine> })`).

**Asking first.** Herdr's confirm dialog, 440 px wide, opens before:

- Discarding one file (190 px tall): "Discard changes?", "In my-app (main): The unstaged
  changes to src/app.ts will be lost. This can't be undone." For an untracked file: "Delete
  this file?", "In my-app (main): notes.md is untracked, so discarding it deletes it. This
  can't be undone."
- Discarding all: "Discard all changes?", "In my-app (main): The unstaged changes to 3 files
  will be lost, and 1 untracked file will be deleted. Staged changes stay. This can't be
  undone." then the files, one per line, indented two spaces, an untracked one followed by
  `(deleted)`. Conflicted files are left out.
- Stage all when there are conflicts: "Stage a conflicted file?" (or "Stage 2 conflicted
  files?"), "In my-app (main): Staging all changes marks this file resolved, conflict markers
  and all:" and the files.
- The dialogs list 12 files and then "and 5 more"; they grow 19 px per line from 190 px, up
  to 460 px.

**What the buttons run.** Stage: `git add`. Stage all: `git add -A`. Unstage: `git restore
--staged`, or `git rm --cached` before the first commit. Unstage all unstages the Staged
files by path, never with a bare `git reset`, which would also end a merge in progress.
Discard: `git restore` for tracked files, `git clean -f` for untracked ones; staged changes
stay. Commit: `git commit -m` with the message, staged files only; the field clears after
it. Enter in the field commits too; Esc leaves the field. One command runs at a time, and
the list reloads after each.

**An unsent message** is kept per repository (localStorage `messages`, keyed by machine and
repository root, written as it is typed): moving to another folder or space empties the field,
and coming back to that repository, from any of its folders and also after a restart, brings
the message back. A commit forgets it.

**The diff tab.** The first click on a file opens a tab in the space, named after the file,
and later clicks reuse it: it is selected and renamed to the new file. A staged file's diff
is HEAD against the index, an unstaged one's the index against the working tree, and an
untracked file shows whole, every line added. After each reload of the list the diff is asked
again, so it follows the file: it updates as the file changes, moves to Staged when the file
is staged (the tab becomes `app.ts (staged)`), and shows "No changes left" once the file is
committed or discarded. The tab shows the same diff after a restart.

**From Git Graph.** "Open Changes" in Git Graph's uncommitted-changes details sends
`git-changes.reveal`, and the list opens the drawer on Changes (`rail.changes`).

## Built from

**Layout.** The list is a block in the right drawer, the column `drawer`, which the `rail` mod
opens and closes:

```json
{ "id": "drawer-changes", "type": "block", "content": { "mod": "git-changes", "props": { "view": "list" } }, "size": { "px": 0 } }
```

The block ids `drawer-changes` and `drawer` are fixed in `list.js`: at 0 px either one means
"out of sight". The `view` prop is not read; any props without `space` make the list. The
diff tab is made by the list with `tab.new {name, mod: "git-changes", props: {space: <space
id>}}`, never by the layout. `mod.json` is `{ "place": "none", "cloned_from": { "name":
"changes", "version": "0.1.18" } }`.

**Files.**

- `main.js`: a copy whose props have `space` is that space's diff tab (`diff.js`), any other
  is the list (`list.js`).
- `list.js`: the list: which repository, `git status` and line counts, the buttons, the
  dialogs, the commit box, opening and following the diff tab, and the rail's count.
- `diff.js`: the diff tab. Its rows are a `v_virtual_list`, so only the rows on screen draw,
  inside a sideways scroll area as wide as the longest line (at least 300 px); a character is
  `size × 0.64` px wide, a wide (CJK, emoji) glyph two columns, and tabs go to 4-column stops.
- `common.js`: the read-only git flags, the literal-path flag, the diff requests and the diff
  tab's name.
- Art: `changes.svg` (also the rail's Changes button and a diff tab's icon in `tabs-graph`),
  `plus.svg`, `minus.svg`, `undo.svg`, drawn after Lucide (ISC), with `svg()` so they take
  the text colour.

**`herdr` functions.** `props`, `nextCommand`, `spaces`, `panes`, `focused`, `layout`,
`theme`, `settings`, `window`, `shared`, `setShared`, `exec`, `readTextFile`, `watchFolder`,
`openOverlay`, `run`. From `gpui-kit`: `View`, `div`, `svg`, `image`; from `gpui-base`:
`v_flex`, `h_flex`, `InputState`, `Input`, `Scrollbar`, `v_virtual_list`.

**Commands it runs.** `tab.new {name, mod: "git-changes", props: {space}}`, `tab.select {id}`,
`tab.rename {id, name}`, `pane.rename {pane, name}`, `rail.changes`. Overlays: the shipped
`confirm` mod as a dialog, with props `{ title, detail, command }` (it runs `command` on
confirm).

**Commands it answers** (`nextCommand()`): `discard` and `stage-all` (sent by its dialogs as
`git-changes.discard` and `git-changes.stage-all`), and `reveal` (`git-changes.reveal`, from
Git Graph).

**Shared state.**

- `setShared("git-changes.count", n)`: the number of changed files (a file in both lists
  counts once), written only when it changes, since every write redraws every mod. The rail
  reads it.
- `shared("files-edit.slots")`, read: `{ [slot]: { pane, file, root } }`, which `files-edit`
  records for its editors, so a file tab has a folder.
- On `globalThis` (all mods share one VM): `Symbol.for("herdr.gitChanges.v1")`, the latest
  diff request per space id, ordered by a number the diff tab polls every 250 ms;
  `Symbol.for("herdr.fileIcons.v1")`, whose `api.iconPath(name, { light })` and
  `api.isLight(color)` come from `files-edit` (`light` when the theme's `chrome` is light);
  and `Symbol.for("herdr.repoStatus.v2")`, one `git status` per repository shared with the
  `files-edit` tree, so the two never run it twice for one change.
- `localStorage`: the list keeps the folder it last showed; each diff tab (per space, since
  its props are its own) the diff it last showed.

**Programs it runs.** Only `git`, in the repository on its machine:

- `status --porcelain=v1 -z --no-renames --untracked-files=all` (with `--no-optional-locks`
  and `-c core.fsmonitor=false`).
- `rev-parse --show-toplevel`, `rev-parse --show-prefix`, `rev-parse -q --verify HEAD:./`,
  `ls-files -z -- .`, `rev-parse --verify -q HEAD`, `branch --show-current`,
  `rev-parse --short HEAD`.
- `diff --cached --numstat -z --no-renames` and `diff --numstat -z --no-renames`.
- For the diff tab, `diff [--cached] --no-ext-diff --no-textconv --no-color -- <path>`.
- Reads add `--no-optional-locks -c core.fsmonitor=false -c diff.autoRefreshIndex=false`.
  Writes (`add`, `restore`, `rm --cached`, `clean`) add `--literal-pathspecs` and pass at most
  200 paths per call; `commit` doesn't, since git hands it to hooks (below). Each write may take
  up to 10 minutes (`exec`'s `timeout: 600000`; its default 30 s cut slow pre-commit hooks off
  as "Commit failed").

It reads untracked files to show them, and reaches no network.

**Keys.** None of its own.

**Works with.** `rail` (opens the drawer on `drawer-changes`, shows the count; commands
`rail.changes`), `files-edit` (file icons, file tabs' folders, the shared `git status`),
`git-graph` (sends `git-changes.reveal`), `tabs-graph` (shows `changes.svg` on the diff tab).

## Watch out

- The drawer's blocks must be at 0 px when not picked, never `hidden`: Herdr starts a copy
  only once it shows, and a hidden one hears no commands. At 0 px the list keeps the rail's
  count right with the drawer closed.
- `layout()` is searched for the ids `drawer-changes` and `drawer`. With other ids the list
  never knows it is out of sight and reads branch and line counts all the time.
- Reads must write nothing under `.git`: no index refresh, no lock, no fsmonitor cookie. The
  folder watch would see the write and start the next refresh, forever. Hence the read flags.
- Paths go to git with `--literal-pathspecs`, so a file named `:x` or `*.js` is that file, not
  a pattern. Never on `commit`: git passes it to hooks as `GIT_LITERAL_PATHSPECS=1`, and a
  pre-commit hook's own `git diff --cached -- '*.py'` would then match nothing and pass.
- Never unstage with a bare `git reset`: it ends a merge, cherry-pick or revert in progress,
  and a conflicted file loses its conflict.
- Without `files-edit` running, rows have no file icon at all (there is no plain fallback).
  The list watches for the icons for 30 seconds and redraws when they load; after that they
  show on its next redraw.
- The diff tab follows the file only after a full reload of the list, so not while the drawer
  is closed.
- One diff tab per space: the list looks for a `git-changes` pane among the space's tabs. The
  tab is never closed by the mod.
- Limits: the first 1,000 `git status` entries; 1,500 diff lines, each cut at 4,000 characters
  with "… (line truncated)"; an untracked file's first 400,000 characters and 1,500 lines; 12
  files named in a dialog.
- `--no-renames` everywhere: a renamed file is a deletion and an addition, in the lists, the
  counts and the diff.
- A folder on another machine is never watched: it is polled every 10 seconds.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/git-changes` passes.
- In a repository with an edited and an untracked file, the drawer on Changes shows
  `my-app · main` and the totals, and Changes lists the edited file with an `M` and its
  counts and the untracked one with a `U` in `ansi2`.
- Hovering a row swaps its counts for its buttons; Stage moves it to Staged, and Unstage moves
  it back.
- A click on a file opens a diff tab named after it, with the "Unstaged" chip, line numbers
  and rows tinted `ansi2` and `ansi1`. Staging the file keeps its diff open: the chip turns
  "Staged" and the tab `app.ts (staged)`. Editing the file from the terminal updates the diff.
- Discard on the untracked file asks "Delete this file?" with the repository and branch, and
  deletes it on confirm. Discard all lists the files.
- Commit stays on `raised` with `dim` text until there is a message and something staged.
  Enter commits, the field clears and the Staged list goes.
- The rail's Changes count matches the number of changed files, and keeps changing with the
  drawer closed.
- `git init` in a parent folder of a non-repository folder: the list there still reads "Not a
  git repository".
- With a merge conflict, the file shows a `!` in `ansi1`, has no Discard, its Stage button
  reads Mark resolved, and Stage all changes asks first.
- Git Graph's Open Changes opens the drawer on Changes.
