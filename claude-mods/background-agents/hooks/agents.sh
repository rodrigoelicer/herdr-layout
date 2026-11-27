#!/bin/sh
# Keeps one label per running sub-agent on the herdr-core terminal this Claude session runs in,
#   claude.agent.<agent id>=<start, epoch seconds>|<agent type>
#   claude.agentdesc.<agent id>=<the Agent call's description>, once known
# which Herdr's Agents panel (mods/agents-tree) lists under the session's row. Sub-agents run inside
# the claude process, so Herdr has no other way to see them. A session start (not a compaction,
# whose agents keep running) and a session end remove any a lost SubagentStop left behind.
# Prints nothing and always exits 0: exit 2 from SubagentStop would keep the sub-agent going.
[ -n "${HC_TERMINAL_ID:-}" ] || exit 0
command -v hc >/dev/null 2>&1 || exit 0
input=$(cat)
field() { printf '%s' "$input" | plutil -extract "$1" raw -o - - 2>/dev/null; }

term=$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null) || exit 0
# Only the terminal's own program, not a `claude` that something inside it started.
[ "$(printf '%s' "$term" | plutil -extract foreground.pid raw -o - - 2>/dev/null)" = "$PPID" ] || exit 0

id=$(field agent_id | tr -cd 'A-Za-z0-9_-')
case "$(field hook_event_name)" in
  SubagentStart)
    [ -n "$id" ] || exit 0
    hc label "$HC_TERMINAL_ID" "claude.agent.$id=$(date +%s)|$(field agent_type | tr -d '\n\r|')" >/dev/null 2>&1
    # The description is in a meta file Claude writes beside the session's transcript: around
    # the start for a background agent, only at the end for a foreground one. A detached wait
    # labels it, so the agent's start isn't held up; a late write is harmless, since the panel
    # reads it only beside the agent's own label.
    meta="$(field transcript_path | sed 's/\.jsonl$//')/subagents/agent-$id.meta.json"
    (
      tries=0
      while [ ! -f "$meta" ] && [ "$tries" -lt 50 ]; do sleep 0.2; tries=$((tries + 1)); done
      [ -f "$meta" ] || exit 0
      [ "$(plutil -extract finished raw -o - "$meta" 2>/dev/null)" = "true" ] && exit 0
      desc=$(plutil -extract description raw -o - "$meta" 2>/dev/null) || exit 0
      hc label "$HC_TERMINAL_ID" "claude.agentdesc.$id=$(printf '%s' "$desc" | tr -d '\n\r' | cut -c1-80)"
    ) </dev/null >/dev/null 2>&1 &
    ;;
  SubagentStop)
    [ -n "$id" ] && hc label "$HC_TERMINAL_ID" "claude.agent.$id=" "claude.agentdesc.$id=" >/dev/null 2>&1 ;;
  SessionStart|SessionEnd)
    [ -z "$id" ] || exit 0
    left=$(printf '%s' "$term" | plutil -extract labels json -o - - 2>/dev/null | tr ',{}' '\n\n\n' \
      | sed -n 's/^ *"\(claude\.agent[a-z]*\.[A-Za-z0-9_-]*\)".*/\1=/p')
    # Word splitting is wanted: one argument per label to remove.
    [ -n "$left" ] && hc label "$HC_TERMINAL_ID" $left >/dev/null 2>&1 ;;
esac
exit 0
