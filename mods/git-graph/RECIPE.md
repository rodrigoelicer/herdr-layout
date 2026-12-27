# Git Graph

A Git history panel in the style of Git Graph for VS Code. It shows the repository of the
terminal you are in: every branch drawn as coloured lanes, with branch, remote, tag and stash
labels on the commits, and the uncommitted changes as the newest row. A click opens a commit's
details right under its row, with its files as a tree; a click on a file shows its diff. A
right-click on a commit or a label gives Git's usual actions (checkout, merge, rebase, push,
stash and more), each asking first in a small dialog. In a folder that holds several
repositories it lists them instead (Manygit). In this setup the Git Graph chip (Cmd-G) opens it
in a pane to the right of the focused terminal and closes it again, and it can move into a tab
of its own.

It is [herdr-git-graph](https://github.com/rabeeh-ta/herdr-git-graph) by Rabeeh T A, MIT
(`LICENSE` in this folder, keep it), with local changes (listed under Built from).

![Git Graph](preview.png)

## What you see

The whole panel is one card: `theme.background`, a 1px `border` line, text 12.5, its corners
rounded like the panes' frame in the layout (10 here). Top to bottom:

1. **Header**, 42px, a line under it. On the left "Git" (13, semibold), then a chip with the
   checked-out branch: 22px high, `accent` text on `accent` at alpha `26`, a branch icon (a
   commit icon and "detached at 1a2b3c4d" on a detached HEAD). On the right, 24px icon buttons
   in `muted` that turn `foreground` on a `hover` background: Fetch (only with a remote; reads
   "Fetching…" while it runs), Refresh, Move to a tab, and Hide (a chevron pointing down; only
   in a layout section).
   "Update Graph" with a 6px `accent` dot shows first when a newer release is out, and a gear
   (Manygit's settings) only in Manygit or on "Not a git repository".
2. **Toolbar**, 34px. A Branches button (branch icon, "All branches", "Current branch", a
   branch's name or "3 branches", and a chevron). While some branches are picked it has an
   `accent` border and tint, and a 24px × beside it. Then two checkboxes, Remotes and
   Stashes (13px boxes, filled `accent` with a check when on), and at the far right a search
   button for the find bar.
3. **Find bar**, 34px, only while open: a field ("Find: message, author, hash or branch"), the
   count ("3 of 12", "No results" in `ansi1`), "Search older" when more history exists, ↑, ↓
   and ×.
4. **Column headings**, 24px, text 11 in `dim`: Graph, Description, Date. From 600px wide,
   also Author and Commit. Each column edge can be dragged (an 8px grip, `col-resize`
   cursor); a double-click puts that column back to its default.
5. **History**, a virtual list of 24px rows (rounded to whole screen pixels at any zoom):
   - Graph: lanes 12px apart after 6px of padding, 1.5px lines, curves where branches fork
     or merge. Lane colours in order: `ansi4`, `ansi2`, `ansi5`, `ansi3`, `ansi6`, `ansi1`,
     `ansi12`, `ansi10`, `ansi13`, `ansi11`, `ansi14`, `ansi9`. Each commit is an 8px dot in
     its lane's colour. HEAD is a ring, the uncommitted row a `dim` ring with a dashed `dim`
     line down to HEAD, a stash a ring around a 2px dot.
   - Labels, 18px high, rounded 5, a 1px border in the lane's colour, 11px monospace text
     with a 10px icon, names in full. The checked-out branch is filled with its lane colour,
     its text in `background`, semibold, with a check icon, and comes first. A remote branch
     on the same commit as its local one rides on that label as a second part ("origin").
     Other remotes have a cloud
     icon, tags a tag icon and `ansi3` text and border, stashes a stash icon in `muted`, a
     detached HEAD an `accent` "HEAD" label.
   - Description: the subject, truncated. Merges in `dim`, stashes and the uncommitted row
     ("Uncommitted changes (4)") in `muted`, HEAD's subject semibold.
   - Date: `30 Nov 2026 22:27` in local time, right-aligned, 11px monospace (the
     terminal font, `settings().font_family`, else JetBrains Mono), `dim`. Author in `muted`,
     Commit as 8 characters of the hash in monospace.
   - Row tints: HEAD's row its lane colour at alpha `14`; the selected row `selected`; find
     matches `accent` at `1c` and the current match at `47`; `hover` under the pointer.
   - The last row reads "Load 300 more commits" in `accent` while there is more history.
6. **Details**, inside the list right under the selected row: a box on `chrome` with
   `selected`-coloured edges, lines of 22px, text 12. The commit's lanes run on down its left.
   Left half: Commit, Parents (each a hash in `accent`, underlined), Author with the email in
   `accent`, Committer, Date (`Sat 05 Dec 2026 21:11:07 GMT-0300`, then `· 3h` in `dim` for
   the last 30 days), a blank line, and the whole message, wrapped. A stash adds "Stash:
   stash@{0}". Right half: the files, as a tree (folder icons; a folder holding only one
   folder shares its row, `components / session`) or as a list of paths (folder part in
   `dim`). A name is `ansi2` when added, `ansi1` (struck through) when deleted, `ansi1` when
   in conflict, `ansi3` otherwise, followed by `( +3 | -1 )` (`+` in `ansi2`, `-` in
   `ansi1`) or "(binary)", and an open button at the row's end. A 40px column at the far right
   holds three 20px icons: close, tree view, list view (the chosen view on `selected`).
7. **Diff strip**, only with a file picked: along the bottom, under a 6px grip (`row-resize`
   cursor, `accent` on hover). A 32px header with the file's path in monospace, the commit
   (8 characters, "Uncommitted changes" or the stash's name) and a close button. Then 20px
   rows in 11px monospace: line numbers in a 34px `dim` column, added lines on `ansi2` at
   alpha `18`, removed on `ansi1` at `18`, hunk headers on `raised`. Wide lines scroll
   sideways.

When there is no history to show, the middle holds a 46px rounded icon tile, a 14px title and
a line of help: "No folder", "Not a git repository" (with how deep it searched), "No commits
yet", "Can't read the history" or "Loading history…".

**Manygit**, in a folder that isn't a repository but holds some: the header reads "Manygit"
and "12 repos", with Fetch all, Refresh and a gear. The list is grouped by folder (26px
headings in `dim`, `api/` or `./`) with 34px rows: the repository's name, then a `blocked`
dot with its count of changed files, `↑2` in `ansi2`, `↓1` in `ansi1`, or "not pushed",
"upstream gone", "no remote", "fetch failed" in their colours, and on the right its newest tag
(when Show tags is on) and its branch with a branch icon. Opened, the header shows "‹ Manygit"
and the repository's name as a chip that drops the same list down (at most 260px) to switch.

## How it behaves

**Which repository.** It follows the focused pane: a terminal's live folder (on its machine,
for a remote space). A mod pane in a tab with a terminal uses that terminal; a file tab from
the Files editor uses the folder the file was opened from; any other mod pane keeps the
folder last shown in that space. A space asleep on its Home (`space-home`, no terminals) shows
where its first terminal last was (shared `space-home.spaces[<id>].place`), not the folder it
was made in. A copy opened in a tab (Move to a tab) stays on its folder, on its machine. The pane
beside the terminals follows the focused terminal of its own tab; while it has the keyboard
itself, the terminal last focused in that tab (else the one it was split from), so clicking into
the graph never switches it to another terminal's repository.
Switching back to a folder seen recently shows it at once (eight are kept) while it reads
again. Other spaces' folders are read ahead in the background, at most seven a pass and each
at most once in 10 minutes (with more folders open than are kept, each pass would otherwise push
out the last one's and read them all again); the pane beside the terminals reads ahead only its
own tab's terminals' folders, the only ones it can show.

**Staying current.** On this machine it watches the repository: a commit, checkout, fetch or
any ref change reloads the history; an edit in the working tree updates the uncommitted row,
at most every 1.5 s, and its open details and diff too, also when the changed files are the same
ones (an agent editing them). An untracked file's diff there is the whole file. Remote spaces are read again every 15 s. Its own git reads never wake the
watch. While its section is closed or its tab isn't shown (a tab copy or the pane beside the
terminals), or the window can't be seen (`window().visible` false), it reads nothing; within a second of
showing again it catches up.

**Clicks.**
- A click on a row opens its details under it; a click on the open row closes them. A click
  on a branch or remote label never opens details, so its double-click doesn't either; the
  pointer is an arrow over those labels and a hand elsewhere in the row.
- Double-click a branch label: checks it out. A remote label with no local branch: a dialog
  to create a tracking branch. A remote label whose local branch is on an older commit:
  fast-forwards that branch to it, then checks it out ("Fast-forward main to origin/main" on
  the checked-out one). A branch with commits of its own is never moved.
- In the details: a parent opens that commit (a toast "Not loaded yet" if it is further down);
  a folder folds; a file opens its diff; the open button opens the working-tree file in the
  Files editor in a tab of its own, Cmd/Ctrl-click on it opens it beside the terminals, and
  Cmd/Ctrl-click on the name opens it in a tab. For uncommitted changes the left side shows
  "N files changed in the working tree" and an "Open Changes" link that opens the Changes
  drawer.
- Scrolling to the end loads 300 more commits.
- Drag the diff strip's grip to set its height (kept); double-click it for the automatic
  height, which fills what the history leaves (at least 320 when the history is long, never
  under 120, always leaving room for 3 commit rows).

**Keys** (while the graph has the keyboard): ↑ and ↓ move the selection a row and open its
details (from HEAD when nothing is selected); held keys load files once the selection rests.
Cmd-F or Ctrl-F opens the find bar. Esc closes, in order: the find bar, the repository
picker, the diff, the details, then goes back to the Manygit list.

**Find** searches the loaded commits only: subject, author, email and ref names contain the
text, or the hash starts with it, ignoring case. Typing jumps to the first match, Enter to the
next, Shift-Enter to the previous; the list scrolls the match to its middle.

**Branches dropdown** (a 320px popup at the pointer): a field ("Type a branch to switch to"),
and while it's empty, "All branches" (ticked when none are picked, half-ticked otherwise),
"Current branch", then Local and, with Remotes on, Remote branches. Each tick applies at once
and is remembered per repository. Unticking the last pick, All branches, or the × beside the
button shows every branch again. Remotes on or off is per panel and not saved; Stashes is saved
for every copy.

Typing turns the list into a switcher: the Local and Remote branches whose names hold the text
(a branch icon, a cloud for a remote one; remote ones show whether or not Remotes is on, minus
those with a local branch of the same name). The first match that isn't checked out is
highlighted with "Enter" beside it; ↑ ↓ move it. A click or Enter checks a local branch out
("Switching…", then the popup closes; on a refusal it stays open with the toast), or opens a
remote one's "Checkout remote branch" dialog. The checked-out branch reads "current" and only
closes the popup.

**Right-click menus** (268px, at the pointer; ↑ ↓ Enter Esc work; deletes in `ansi1`):
- Commit: Add tag, Create branch, Checkout, Cherry pick, Revert, Merge into, Rebase on,
  Reset to this commit, Copy hash, subject or full message.
- Branch: Checkout, Delete, Merge into, Rebase, Push, Pull (its own label, when checked
  out with an upstream), Rename, Copy name.
- Remote branch: Checkout (as above), Merge into, Delete remote branch, Copy name.
- Tag: Delete, Push, Copy name. Stash: Apply, Pop, Create branch, Drop, Copy name or hash.
- Uncommitted row: Commit, Stash, Reset uncommitted changes, Show in Changes panel.
- Manygit row: New tab for up to three installed agents and a terminal tab in that
  repository, Pull, Push, Fetch (ordered by what its ↑/↓ asks for), Commit, Stash and Reset
  when it has changes, Open on the remote's host, Copy path, Copy branch name.

**Dialogs** (420px wide): a title, what it will do, name fields, ticks and a mode choice
(Reset: Soft, Mixed, Hard). A risky choice turns the confirm button `ansi1`. Push has Set as
upstream (on) and Force push (off; a lease that refuses when the remote has commits never seen
here). A refused push says why in words. Git's error stays in the dialog to fix and retry.
While git runs, the confirm button reads "Working…", dimmed and not clickable; a menu's rows
dim the same way while one of them runs. Success closes it with a toast ("Checked out main",
3 s) and every graph copy reloads. If HEAD, the branch or the stash list changed since the
menu opened, nothing runs and it asks you to refresh.

**Closing and Move to a tab.** Cmd-G (the chip) closes the pane beside the terminals and gives
the keyboard back to the terminal it was split from; so does the pane header's ×. Move to a tab
closes that pane and opens the graph in a new tab named `Git · my-app` on the repository (or
Manygit folder) it was showing, on its machine (props `{folder, on}`), or shows the one already
open by that name in the space; closing that tab is how it goes. Move to a tab shows in the
pane beside the terminals and in a copy whose layout block names itself in `props.hides`; Hide
(close a layout section) only in the latter.

**Manygit.** The folder is searched with `find` up to the scan depth (1 to 5, default 3; the
gear). Hidden folders, `node_modules`, `vendor`, `venv`, `__pycache__`, `dist`, `build`,
`target`, `site-packages` and `Library` are skipped; a home folder or anything above it is not
searched at all. At most 500 repositories. Rows update when a repository's refs or index
change, and every 15 s. Fetch all fetches 8 at a time without ever asking for a login, and
shows "Fetching 3/12…" then a toast. The gear's popup has Scan depth (a red border until it
is a number from 1 to 5) and Show tags.

**Update notice.** Once a day it asks GitHub for upstream's latest release. When it is newer
than 0.3.3, "Update Graph" opens a window with the release notes and a prompt to copy for your
Herdr agent; "Later" hides that release, "Stop checking" turns the check off for good.

## Built from

**Layout.** No block of its own: `graph-chip` opens it as a mod pane in the shown tab,
`pane.split { direction: "right", pane: <focused pane>, mod: "git-graph", props: { beside: <that pane> } }`,
so it gets the tab's pane frame (radius 10) and header.

**Props.** `beside`: the pane beside the terminals, holding the id of the pane it was split
from (or `true`). It learns its tab on its first frame, reads only while that tab is shown,
turns on Move to a tab, and answers `hide` (close its pane, focus that terminal) only in the
shown tab. `hides`: the id of a layout node this copy sits in (a section; unused in this
layout). It turns on the Hide and Move to a tab buttons and the `hide` command, and the copy
reads "shown" from that node's `hidden`. `folder`: a fixed folder (the tab copy); without it
the copy follows focus. `role`:
only for the mod's own overlays (`menu`, `dialog`, `update`, `settings`, `branches`), each with
its own props.

**`mod.json`**: `{ "place": "none", "focusable": true }`. Focusable lets `pane.go` move onto
the graph, and Herdr then sends it `focus`.

**Files.**
- `main.js`: one View; picks the part by `props().role`.
- `graph.js`: the panel: folder tracking, reads, watches, the table, details, diff strip,
  Manygit list, header and toolbar.
- `lanes.js`: lays commits on lanes (newest first, `--date-order`).
- `git.js`: no Herdr imports. Git argv, parsing of log, status and stashes, labels and their
  exact widths, hit-testing a press against labels, menus, dialog specs, validation, the
  commands each action runs, error wording, diff rows, find matches.
- `details.js`: lays out and word-wraps the inline details and the file tree or list.
- `find.js`, `branches.js`, `settings.js`, `menu.js` (and the `icon()` path helper),
  `dialog.js`, `update.js`: the find bar and each overlay.
- `act.js`: runs an action and toasts; opens its dialog; Show Changes.
- `execute.js`: the safety checks, then the git commands in order.
- `repos.js`: Manygit's search, status parsing, remote web URL, fetch argv.
- `copy-message.js`: reads a commit's full message for Copy.

**Herdr functions.** `spaces`, `panes`, `focused`, `layout`, `exec`, `watchFolder`,
`readTextFile`, `theme`, `settings`, `props`, `shared`, `setShared`, `openOverlay`,
`closeOverlay`, `home`, `notify`, `knownAgents`, `updates`, `nextCommand`, `run`; `fetch`;
`cx.open_url`, `cx.write_to_clipboard`; gpui-kit `div`, `svg`, `image`, `PathBuilder`,
`window.paint_path`; gpui-base `v_flex`, `h_flex`, `v_virtual_list`,
`VirtualListScrollHandle`, `Scrollbar`, `InputState`, `Input`, `TextView`.

**Commands it hears** (`nextCommand`): `find` (open the find bar), `focus` (take the
keyboard; a tab copy or a pane beside the terminals only while its tab is shown), `focus-tab`
(from the tab bar when a graph-only tab is selected; tab copies only), `hide`. **Commands it
runs:** `layout.hide`, `pane.close` and `pane.focus` (closing the pane beside the terminals),
`tab.new` (Move to a tab; New agent or terminal tab; the editor fallback), `git-changes.reveal`.

**Programs.** `git` (every read and action, always as an argv list, never a shell line; the
files a commit changed are read NUL-separated, `--name-status -z` and `--numstat -z`, so names
with accents, tabs or quotes come back as they are, not quoted),
`find` (Manygit), `env` (Fetch all), `test -f` (before opening a file). Network: one GET a day
to `https://api.github.com/repos/rabeeh-ta/herdr-git-graph/releases/latest`, no token. It
reads files in your repositories (untracked files, for their diff).

**Shared state.** `git-graph.columns`, `.details` (diff strip height), `.files` (tree or
list), `.stashes`, `.branches` (picks by `<machine>:<repo root>`), `.depth`, `.tags`,
`.update`, and the signals `.changed` and `.fetched`. It writes `files-edit.ask` and reads
`files-edit.slots` and `new-menu.agents`.

**Works with.**
- `graph-chip` (status bar chip, Cmd-G, palette): splits the pane beside the terminals off and
  sends `git-graph.focus`; closes it by sending `git-graph.hide`, which runs this mod's own Hide.
- `files-edit` (the Files tree and editor): the open button sets `files-edit.ask`
  `{ file, root, on, beside, n }`; if no Files tree takes it within 1.5 s, the graph opens
  `tab.new { mod: "files-edit", props: { slot, file, root, on } }` itself.
- `git-changes`: Open Changes and Show in Changes panel run `git-changes.reveal`, which opens
  the right drawer on Changes through the rail.
- `tabs-graph` (the tab bar): sends `git-graph.focus-tab` when a tab that is the graph alone is
  selected and shows `icons/graph.svg` on that tab.

**Art.** 33 icons in `icons/`, 24×24 stroke SVGs in `currentColor` so `svg()` tints them:
back, branch, check, cherry, chevron-down, cloud, commit, copy, fetch, file, folder,
folder-open, graph, list-tree, list, merge, open, plus, push, rebase, refresh, rename, reset,
revert, search, settings, stash, tag, to-tab, trash, x. Most are drawn after Lucide, ISC
(`icons/LICENSE-lucide.txt`). Show in Changes panel uses Herdr's shipped
`mods/changes/changes.svg`.

**Keys.** None in `keys.json`. Cmd/Ctrl-F, Esc, ↑ and ↓ are handled inside the panel. The
command `git-graph.find` exists to bind if you want it from anywhere.

**Local changes against upstream v0.3.3** (the rest is upstream):
- Find bar (`find.js`); ↑ and ↓ move the selection.
- Branches dropdown with per-repository picks and the ×, and typing in it switches branch
  (`branches.js`; upstream had an All/Current switch).
- Stashes in the graph with their menu (`git.js`, `execute.js`).
- Labels at full length; dates as `30 Nov 2026 22:27` in monospace and the long date in the
  details.
- Details inline under the row, tree or list, parents clickable (`details.js`; upstream had a
  strip at the bottom). The diff stays a strip.
- Remote-label checkout that fast-forwards the local branch; Pull on the checked-out label;
  a click on a branch label doesn't open details. Push above Pull, Rename beside Copy name.
- The confirm button and menu rows dim while git runs.
- Force push with lease, and refused pushes in words; the dialog body scrolls.
- The open button to `files-edit`; Open Changes through `git-changes.reveal`.
- `hides`: Hide and Move to a tab; `beside`: the pane beside the terminals; the `focus`,
  `focus-tab`, `hide` and `find` commands; `focusable`.
- Folder tracking for mod panes and file tabs; hidden copies read nothing; lane paths built
  once per row.
- The update prompt points at the setup repo's `scripts/update-git-graph.sh`, which merges a
  release into the local changes instead of copying over them.

## Watch out

- `window` in `graph.js` is GPUI's, which draws the lanes (`window.paint_path`). Import herdr's
  `window()` under another name (`window as appWindow`): imported as `window`, every row fails to
  draw and the history is empty, while `herdr-app check` still passes (it draws no list rows).
- A virtual list's rows can't hold handlers. The list reports only which row was clicked; the
  x of the press (kept from `on_mouse_down`, divided by the zoom) is matched to labels by their
  computed widths (`LABEL`: 6.6 per character, 5 padding, 13 icon, 6 gap) and to the details'
  columns. Draw labels at exactly those widths, in monospace, or clicks land on the wrong one.
- The details are rows of the same list (an 8px edge, n lines of 22px, an 8px edge), so the
  list takes a sizes array; text is wrapped in JS by estimated widths, a little wide on purpose.
- Build each row's lane paths once and keep them on the row. Herdr interrupts a renderer that
  runs long, and an interrupted one leaves the graph black until the next redraw.
- Zoom: Herdr 0.1.12 and later zoom list rows and their painted lines themselves; before that
  they were screen pixels. The mod reads `updates().app.version` once and scales either way.
  Rows are a whole number of screen pixels, or hairline gaps show at zoom 0.9.
- Read with `--no-optional-locks -c core.fsmonitor=false -c diff.autoRefreshIndex=false`, or
  every read touches `.git` and wakes the folder watch in a loop.
- A popup is as tall as its content, whatever height it opens with: a list that fills the rest
  (`flex_1`) has no height of its own, so the Branches popup states its height on its root
  (`props.height`), or it shrinks to the field.
- Walk `--branches --tags [--remotes] HEAD`, not `--all`: other tools' private refs show up as
  orphan commits.
- A linked worktree keeps its refs in the main checkout's `.git`: watch `git rev-parse
  --git-common-dir` too.
- Herdr allows 64 folders with pending watches. Manygit watches each listed repository's
  `.git`; past the limit the watch fails quietly and those rows update on the 15 s re-read.
- `<mod>.<command>` reaches shown copies only. A new pane (or a section that was hidden) starts
  its copy on its first frames, which is why graph-chip waits 150 ms before sending `focus`, and why the graph
  focuses its handle 30 ms after being asked.
- Colours get alpha by appending two hex digits (`t.accent + "26"`): this assumes the theme
  gives `#rrggbb`.
- Without `props.hides` or `props.beside` there is no Move to a tab. Without `files-edit`, the open
  button's fallback `tab.new` names a mod that isn't there. Without `git-changes`, Open Changes
  does nothing.
- The update window's prompt names `scripts/update-git-graph.sh` in the setup repo. Outside
  that repo, point it at however you keep these changes; copying a release over the folder
  drops them.
- Assumes `git` and `find` on each machine it reads (a remote space runs them there). Actions
  check HEAD and the branch first, but nothing locks out a terminal changing the repo between
  that check and the command.
- The history loads 300 commits a page; details list 500 files ("and N more"); a diff shows
  3,000 lines of at most 2,000 characters; an untracked file shows its first 400,000
  characters; Manygit lists 500 repositories.

## Done when

- `herdr-app check` passes on the folder.
- With a terminal in a repository focused, Cmd-G opens a pane to its right with its history, with
  coloured lanes, the checked-out branch's filled label first, and dates like
  `30 Nov 2026 22:27`.
- Editing a file adds "Uncommitted changes (1)" on top with a dashed line to HEAD within about
  2 s; a commit made in the terminal moves the labels without pressing Refresh.
- A click on a commit opens its details under it with the whole message and a file tree;
  the list icon switches to paths and stays switched; a click on a file opens its diff strip;
  Esc closes the diff, then the details.
- ↑ and ↓ move the selection with the details following; Cmd-F finds a word in a subject and
  Enter walks the matches.
- Picking one branch in the Branches dropdown shows only its history, still picked after
  switching folders and back; the × shows everything again.
- Typing part of a branch's name in the Branches dropdown lists it; Enter checks it out and the
  graph's header shows it as the current branch.
- A stash shows above the commit it was made on; right-click, Apply stash applies it.
- Right-click a commit, Create branch, typing a name: a toast, and the new label appears.
- Double-clicking `origin/main` while `main` is behind it fast-forwards `main` and checks it out.
- Focusing a terminal in `~/code`, which holds several repositories, lists them as Manygit;
  a click opens one, Esc comes back.
- Cmd-G again closes the pane and typing goes to the terminal; Move to a tab opens a
  `Git · my-app` tab with the graph and closes the pane.
