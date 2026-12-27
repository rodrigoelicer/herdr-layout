# Files Edit

A file tree in the right drawer that follows the focused terminal's folder, with an editor
for the files in it. Each file and folder has its Material Icon Theme icon (the ones VS Code
and Cursor show) and a git letter when it has changes. A click opens a file in a tab of its
own; Cmd-click opens it in a pane beside the terminals. A search field above the tree finds
any file in the folder by name or path. Cmd-F finds words in the open file. Edits are saved
with Cmd-S, and unsaved edits are
kept as drafts through closing the tab, quitting and reloads. Files dragged in from Finder are
copied into the folder they land on, and a right-click offers Reveal in Finder. A file or
folder dragged from the tree or the search onto a terminal has its path typed there, quoted and
without Enter, as into Claude's prompt.

![Files Edit](preview.png)

Modified from Herdr's built-in `files` mod (0.1.18), Apache License 2.0
(`LICENSES/Apache-2.0.txt`). The icons are Material Icon Theme's, MIT
(`LICENSES/Material-Icon-Theme-MIT.txt`).

## What you see

One mod, three views: the tree, the editor panes it opens, and a right-click menu.

**The tree** fills the right drawer when the rail's Files button is picked (the drawer is
368 px wide by default; that is the rail's). Fill `chrome`, text `foreground` at 13 px.
Top to bottom:

- **Head**, 26 px tall, 14 px side padding, 11 px `dim` text: the base name of the folder
  shown (`my-app`), truncated, with its full path as tooltip.
- **Search field**, only when there is a folder. 8 px margin at the sides, 6 px below. The
  field is 26 px tall, 6 px corners, 1 px border in `border` (`accent` while typing), fill
  `background`. Inside: a 13 px magnifier (`search.svg`, `dim`), the input at 12 px with the
  placeholder "Search files", and, once there is text, a 16 px "×" (tooltip "Clear (Esc)").
- **The rows**, scrolling, 8 px side padding. Each row is 26 px tall with 6 px corners and a
  6 px gap, left padding 6 px plus 14 px per level. In order: a 12 px chevron for a folder
  (`chevron-right.svg`, `chevron-down.svg` when open, in `dim`) or 12 px of space for a file;
  the 16 px Material icon in full colour; the name, truncated; a 7 px round `accent` dot when
  the file has unsaved edits; and an 11 px git letter: `A` (added or untracked) in `ansi2`,
  `D` (deleted) and `U` (conflicted) in `ansi1`, `M` (anything else) in `blocked`.
  Folders come first, then files, each by name. Dotfiles show; `.git` never does.
- The row of the file shown in this tab's editor pane has the `selected` fill. Hover: `hover`.
- With no rows, one 12 px `dim` line: "Loading files…", "No files", "No folder" or the error.
  When a limit was hit, an 11 px `dim` line under the rows: "File list limited to 500
  entries per folder and 5,000 total".

While the search field has text, **the results** replace the rows: the same 26 px rows (6 px
left padding), the icon, the file name, then its folder in 11 px `dim`, both truncated, then
the dot and the letter; the tooltip is the path. The result the keyboard is on has the
`hover` fill. Under them, as they apply: "Searching…", "No files match", "First 200 of
1,234 matches", "Folder too large: only part of it is searched".

**An editor pane** is a file tab, or a pane beside the terminals. Fill `background`, 13 px.

- **Header**, 34 px, 12 px side padding, 8 px gap, 1 px bottom border in `border`. On the
  left, at 12 px: the path from the folder it was opened from, the folder part `dim` and
  truncated, the file name in `foreground`; the full path as tooltip; "No file" when empty.
  On the right, as they apply: a 7 px `accent` dot (unsaved edits); a chip "Colours on" or
  "Plain text" (large files only); a chip "Read-only" whose tooltip says why; and the buttons
  "Revert" (fill `raised`) and "Save", "Saving…" while it saves (fill `solid`, text
  `solid_foreground`). Chips: 10 px `muted` text, 1 px `border`, 4 px corners, 6 by 1 px
  padding. Buttons: 24 px tall, 10 px side padding, 6 px corners, 12 px text, 0.88 opacity
  on hover.
- **Conflict bar** under the header when the file changed on disk under unsaved edits: fill
  `blocked` at alpha `1f`, "This file changed on disk since you opened it." at 12 px, and the
  buttons "Reload" and "Keep mine" (solid).
- **Gone bar**, the same look, when the file is no longer on disk (deleted, or moved away):
  "This file is gone from disk (deleted or moved)." with a "Restore" button that writes it back;
  with unsaved edits, "… Save makes it again with your changes; Revert drops them." and the
  header's Save and Revert. It goes once the file is back or saved.
- A red line (`ansi1`, 12 px) when a save fails: "Save failed: …".
- **Find bar** (Cmd-F), right above the editor: fill `chrome`, 1 px bottom border in `border`.
  A 34 px row, 12 px side padding, 6 px gap: the field (as the tree's search field: 26 px,
  6 px corners, `accent` border while typing, fill `background`, the magnifier, 12 px input,
  placeholder "Find"; it grows up to 420 px); a 22 px "Aa" toggle (tooltip "Match case", `selected`
  fill while on); the count at 11 px `dim`, at least 64 px wide: "3 of 12", "12 matches" (when
  none is picked yet), "10,000+" past the limit, or "No results" in `ansi1`; then 22 px buttons
  with 14 px `chevron-up.svg` (tooltip "Previous match (Shift-Enter, Shift-Cmd-G)") and
  `chevron-down.svg` ("Next match (Enter, Cmd-G)"), and "×" ("Close (Esc)"). Buttons: 4 px
  corners, `muted`, `hover` fill. Under that row, while a match is picked and the field has the
  keyboard, a 22 px line (4 px bottom padding) in the editor
  font at 12 px, `muted`: the match's line number in `dim`, then its line, cut to 48 characters
  before the match ("…" in front) with leading spaces dropped, the match on `accent` at alpha
  `4d` in `foreground`, and the rest truncated.
- **The editor**: Herdr's code editor, with line numbers, in the terminal font and size
  (`settings().font_family`, `font_size`). Syntax colours from the theme: keyword `ansi5`,
  string `ansi2`, comment `dim`, function `ansi4`, type `ansi3`, number `ansi1`, constant
  `ansi6`. Without a file, a 12 px-padded `dim` line instead: "Pick a file in Files",
  "Loading file…", "This file is no longer available", "Binary file · no text preview" or
  "Cannot preview this file (binary, too large, or unreadable)".
- The pane takes the file's name, and so does a tab that holds only this pane.

**The right-click menu** is a 200 × 40 px popup at the pointer: fill `popover`, 5 px padding,
12.8 px text. One item, "Reveal in Finder": 30 px tall, 8 px side padding, 9 px gap, 7 px
corners, a 14 px `folder.svg` in `muted`. The item the keyboard is on has `selected`; hover
has `hover`.

The same Material icons also show on file tabs (the `tabs-graph` mod) and in the Git Changes
list (`git-changes`), from this mod's lookup.

## How it behaves

**Which folder.** The tree shows the focused terminal's folder. While an editor pane has the
keyboard, it stays on the terminal last focused in that tab (or the tab's first terminal). In
a file tab, which has no terminal, it shows the folder the file was opened from; failing that
it stays where it was in that space. With nothing else (a space asleep on its Home,
`space-home`), it shows where the space's first terminal last was (shared
`space-home.spaces[<id>].place`), else the space's folder, the one it was made in. A space
on another machine is listed there. Each folder remembers which subfolders were open, until
Herdr quits.

**The tree.** A click on a folder opens or closes it; closing one closes its subfolders too.
A folder is listed the first time it opens. Files get their git letter from `git status`;
folders get none. The tree reloads when anything in the folder changes (a folder watch, on
this machine), and every 10 seconds while the window is active. It catches up when the window
comes back. When `git status` is slow (500 ms or more), it waits 5 times as long, up to a
minute, before the next one. While the drawer is closed or on another tool it reads nothing:
a change the watch sees is only noted, a focus change doesn't read the new folder, and both are
read once the tree shows.

**Opening a file.** A click opens it in a new tab named after it, or goes to the tab that
already shows it (a tab whose only pane is an editor on that file). Cmd-click or Ctrl-click
shows it beside the terminals instead: in this tab's editor pane if the tree made one, which
swaps to the new file, else in a new pane split to the right of the focused pane (or of the
tab's first pane). The keyboard stays where it was; a click into the editor takes it. A pane
that switched files remembers the last one through a restart.

**Search.** Typing searches every file in the folder, also in folders the tree hasn't opened.
In a git repository the list is Git's (tracked and untracked, without what `.gitignore`
hides); elsewhere it is every file outside `.git` and `node_modules`. Each word of the query
must be in the file's path, in any case. The best matches come first, by where the last word
falls: the whole file name, or the name up to a dot; the start of the name; inside the name;
only in the folders. Within each, shallow and short paths come first. Deleted files are left
out. Up to 200 results show. Up and Down move through them (wrapping), Enter opens the one
highlighted, Cmd-Enter opens it beside the terminals, and either clears the search. Esc or
the "×" clears it and gives back the tree. A click on a result opens it as a click in the
tree does. The search clears itself when the tree moves to another folder. The file list is
read when a search first needs it and again after the folder changed, at most every 10 times
what the last read took (2 seconds at least).

**Editing.** A file on this Mac can be edited. Cmd-S or Ctrl-S saves it (Save in the header
too); Revert drops the edits and reloads it. Tab inserts the file's own indentation (tabs,
2 or 4 spaces, guessed from the file; Python defaults to 4). A file with CRLF endings is saved
with CRLF. Read-only, with the chip and its reason: a file on another machine ("Files on
another machine are read-only"), one over 400,000 characters or about 1 MiB ("Too large to
edit here: only part of it is loaded"; the editor shows the first 400,000 characters and
"… (file truncated)"), and one with mixed line endings. A file over 30,000 characters opens
without colours so typing stays fast; its chip turns them on or off (it keeps the text and
selection, not the undo history).

**Find.** Cmd-F or Ctrl-F, while an editor pane has the keyboard, shows the find bar with the
keyboard in its field; read-only files too. A selection on one line (200 characters at most)
becomes the query; what the field holds is selected, so typing replaces it, and Cmd-F again
selects it again. Typing picks the first match at or after where the cursor was, wrapping, and
the editor selects it and scrolls it into view. The search is plain text, ignoring case until
"Aa" is on. Herdr's editor draws its selection only while it has the keyboard, so while the
field has it the bar's second line shows which match it is. Enter hands the editor the
keyboard with that match selected (drawn in the line itself); from there Enter and Shift-Enter
go to the next and previous match, wrapping, as long as the selection is still the match shown
(once it isn't, Enter is a new line again). Cmd-G and Shift-Cmd-G do the same from the field or
the editor, and so do the arrow buttons. Enter in the field after a match is already drawn, or
Shift-Enter, goes on to the next or previous one. Cmd-F goes back to the field to type. Esc (in
the field or in the editor) or the "×" closes the bar and gives the editor the keyboard, the
match selected. After an edit, the keys go from the cursor. The bar stays open when the pane switches files. At
most 10,000 matches are counted.

**Following the disk.** An open file with no edits follows the disk at once (a watch on its
folder), and is checked again every 30 seconds (10 without a watch) and when the window comes
back. With edits, a change on disk shows the conflict bar: Reload takes the disk's version,
Keep mine saves over it. A save only writes if the file is still what was read; if it moved
meanwhile, the conflict bar shows instead.

**Drafts.** Every second, unsaved edits are kept as a draft, saved to
`.files-edit-drafts.json` in Herdr's home folder. Closing the pane, switching it to another
file, quitting or a reload keeps them; opening the file again brings them back, with the
conflict bar if the file changed since. Two editors on one file don't fight: the one showing
the draft owns it, and the other one is read-only (the "Read-only" chip, tooltip "Being edited in
another pane: …") and shows the disk until the first saves or closes, then takes it up. Edited
in both, each pane's edits would overwrite the other's draft, and only the one closed last
would be kept.
A file with a draft that is gone from disk (an agent deleted or renamed it) still opens, from the
draft, on the gone bar, and Save makes the file again (written only if nothing is there yet); if a
file appears at that path meanwhile, the draft opens on the conflict bar instead.

**Closing.** Cmd-W closes the tab and Cmd-Shift-W the pane, as anywhere; with the `tabs-graph` bar
in the layout they go through it (`tabs-graph.close`, `tabs-graph.close-pane`), which asks before a
tab closes. On an editor with
unsaved edits they first ask, in Herdr's confirm dialog (420 × 190): "Close notes.md?",
"It has unsaved changes. They are kept as a draft: opening the file again brings them back."
(for a file gone from disk: "It has unsaved changes and its file is gone from disk. They are kept
as a draft, which opens only if a file is at this path again: Save first to make the file."

**Drop from Finder.** Files and folders dropped on a folder row are copied into it; on a file
row, into the folder it is in; anywhere else on the panel, into the folder the tree shows. A
toast says "Copied notes.md to my-app" (or "3 items") and the folder opens to show them. A
name already there is left alone and a dialog asks (440 × 190): "Replace notes.md?", "my-app
already has an item named notes.md. Replacing can't be undone." Copying a folder into itself
is refused with a warning toast. Dropping on a folder on another machine is refused: "Dropped
files can only be copied into a folder on this Mac."

**Dragging to a terminal.** Every row of the tree and of the search's results, except a file
git lists as deleted, is a drag source (`.drag_paths([<full path>], { on: <its machine> })`):
dropped on a terminal, Herdr types its quoted path there without Enter (a local file dropped on
another machine's terminal is copied there first). A click still opens it; a drop anywhere
else does nothing.

**Right-click.** On a row, a result or the head, the menu opens for that file or folder. Up,
Down and Enter pick, Esc closes. Reveal in Finder shows it selected in Finder, or a toast says
why it couldn't. There is no menu for a folder on another machine.

## Built from

**Layout.** The tree is a block in the right drawer, the column `drawer`, which the `rail` mod
opens and closes:

```json
{ "id": "drawer-files", "type": "block", "content": { "mod": "files-edit", "props": { "view": "tree" } }, "size": { "weight": 1 } }
```

The block ids `drawer-files` and `drawer` are fixed in `tree.js`: at 0 px either one means
"out of sight". The `view` prop is not read; any props without `slot` or `menu` make a tree.
Editor panes and the menu are made by the mod itself, never by the layout. `mod.json` is
`{ "place": "none", "cloned_from": { "name": "files", "version": "0.1.18" } }`.

**Files.**

- `main.js`: picks the part by `props()`. `{ menu: { path } }` is the menu popup,
  `{ slot, file, root, on }` is an editor pane, anything else is the tree. Every copy calls
  `loadIcons()` and passes `nextCommand()` to its part.
- `tree.js`: the tree, the search, opening files, drops and the git letters.
- `editor.js`: an editor pane: `EditorState` and `Editor` from `gpui-base`, saving, drafts,
  conflicts, its header, and naming its pane and tab.
- `menu.js`: the right-click menu.
- `search.js`: the shell script that lists the folder, and the ranking.
- `drop.js`: the shell script that copies dropped paths and reports each one as
  `copied`, `same`, `exists`, `inside` or `failed`.
- `common.js`: what the tree and the editors share: drafts and their file, the editor slots,
  the open requests, line-ending and size checks, the language map (`ts`, `tsx`, `mts`, `cts`,
  `jsx`, `mjs` as `js`; `toml` as `yaml`; `jsonc` as `json`; `svelte`, `vue` as `html`; any
  other extension as itself).
- `icons.js`: the Material icon lookup.
- Art: `chevron-right.svg`, `chevron-down.svg`, `chevron-up.svg`, `folder.svg` (Lucide, ISC), `file.svg`,
  `search.svg`, drawn with `svg()` so they take the text colour. `folder.svg` is also the
  rail's Files button.

**Icons.** `material/` holds Material Icon Theme 5.40.0: 1,256 SVGs in `material/icons/` and
`material/map.json` (about 225 KB). `scripts/update-file-icons.py [version]` replaces both
with another release from Open VSX, along with `LICENSES/Material-Icon-Theme-MIT.txt`.
`map.json` has `file`, `folder`, `folderExpanded`, the sections `fileNames`,
`fileExtensions`, `folderNames`, `folderNamesExpanded`, the same four under `light`, and
`version`. The lookup works as VS Code's: a file by its whole lowercase name, then by its
dotted endings, longest first (`test.ts` before `ts`), else `file`; a folder by its lowercase
name, else `folder`; an open folder by `folderNamesExpanded`, else `<icon>-open`, else
`folder-open`. When the theme's `chrome` is light (luminance 0.2126 r + 0.7152 g + 0.0722 b
over 140), the `light` section is tried first. Icons draw with `image()` at 16 px. Until
`map.json` is read, the plain `folder.svg` and `file.svg` show at 14 px in `muted`.

**`herdr` functions.** `props`, `nextCommand`, `spaces`, `panes`, `focused`, `layout`,
`theme`, `settings`, `window`, `shared`, `setShared`, `exec`, `readTextFile`,
`writeTextFile` (with the expected text, so a save never overwrites a change),
`watchFolder`, `appHome`, `checking`, `openOverlay`, `closeOverlay`, `notify`, `run`.
From `gpui-kit`: `View`, `div`, `svg`, `image`; from `gpui-base`: `v_flex`, `h_flex`,
`InputState`, `Input`, `ScrollHandle`, `Editor`, `EditorState`. Find selects a match with
`EditorState.set_selected_range`, which also scrolls the editor to it.

**Commands it runs.** `tab.new {name, mod: "files-edit", props}`, `tab.select {id}`,
`pane.split {direction: "right", pane, mod: "files-edit", props}`, `pane.focus {pane}` or
`{terminal}`, `pane.rename {pane, name}`, `tab.rename {id, name}`, `tab.close`, `pane.close`.
Overlays: the shipped `confirm` mod as a dialog, with props `{ title, detail, command }`
(it runs `command` on confirm), and itself as a popup (`kind: "popup", at: "pointer"`).

**Commands it answers** (`nextCommand()`): `close`, `close-pane`, `find`, and `replace` (sent
by the Replace dialog as `files-edit.replace`).

**Shared state.**

- `shared("files-edit.slots")`: `{ [slot]: { pane, file, root } }`. A mod pane isn't told
  its own pane id, so each editor carries a random `slot` in its props, and the tree records
  which new `files-edit` pane that slot became (it looks for 5 seconds). `git-changes`,
  `git-graph` and `tabs-graph` read it to find a file tab's file and folder.
- `shared("files-edit.open")`: `{ slot, file, root, on, n }`, the tree asking an editor pane
  to show another file.
- `shared("files-edit.ask")`: `{ file, root, on, beside, n }`, another mod (Git Graph's
  "Open in editor") asking the tree to open a file as a click would. The tree clears it;
  one older than 10 seconds is ignored.
- On `globalThis` (all mods share one VM): `Symbol.for("herdr.filesEdit.v1")` (drafts, open
  editors), `Symbol.for("herdr.fileIcons.v1")` (the icon map and `api: { iconPath, isLight,
  ready }` for mods that can't import this one's files), and
  `Symbol.for("herdr.repoStatus.v2")` (one `git status` per repository, shared with
  `git-changes`).
- `localStorage` in an editor pane (per pane, since its props are its own): the file it
  switched to.

**Programs it runs.** `git rev-parse --show-toplevel`, and
`git --no-optional-locks -c core.fsmonitor=false status --porcelain=v1 -z --no-renames
--untracked-files=all` in the repository's top folder. `sh -c` to list a folder (up to 501
entries), and for the search `git ls-files -z --cached --others --exclude-standard` or
`find`, cut at 4,000,000 bytes by `head -c`, with a 20-second timeout. `sh -c` with `cp -R`,
`rm -rf` and `mv` for drops (10-minute timeout). `open -R <path>` for Reveal in Finder. On
Windows only, PowerShell's `Get-ChildItem` to list a folder.

**Files outside its folder.** It reads and writes the files the person opens, and writes
`.files-edit-drafts.json` in Herdr's home. It reaches no network.

**Keys** (`keys.json`), so Cmd-W and Cmd-F reach the mod while one of its copies has the keyboard:

```json
"mod:files-edit": { "cmd-w": "files-edit.close", "cmd-shift-w": "files-edit.close-pane", "cmd-f": "files-edit.find" }
```

While the editor or the find field has the keyboard, keys.json never sees Cmd-F: gpui-base's
text bindings come first. So the editor installs its own with `cx.bind_keys`, all in context
`FilesEditor > Input`: `cmd-f` → `files_edit_find`, `escape` → `files_edit_find_close`,
`enter` / `shift-enter` → `files_edit_find_next` / `_prev`, and `cmd-g` / `cmd-shift-g` →
`files_edit_find_next_g` / `_prev_g`. It answers them with `on_action` on its root
(`key_context("FilesEditor")`), and hands a key that isn't find's back with `cx.propagate()`, so
the next binding (gpui-base's Enter or Escape, the layout's Cmd-G) gets it. It also takes
Cmd-F and Ctrl-F in `on_key_down`. Opening the bar twice changes nothing.

**Works with.** `rail` (opens the drawer on `drawer-files`; command `rail.files`),
`git-changes` and `tabs-graph` (use the icon lookup and the slots), `git-graph` (sends
`files-edit.ask`). Without the rail, the block can sit anywhere with a size.

## Watch out

- The drawer's blocks must be at 0 px when not picked, never `hidden`: Herdr starts a copy
  only once it shows. A tree that never started can't take Git Graph's requests, and until
  some copy of this mod starts, the tab bar and Git Changes have no file icons.
- `layout()` is searched for the ids `drawer-files` and `drawer`. Other ids don't break
  anything, but the tree then keeps reading the disk while out of sight.
- Herdr's `readTextFile` reads at most 1 MiB. That is why a file near it is read-only (a save
  would write the cut text), why the drafts file keeps only the newest drafts that fit in
  900,000 bytes (the rest stay in memory), and why `map.json` must stay under 1 MiB (the
  update script refuses a larger one). Drafts older than 30 days are dropped.
- The drafts file keeps each draft's text and only a hash of the file it started from
  (FNV-1a over UTF-16 code units, plus the length). That is how a reopened draft knows the
  file moved.
- An editor tab made by Git Graph's fallback (when no tree took the request within 1.5 s) has
  a slot the tree never recorded. The file opens and edits fine, but the tree can't find that
  tab again (a click opens a second one), and Cmd-W there doesn't ask first, or does nothing
  while no tree runs.
- One drop event reaches both the row and the panel behind it. The row's comes first; a second
  drop within 200 ms is ignored.
- The tree's letters are its own: untracked files show `A`, conflicted ones `U`. Git Changes
  uses `U` for untracked and `!` for conflicted. The tree also takes the nearest `.git` up the
  tree, even a stray one; only Git Changes checks that the folder belongs to it.
- Limits: 500 entries per folder and 5,000 rows in all, 40 levels deep; git letters for the
  first 5,000 changed files; 200 search results shown; 400,000 characters in the editor;
  10,000 find matches counted.
- `EditorState` draws no selection without the keyboard, and has no way to mark more than one
  range: find shows one match at a time, and says which in its own bar. An `InputState`'s
  `set_value` sends no `change`, so the bar searches again itself after setting the query.
- Inside any `Input` (the editor too), gpui-base binds Cmd-F to its own search, which Herdr
  doesn't show, and Escape to its own. Key bindings run before `on_key_down`, and the deepest
  context wins, so a keys.json entry or a key handler never gets those keys there; only a
  binding scoped under the editor's own context does. Escape and Cmd-G with the bar shut, and
  Enter unless the selection is the match shown, are passed on (`cx.propagate()`); a handler
  that throws passes its key on too, so Enter can't stop typing new lines.
- Find's offsets come from a regular expression over `value()` (the query escaped, `gi` or `g`),
  not from `toLowerCase()`, which can change a text's length and shift every offset after it.
- Reveal in Finder, and the drop script's `cp`, `rm` and `mv`, assume macOS. A folder on
  another machine is listed with `sh` there (PowerShell if it has no `sh`), and never watched:
  it is polled.
- `herdr-app check` runs `init()` for real, so the tree lists a folder and runs git there.
  The drafts file is never written during a check (`checking()`).

## Done when

- `herdr-app check ~/.config/herdr-app/mods/files-edit` passes.
- With the drawer on Files, the head names the focused terminal's folder and the rows list it,
  folders first, each with its Material icon (`package.json` the `nodejs` icon, `src` the
  `folder-src` icon, `folder-src-open` once open). Focusing a terminal in another folder
  moves the tree there.
- A click on a folder turns its chevron down and shows its contents 14 px further in.
- `touch new.txt` in a repository's terminal makes `new.txt` appear at once with an `A` in `ansi2`;
  editing a tracked file gives it an `M` in the `blocked` colour.
- A click on a file opens a tab named after it; clicking it again from another tab goes back
  to that tab. Cmd-click opens a pane to the right of the terminal and leaves the keyboard in
  the terminal; Cmd-click on another file swaps that pane's file.
- Typing in the editor shows the accent dot in the header and on the tree row, with Revert and
  Save. Cmd-S saves and the dots go.
- Changing the file from the terminal while it has edits shows the conflict bar; without
  edits the editor just follows.
- Cmd-W on an edited file asks first. Closing anyway, then opening the file again, brings the
  edits back. So does quitting and reopening Herdr.
- Typing `main` in the search lists files named `main.*` before `domain.ts` and before files
  under a `main/` folder, including ones in folders the tree hasn't opened. Down and Enter
  open a result; Esc gives the tree back.
- A file dropped from Finder on a folder row is copied there with a toast, and the folder
  opens. Dropping it again asks before replacing.
- A right-click on a row and Reveal in Finder shows the file in Finder.
- In an editor, Cmd-F shows the find bar; typing `needle` selects the first one after the
  cursor and scrolls to it, the count reads "1 of N" and the bar's second line shows its line.
  Enter selects it in the editor, drawn in its line, and the second line goes; Enter and
  Shift-Enter then go through the rest, wrapping. Clicking elsewhere in the text, then Enter,
  types a new line. With "Aa" on, `NEEDLE` finds only that case. Esc closes the bar with the
  match selected in the editor.
- File tabs and the Git Changes list show the same icons as the tree.
