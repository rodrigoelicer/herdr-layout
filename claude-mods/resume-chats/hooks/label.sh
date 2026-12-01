#!/bin/sh
# Keeps four labels on the herdr-core terminal this Claude session runs in, which Herdr's
# resume-chats mod reads after the terminal is lost and comes back as a bare shell:
#   claude.session  the session id, for `claude --resume`
#   claude.cwd      the folder it started in, where it is resumed: CLAUDE_PROJECT_DIR, not the
#                   event's cwd, which follows the session's `cd`s (and SessionStart fires again
#                   on every compaction)
#   claude.transcript  the session's file, which Claude writes only once it has a message
#   claude.shell    the terminal's process id now; a restored terminal has a new one
# The folder and the file are the chat's own when Claude was started somewhere else (below).
# Quitting Claude (/exit, Ctrl-C, Ctrl-D: reason prompt_input_exit) or logging out removes
# them, so a chat you closed is not reopened. A signal (shutdown, a killed terminal) ends with
# reason "other" and keeps them: that is the case to resume.
[ -n "${HC_TERMINAL_ID:-}" ] || exit 0
command -v hc >/dev/null 2>&1 || exit 0
input=$(cat)
field() { v=$(printf '%s' "$input" | plutil -extract "$1" raw -o - - 2>/dev/null) && printf '%s' "$v"; }

[ -z "$(field agent_id)" ] || exit 0
term=$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null) || exit 0
tfield() { v=$(printf '%s' "$term" | plutil -extract "$1" raw -o - - 2>/dev/null) && printf '%s' "$v"; }
# Only the terminal's own program, not a `claude` that something inside it started.
[ "$(tfield foreground.pid)" = "$PPID" ] || exit 0

case "$(field hook_event_name)" in
  SessionStart)
    session=$(field session_id)
    [ -n "$session" ] || exit 0
    cwd=${CLAUDE_PROJECT_DIR:-$(field cwd)}
    transcript=$(field transcript_path)
    # A chat resumed by its id from another folder keeps its file under the folder it started
    # in, while Claude names one under this folder, which doesn't exist. The labels take the
    # file that does, and the first folder it records: the chat's own, where it comes back.
    if [ -n "$transcript" ] && [ ! -f "$transcript" ]; then
      for f in "$(dirname "$(dirname "$transcript")")"/*/"$session.jsonl"; do
        [ -f "$f" ] || continue
        transcript=$f
        started=$(grep -m1 -o '"cwd":"[^"]*"' "$f" | head -1 | sed 's/^"cwd":"//; s/"$//')
        [ -d "$started" ] && cwd=$started
        break
      done
    fi
    hc label "$HC_TERMINAL_ID" "claude.session=$session" "claude.cwd=$cwd" "claude.transcript=$transcript" "claude.shell=$(tfield pid)" >/dev/null 2>&1
    ;;
  SessionEnd)
    case "$(field reason)" in
      prompt_input_exit|logout)
        hc label "$HC_TERMINAL_ID" claude.session= claude.cwd= claude.transcript= claude.shell= >/dev/null 2>&1 ;;
    esac
    ;;
esac
exit 0
