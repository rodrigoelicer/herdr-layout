# MCP Connectors

A small section near the bottom of the left sidebar, above Claude usage. It lists the MCP
servers Claude Code has for the project you're working in, which is the focused terminal's git
root. Each server shows its logo, its name and a coloured dot: green connected, amber connected
without tools, red failed. Servers that wait on a sign-in or are turned off fold into one line
under the list. It runs `claude mcp list` at most every 30 minutes per project, or when you
press refresh. A click on a server opens Claude Code's `/mcp` menu in a tab of its own.

![MCP Connectors](preview.png)

## What you see

- One block in the left sidebar (268 px wide), between the spaces list and Claude usage. Its
  height follows its content. Folded it is 35 px (7 px top padding, an 18 px header, 10 px
  bottom). Open it adds 4 px and the list's height, up to 240 px; past that the list
  scrolls. On a narrow sidebar it is 44 px.
- Background `chrome`, a 1 px `border` line along the top, 12 px side padding, 12 px text in
  the UI font.
- **Header**, 18 px:
  - a 12 px chevron in `dim` (down open, right folded);
  - "MCP connectors" in 11 px semibold `muted`;
  - how many servers are in use, in 11 px `dim`, or "4 · 1 with issues" in `ansi3` when some
    of those aren't fully connected;
  - on the right, "failed" in 11 px `ansi1` when the last check of this project failed
    (tooltip "The check failed: <error>");
  - an 18 px refresh button: a 12 px icon in `dim`, radius 4, `hover` background and
    `foreground` on hover. It spins, one turn every 900 ms, while this project is checked.
- **Server rows**, 20 px, parts 6 px apart, radius 4, `hover` background on hover:
  - a 6 px dot: `ansi2` connected, `ansi3` no tools, `ansi1` failed, `dim` waiting;
  - the server's 14 px logo;
  - its name in `foreground`, with a leading "claude.ai " removed from claude.ai's
    connectors;
  - then a word in 11 px: "no tools" in `dim`, or "failed" in `ansi1`.
  - Tooltip, four lines: the full name; where it is (a URL's origin, or the program it runs);
    its state ("Connected", "Needs sign-in", "Turned off", or the status text Claude Code
    printed); "Click: open /mcp".
- **Logos**: a brand's logo in its own colours, or a one-colour mark in the brand's colour
  (`foreground` for a brand whose colour is black). A server with no logo gets its name's
  first letter or digit, upper case, in a 14 px `border` square (radius 3, 9 px semibold
  `muted`).
- **Waiting line**, under the list when some servers wait: a 10 px chevron and "2 need sign-in
  · 1 off" in 11 px `dim` (`foreground` on hover). Its tooltip lists their names.
- **Empty list**: "Checking the servers…" (checking, or never checked), "Couldn't list them."
  (the check failed) or "None set up." (11.5 px `dim`).
- **Narrow sidebar** (narrower than 160 px): only "MCP 4", centred, 11 px, `ansi3` when some
  have issues, else `muted`. Its tooltip reads "MCP in ~/code/my-app: 4 in use", then one line
  per server.

## How it behaves

- **Following the project.** Every 2 s it looks at the focused terminal. When that is a local
  terminal in a folder it hasn't seen, it finds the folder's git root (`git -C <cwd> rev-parse
  --show-toplevel`) and follows that project. Outside git, the folder is a project of its own
  only when it has servers of its own: a `.mcp.json` in it, or local ones in `~/.claude.json`
  (`jq -e --arg p <cwd> '(.projects[$p].mcpServers // {}) | length > 0'`); any other folder
  (`~/Downloads`, `/tmp`) follows home, whose list it would show, so a `cd` there starts no
  check of its own. It starts at home.
  Terminals on other machines are ignored.
- **Checking.** It runs `claude mcp list` in the project's root when all of these hold: the
  window is visible, no check is running, and the project has no reading, or one 30 minutes
  old or more. A check may take up to 2 minutes. Only one runs at a time.
- **Keeping readings.** Readings are kept per project, the 8 most recent, in the mod's
  `localStorage`, with the project it follows and the fold. A restart or a switch back lists
  at once.
- **A failed check** is stored in that project's reading (`error`, `failedAt`), keeping the
  servers it had and when they were read, so it isn't retried every 2 s, and another project's
  failure doesn't hide it. "failed" shows until a check of that project works, and the refresh
  tooltip says "~/code/my-app: the check failed 2 min ago, last read 3 h ago."
- **Refresh** checks the project now. While any check runs it does nothing, and its tooltip
  says "Checking ~/code/my-app…". Otherwise the tooltip reads "~/code/my-app: checked 5 min
  ago. Check again" ("just now", "N min", "N h", "N d").
- **The header** (chevron and title) folds the section to the header alone, or opens it. The
  fold is kept.
- **The waiting line** lists those servers too when clicked, with logos at 45 % opacity and
  names in `muted`. A second click hides them. This isn't kept.
- **A click on a server** opens a tab "MCP · <project folder name>" in the shown space, in the
  project's root, running `claude /mcp`. If the shown space already has a named tab with that
  name, it is closed first, so the menu opens fresh. If the tab can't open, an error toast
  "/mcp not opened".
- **Size.** The mod sets its own block's height with `layout.resize`, only when it changes by
  more than 1 px.

## Built from

- **Layout** (`layouts/main-graph.json`): the block `sidebar-mcp`, `{ "mod": "mcp" }`,
  starting at `px: 120`, in the `sidebar` column. That column is `px: 268` (min 44, max 480,
  background `chrome`, `resizable: false`) and holds, top to bottom: `brand` (46 px,
  `workspace-chrome`), `sidebar-lists` (the spaces list, weight 1, min 90), `sidebar-mcp`,
  `sidebar-usage` (74 px, the `claude-usage` mod) and `sidebar-footer` (69 px,
  `workspace-chrome` with `{ "footer": true }`).
- **`mod.json`**: `{ "place": "none", "title": "MCP connectors" }`.
- **`main.js`**: one View with a 2 s timer.
  - It parses each trimmed output line with `^(.+?): (.*) - ([✔✓✗!⊘])\s*(.*)$`: name,
    target, mark, status. The name ends at the first ": ", so a plugin's server
    (`plugin:<plugin>:<server>`) keeps its colons. Other lines are skipped.
  - Marks: `✔` or `✓` connected; `✗` failed; `⊘` off; `!` with a status starting "Needs
    auth" is waiting on a sign-in; any other `!` is connected without tools.
  - Servers are sorted by name, ignoring case. A non-zero exit with no parsed lines counts as
    a failed check.
  - Where a server is: a URL's origin only, since a path or query can carry a key; else the
    command's first word.
- **Logos**: the first rule matching the lower-cased "<name> <where>" wins. "Tint" means a
  one-colour Simple Icons mark drawn with `svg()` in that colour; no tint means a full-colour
  Iconify logo drawn with `image()`.

  | Matches | File in `icons/` | Tint |
  | --- | --- | --- |
  | `gmail` | `gmail.svg` | |
  | `google calendar`, `calendarmcp.` | `google-calendar.svg` | |
  | `google drive`, `drivemcp.` | `google-drive.svg` | |
  | `google docs`, `docsmcp.` | `google-docs.svg` | `#4285F4` |
  | `google sheets`, `sheetsmcp.` | `google-sheets.svg` | `#34A853` |
  | `google slides`, `slidesmcp.` | `google-slides.svg` | `#FBBC04` |
  | `slack` | `slack.svg` | |
  | `linear` | `linear.svg` | `#5E6AD2` |
  | `notion` | `notion.svg` | |
  | `figma` | `figma.svg` | |
  | `asana` | `asana.svg` | |
  | `atlassian`, `jira`, `confluence` | `atlassian.svg` | |
  | `miro` | `miro.svg` | |
  | `sentry` | `sentry.svg` | `foreground` |
  | `vercel` | `vercel.svg` | `foreground` |
  | `cloudflare` | `cloudflare.svg` | |
  | `datadog` | `datadog.svg` | |
  | `hubspot` | `hubspot.svg` | `#FF7A59` |
  | `intercom` | `intercom.svg` | `foreground` |
  | `monday` | `monday.svg` | |
  | `box` (a whole word) | `box.svg` | `#0061D5` |
  | `excalidraw` | `excalidraw.svg` | `#6965DB` |
  | `semrush` | `semrush.svg` | `#FF642D` |
  | `sketchup` | `sketchup.svg` | `#005F9E` |
  | `higgsfield` | `higgsfield.svg` | |
  | `microsoft`, `outlook`, `sharepoint` | `microsoft.svg` | |
  | `aws` (a whole word) | `aws.svg` | `#FF9900` |
  | `anthropic.com`, `claude` | `claude.svg` | |

  Claude comes last: claude.ai's connectors live on anthropic.com, and other servers' names
  may mention Claude.
- **`herdr`**: `exec` (`git`, `claude`), `focused` (`terminal`, `cwd`), `layout` (its own
  block's size and the `sidebar` node's width), `run` with `layout.resize`, `tab.close` and
  `tab.new {name, folder, argv}`, `spaces` (the shown space's tabs), `theme`, `window`
  (`visible`), `home`, `notify`, `checking`. `localStorage` keys: `results`, `root`,
  `folded`. Elements: `svg(...).spin(900)`, `image()`, `on_size_change` on the list.
- **Programs**: `git`, and Claude Code's `claude` CLI.
- **Art**: `refresh.svg`, `chevron-down.svg` and `chevron-right.svg`, stroke icons drawn after
  Lucide (ISC, `LICENSES/Lucide-ISC.txt`). The 28 logos in `icons/` come from Iconify's logos
  set (https://github.com/gilbarbara/logos) and Simple Icons (https://simpleicons.org), CC0
  1.0 (`LICENSES/CC0-1.0.txt`). The brands are their owners' trademarks.
- **Keys**: none.

## Watch out

- `claude mcp list` dials every server. A check takes about 15 s and starts each stdio server
  once. Keep it to every 30 minutes per project, and never while the window is hidden.
- Run it in the project's root: project and local servers only list there.
- Never open `/mcp` in a chat the person has open: it would land in their draft. `/mcp`
  can't open on one server, so the click opens the menu in a tab of its own.
- Never show a URL's path or query: it can carry a key.
- The ids `sidebar-mcp` (its block) and `sidebar` (the column whose `size.px` under 160 means
  narrow) are written in the code.
- Resize only on a change of more than 1 px. Every resize is saved into the layout file. The
  240 px cap leaves the spaces list above its room.
- The list sits in a `flex_none` column inside the scrolling area and reports its own height
  with `on_size_change`. That is what the block is sized by, even while it is capped.
- The parsing depends on Claude Code's output. If that changes and no line matches, the list
  reads "None set up."
- It assumes `claude` and `git` on the PATH that `exec` sees.
- Under `herdr-app check` (`checking()`), it starts no timer and runs nothing.

## Done when

- `herdr-app check mods/mcp` passes.
- Focusing a terminal in a git repository with project MCP servers lists them within about
  15 s, and the header's count matches.
- A server that fails shows a red dot and "failed", and the header reads "N · 1 with issues"
  in amber.
- A server that needs a sign-in is folded into "1 need sign-in"; clicking that line lists it
  with a faded logo.
- A known brand shows its logo; an unknown name shows its initial in a grey square.
- Clicking a server opens a tab "MCP · my-app" running `claude /mcp` in the repository's root.
  A second click replaces that tab.
- Refresh spins while it checks, and its tooltip then says "checked just now".
- Folding shrinks the block to 35 px. After a restart the fold is kept and the last reading
  lists at once.
- Narrowing the sidebar under 160 px shows "MCP N" in a 44 px block.
- Moving to a terminal in another repository shows that repository's reading, or checks it.
