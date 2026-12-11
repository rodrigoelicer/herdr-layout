---
name: remind
description: Sets a reminder that Herdr shows at a given time, with a button that opens a new Claude chat in a folder to do the task. Use when the person asks to be reminded of something later ("remind me on Monday to…", "recuérdame…", "avísame el lunes…"), or to see, close or move their reminders.
---

# Remind

Herdr's Reminders panel (the bell on the right rail) lists these reminders. When one falls due,
Herdr shows a toast with a sound. Its "Open in Claude" button starts a **new** Claude chat in the
reminder's folder, with the reminder's prompt as the first message. That chat remembers nothing of
this one. The reminders live in one file on this Mac, `~/.local/share/herdr-reminders/reminders.json`.
Change them only through `remind.sh`, in this skill's folder.

## Adding one

1. **Work out when.** Your context has today's date but not the time: run
   `date '+%a %Y-%m-%d %H:%M %Z'` first. Turn what the person said into a local date and time
   from that. If they gave only a day, use 09:00. For "in 2 hours" or "in 30 minutes", pass
   `+2h` or `+30m` (`+3d` for days, same time). If the day is unclear ("soon", "after the
   deploy"), ask. Check the weekday: "Monday the 7th" must really be a Monday. The script refuses
   a day or time that doesn't exist (2026-02-30, 25:00) and one that has passed, and says the
   time now: work the time out again, don't force it.
2. **Write the parts.** Use the person's language for all of them.
   - `--title`: one short line saying what to do, enough to recognise it in a list.
   - `--folder`: where the work happens. Use the current project's top folder
     (`git rev-parse --show-toplevel`, else the working directory), unless they named another.
   - `--prompt`: the first message for the new chat. It must make sense alone: what to do and why,
     the facts it needs (names, IDs, links, earlier figures to compare against, decisions already
     taken), and what to report back. Keep it to a short paragraph or a few bullets. Leave out
     passwords, tokens and keys.
   - `--notes` (optional): a line or two for the person, shown under the title.
   - `--link LABEL=URL` (optional, repeatable): pages the person will want open.
3. **Add it** and tell the person in one or two lines when it will come up and what Open will do:

   ```bash
   "<this skill's folder>/remind.sh" add --title "…" --due 2026-12-07T09:00 \
     --folder "…" --prompt "…" [--notes "…"] [--link "Label=https://…"]
   ```

   The skill's folder is the base directory shown when this skill loaded.

Herdr only shows reminders while it is open. One that fell due while it was closed shows when it
opens again.

## Other commands

- `remind.sh list` shows the pending ones; `remind.sh list --all` includes the done ones.
- `remind.sh done ID` closes one. `remind.sh remove ID` deletes it.
- `remind.sh snooze ID 2026-12-08T09:00` (or `+1h`) moves one to a new time.

The person can do the same from the panel (Done, Change time, Snooze from an hour before it's due, and Remove on a done one).
