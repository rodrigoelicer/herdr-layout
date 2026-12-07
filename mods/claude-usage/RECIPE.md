# Claude Usage

At the bottom of the left sidebar, the Claude plan's two usage limits: the 5-hour session and
the week. Each is a thin orange bar with the share used (red from 90 %) and when it resets.
Claude Code reports the figures after each reply. A small Claude Code mod that comes with this
one, `usage-feed`, writes them to a file this mod watches, so the figures move once a session
answers. A reading older than 15 minutes says its age. A link icon opens claude.ai's usage
page.

![Claude Usage](preview.png)

## What you see

- One block, 74 px tall, in the left sidebar, under the MCP connectors and above the
  sidebar's footer. Background `chrome`, a 1 px `border` line along the top, 12 px side
  padding, 7 px at the top, 12 px at the bottom, 3 px between lines, 12 px text in the UI font.
- **Header**, 18 px:
  - "Claude usage" in 11 px semibold `muted`;
  - when the reading is 15 minutes old or more, its age, "20 min ago", in 11 px `dim`.
    Tooltip: "Last reading 20 min ago: no Claude Code session has replied since.";
  - an 18 px link button on the right: a 12 px external-link icon in `dim`, radius 4,
    `hover` background and `foreground` on hover. Tooltip: "Open claude.ai's usage page".
- **Two rows**, 18 px each, parts 8 px apart:
  - the label, 34 px wide, in `muted`: "5 h" and "Week";
  - the bar, filling the middle: a 5 px track in `border`, radius 3. The fill is `#D97757`
    (Claude's orange) at the share used, at least 2 % wide so a sliver shows. From 90 % it is
    `ansi1`;
  - the share, 32 px, right-aligned: "42%" in `foreground`, or `ansi1` from 90 %;
  - the reset, 72 px, 11 px `dim`: "in 2 h 15 m" within a day ("in 45 min", "in 3 h"), and
    further off the day and time, "Mon 09:00".
  - Tooltip: "5-hour session: 42% used. Resets in 2 h 15 m (<full local date and time>)." or
    "Weekly: 42% used. Resets on Mon 09:00 (…)."
- A window whose reset time has passed shows an empty track, "–" and "reset", in `dim`.
  Tooltip: "5-hour session: reset at 14:00, no reading since."
- Before any reading: "Shows after Claude Code's next reply." in 11.5 px `dim`. A window
  missing from the reading has no row.
- **Narrow sidebar** (narrower than 160 px): only the two percentages, stacked and centred,
  11 px (`muted`, `ansi1` from 90 %, "–" in `dim`). The tooltip joins the rows' tooltips, or
  reads "Claude usage shows after Claude Code's next reply."

## How it behaves

- **Claude Code's side.** After each main-thread turn, and when a limit moves a whole point,
  Claude Code raises `session.measure`. The `usage-feed` hook then writes
  `~/Library/Caches/herdr-claude-usage/limits.json`:

  ```json
  {"at":1796658300000,"windows":[{"kind":"five_hour","percentUsed":42,"resetsAt":"2026-12-07T18:00:00Z"},{"kind":"seven_day","percentUsed":17.5,"resetsAt":"2026-12-11T09:00:00Z"}]}
  ```

  `at` is milliseconds since the epoch, `percentUsed` runs 0 to 100 (at most one decimal),
  and `resetsAt` is an ISO 8601 time, which may be missing. It writes only when the session
  has limits to report: none off a subscription, or before the first response. Every session
  writes the same file and the latest wins, since the limits are the account's.
- **Herdr's side.** At start it makes the folder (`mkdir -p`), reads the file, then waits on
  `watchFolder` and reads again on each change. Every 30 s, while the window is visible, it
  reads again and redraws, which moves the countdowns and covers a watch Herdr reclaimed.
- A file caught half-written, or one without a numeric `at` and a `windows` list, leaves the
  last reading in place.
- Kinds other than `five_hour` and `seven_day` (such as a gateway's `spend_limit`) are
  ignored.
- The link button runs `open https://claude.ai/settings/usage`.

## Built from

- **Layout** (`layouts/main-graph.json`): the block `sidebar-usage`,
  `{ "mod": "claude-usage" }`, at `px: 74`, in the `sidebar` column (`px: 268`). Below it is
  `sidebar-footer` (69 px); above it, `sidebar-mcp` (the `mcp` mod). This mod never resizes
  its block.
- **`mod.json`**: `{ "place": "none", "title": "Claude usage" }`.
- **`main.js`**: one View. `init` runs the read-and-watch loop in `cx.spawn` and a 30 s timer.
  It reads the sidebar's width from the `sidebar` node in `layout()`; under 160 px means
  narrow.
- **`herdr`**: `exec` (`mkdir -p`, `open`), `home`, `readTextFile`, `watchFolder`, `layout`,
  `window` (`visible`), `theme`, `checking`.
- **`claude-mods/usage-feed/`**, a Claude Code mod (plugin):
  - `.claude-plugin/plugin.json`: `{ "name": "usage-feed", "version": "0.1.0",
    "description": "Writes the plan's rate-limit windows (5 hours, 7 days) to a file after
    each turn, for Herdr's sidebar to show." }`
  - `hooks/hooks.json`: `{ "modules": ["./register.ts"] }`
  - `hooks/register.ts`: `export const register: Register = on => { … }`, with `Register`
    imported from `'claude-code'`. It hooks `on('session.measure', async ($, e, next) => …)`.
    When `e.rateLimits` isn't empty, it reads `HOME` with `$.env.get('HOME')`, keeps `kind`,
    `percentUsed` and `resetsAt` of each limit, and writes
    `JSON.stringify({ at: await $.clock.now(), windows })` plus a newline with
    `$.fs.write(<home>/Library/Caches/herdr-claude-usage/limits.json, …)`, which makes the
    folders it needs. It always ends with `return next(e)`. A `.catch(($, e, next) =>
    next(e))` on the hook passes the event on if writing fails, so the feed never disturbs
    Claude Code.
  - `tsconfig.json`: `{ "extends": "./.claude-plugin/types/tsconfig.json" }`, the types
    Claude Code writes into the mod's folder once it has loaded it (not shipped).
- **Setup**, once, in `~/.claude/settings.json`. Claude Code then loads every mod in that
  folder, `usage-feed` among them, in sessions started afterwards:

  ```json
  { "env": { "CLAUDE_CODE_PLUGIN_DIRS": "~/.config/herdr-app/claude-mods" } }
  ```

- **Art**: `external-link.svg`, a stroke icon drawn after Lucide (ISC,
  `LICENSES/Lucide-ISC.txt`), drawn with `svg()` so it takes the text colour.
- **Keys**: none.

## Watch out

- The file's path is written on both sides: `Library/Caches/herdr-claude-usage/limits.json`
  under home, which is macOS's caches folder. Change both together.
- `watchFolder` needs the folder to exist, and the feed may not have written yet, so the
  Herdr side makes it first. An idle watch can be reclaimed; the 30 s read covers that.
- The figures move only when some session replies. Nothing polls Anthropic, so a quiet hour
  shows an old reading, with its age.
- Claude Code reports limits only on a Claude subscription. With an API key the file is never
  written, and the section keeps saying "Shows after Claude Code's next reply."
- The orange is written in the code, not a theme token, so it is the same in every theme.
  Only a nearly spent limit changes colour, to red: an amber step would read as the same
  orange.
- `open` is macOS's; on other systems the link does nothing (the error is swallowed).
- The `sidebar` id is written in the code, for the narrow check.
- The setup line loads every Claude Code mod in `claude-mods/`, not only this one.
- Under `herdr-app check` (`checking()`), it reads nothing and starts no timer.

## Done when

- `herdr-app check mods/claude-usage` passes.
- With the setup line in place, one reply in a new Claude Code session writes
  `~/Library/Caches/herdr-claude-usage/limits.json` with `at` and two windows. The sidebar
  shows both rows within a second, matching claude.ai's usage page.
- Editing the file's `percentUsed` to 95 turns that row's bar and share red at once.
- Setting `at` 20 minutes back shows "20 min ago" in the header.
- A `resetsAt` in the past shows "–" and "reset" on that row.
- The link button opens claude.ai's usage page.
- With the sidebar under 160 px, the block shows the two percentages alone.
