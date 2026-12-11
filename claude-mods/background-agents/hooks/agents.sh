#!/bin/sh
# Keeps labels on the herdr-core terminal this Claude session runs in, which Herdr's sidebar
# (mods/spaces-tree) reads:
#   claude.model=<the model of the session's latest answer; before the first, of its first prompt;
#                 after a switch (/model, /config, a fallback), the one it switched to>
# and for each running sub-agent
#   claude.agent.<agent id>=<start, epoch seconds>|<agent type>
#   claude.agentdesc.<agent id>=<the Agent call's description>, once known
#   claude.agentmodel.<agent id>=<the model it runs on>, once known
# Sub-agents run inside the claude process, so Herdr has no other way to see them. A session
# start (not a compaction, whose agents keep running) and a session end remove what a lost
# SubagentStop left behind, and so do the session's Stop and its next prompt (sweep_agents).
# Prints nothing and always exits 0: exit 2 from Stop or SubagentStop would keep it going.
[ -n "${HC_TERMINAL_ID:-}" ] || exit 0
command -v hc >/dev/null 2>&1 || exit 0
input=$(cat)
# Nothing for a field the event doesn't have: plutil prints its error on stdout.
field() { v=$(printf '%s' "$input" | plutil -extract "$1" raw -o - - 2>/dev/null) && printf '%s' "$v"; }
# The model of each answer in a transcript (never Claude's "<synthetic>" placeholder): only an
# answer's own field, not a tool argument or a request record that also says "model".
ANSWER_MODEL='"message":{"model":"[^"<]*"'
# The model a prompt is sent to: Claude writes it beside the prompt, as an attachment, the
# moment it is sent (the first prompt, and one sent after a switch of model). A prompt's own
# text has its quotes escaped, so it can't look like this.
PROMPT_MODEL='"attachment":{"type":"model","identity":{"modelId":"[^"<]*"'
model_of() { sed 's/.*:"\(.*\)"$/\1/'; }

term=$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null) || exit 0
# Only the terminal's own program, not a `claude` that something inside it started.
[ "$(printf '%s' "$term" | plutil -extract foreground.pid raw -o - - 2>/dev/null)" = "$PPID" ] || exit 0

transcript=$(field transcript_path)
# A chat resumed by its id from another folder keeps its file under the folder it started in,
# while Claude names one under this folder, which doesn't exist: read the one that does. (A
# new chat has no file anywhere until its first message.)
if [ -n "$transcript" ] && [ ! -f "$transcript" ]; then
  for f in "$(dirname "$(dirname "$transcript")")"/*/"$(field session_id).jsonl"; do
    [ -f "$f" ] && transcript=$f && break
  done
fi
# The latest answer's model, or the latest prompt's when that comes after it: Stop can run
# before Claude has written the turn's answers, and the answer before them may be on the model
# a switch left behind.
label_model() {
  model=$(tail -c 300000 "$transcript" 2>/dev/null | grep -o -e "$ANSWER_MODEL" -e "$PROMPT_MODEL" | tail -1 | model_of)
  [ -n "$model" ] && hc label "$HC_TERMINAL_ID" "claude.model=$model" >/dev/null 2>&1
}

# Sub-agents still labelled whose SubagentStop never came. Esc ends a turn with neither Stop nor
# SubagentStop, so its foreground agents stayed listed, spinning, until the session ended. Claude
# writes each agent's meta file beside the session's transcript ("finished":true once it ends;
# a background one's around its start, a foreground one's only at its end). Gone: a finished
# one; at Stop ($1 = stop: the turn ended, so no foreground agent runs), any but a running
# background one (one started under 30 s ago may have no meta file yet); at the next prompt
# ($1 = prompt), one not known to run in the background whose transcript has been still for
# 5 minutes.
sweep_agents() {
  dir="${transcript%.jsonl}/subagents" now=$(date +%s) gone=""
  for pair in $(printf '%s' "$term" | plutil -extract labels json -o - - 2>/dev/null | tr ',{}' '\n\n\n' \
    | sed -n -E 's/^ *"claude\.agent\.([A-Za-z0-9_-]+)": *"([0-9]*).*/\1:\2/p'); do
    a=${pair%%:*} started=${pair#*:} meta="$dir/agent-${pair%%:*}.meta.json"
    if grep -q '"finished":true' "$meta" 2>/dev/null; then gone="$gone $a"; continue; fi
    grep -q '"requestShape":"background"' "$meta" 2>/dev/null && continue
    if [ "$1" = stop ]; then
      [ -f "$meta" ] || [ $((now - ${started:-0})) -ge 30 ] && gone="$gone $a"
    else
      last=$(stat -f %m "$dir/agent-$a.jsonl" 2>/dev/null || echo "${started:-0}")
      [ $((now - last)) -ge 300 ] && gone="$gone $a"
    fi
  done
  set --
  for a in $gone; do set -- "$@" "claude.agent.$a=" "claude.agentdesc.$a=" "claude.agentmodel.$a="; done
  [ $# -gt 0 ] && hc label "$HC_TERMINAL_ID" "$@" >/dev/null 2>&1
  return 0
}

id=$(field agent_id | tr -cd 'A-Za-z0-9_-')
case "$(field hook_event_name)" in
  SubagentStart)
    [ -n "$id" ] || exit 0
    hc label "$HC_TERMINAL_ID" "claude.agent.$id=$(date +%s)|$(field agent_type | tr -d '\n\r|')" >/dev/null 2>&1
    label_model
    # The rest waits detached, so the agent's start isn't held up, and writes only while the
    # agent is still listed. The description is in a meta file Claude writes beside the
    # session's transcript: around the start for a background agent, only at the end for a
    # foreground one. The model is on the first answer in the agent's own transcript (the meta
    # file names an alias, or the session's model).
    dir="${transcript%.jsonl}/subagents"
    (
      listed() { hc get "$HC_TERMINAL_ID" --json 2>/dev/null | grep -q "\"claude.agent.$id\""; }
      tries=0
      while [ ! -f "$dir/agent-$id.meta.json" ] && [ "$tries" -lt 50 ]; do sleep 0.2; tries=$((tries + 1)); done
      desc=$(plutil -extract description raw -o - "$dir/agent-$id.meta.json" 2>/dev/null) && listed &&
        hc label "$HC_TERMINAL_ID" "claude.agentdesc.$id=$(printf '%s' "$desc" | tr -d '\n\r' | cut -c1-80)"
      tries=0
      while [ "$tries" -lt 120 ]; do
        model=$(grep -m1 -o "$ANSWER_MODEL" "$dir/agent-$id.jsonl" 2>/dev/null | model_of)
        if [ -n "$model" ]; then listed && hc label "$HC_TERMINAL_ID" "claude.agentmodel.$id=$model"; break; fi
        sleep 0.5; tries=$((tries + 1))
      done
    ) </dev/null >/dev/null 2>&1 &
    ;;
  SubagentStop)
    [ -n "$id" ] && hc label "$HC_TERMINAL_ID" "claude.agent.$id=" "claude.agentdesc.$id=" "claude.agentmodel.$id=" >/dev/null 2>&1 ;;
  Stop)
    [ -z "$id" ] || exit 0
    sweep_agents stop
    label_model ;;
  PostModelSwitch)
    # The switch shows at once, not when the next answer ends.
    [ -z "$id" ] || exit 0
    model=$(field to_model)
    [ -n "$model" ] && hc label "$HC_TERMINAL_ID" "claude.model=$model" >/dev/null 2>&1 ;;
  UserPromptSubmit)
    # A new chat's first answer can take minutes to end, so its model shows from its first
    # prompt: read from the transcript, which Claude writes just after this hook, so it waits
    # detached. It never replaces a label Stop has written meanwhile.
    [ -z "$id" ] || exit 0
    sweep_agents prompt
    printf '%s' "$term" | grep -q '"claude\.model"' && exit 0
    (
      tries=0
      while [ "$tries" -lt 40 ]; do
        model=$(grep -o "$PROMPT_MODEL" "$transcript" 2>/dev/null | tail -1 | model_of)
        if [ -n "$model" ]; then
          hc get "$HC_TERMINAL_ID" --json 2>/dev/null | grep -q '"claude\.model"' ||
            hc label "$HC_TERMINAL_ID" "claude.model=$model"
          break
        fi
        sleep 0.5; tries=$((tries + 1))
      done
    ) </dev/null >/dev/null 2>&1 &
    ;;
  SessionStart|SessionEnd)
    [ -z "$id" ] || exit 0
    left=$(printf '%s' "$term" | plutil -extract labels json -o - - 2>/dev/null | tr ',{}' '\n\n\n' \
      | sed -n -E 's/^ *"(claude\.agent[a-z]*\.[A-Za-z0-9_-]*|claude\.model)".*/\1=/p')
    # Word splitting is wanted: one argument per label to remove.
    [ -n "$left" ] && hc label "$HC_TERMINAL_ID" $left >/dev/null 2>&1
    # A resumed session has answers to read the model from; a new one gets it on its first.
    [ "$(field hook_event_name)" = SessionStart ] && label_model ;;
esac
exit 0
