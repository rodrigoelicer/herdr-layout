#!/bin/bash
# Adds, lists and closes reminders in the file Herdr's Reminders panel reads (mods/reminders).
# The file stays on this Mac, outside Herdr's folder. Needs jq (in macOS since 15).
#
#   remind.sh add --title TEXT --due WHEN [--folder DIR] [--prompt TEXT] [--notes TEXT] [--link LABEL=URL]...
#   remind.sh list [--all]
#   remind.sh done ID | remove ID
#   remind.sh snooze ID WHEN
#
# WHEN is a local time, 2026-12-07T09:00 (or "2026-12-07 09:00"), a day alone (09:00 that day),
# or a time with its offset (2026-12-07T09:00:00-03:00).
set -euo pipefail

DIR="${HERDR_REMINDERS_DIR:-$HOME/.local/share/herdr-reminders}"
FILE="$DIR/reminders.json"

die() { echo "remind.sh: $*" >&2; exit 1; }
command -v jq >/dev/null || die "jq is missing (brew install jq)"

# 2026-12-07T09:00:00-03:00, from any WHEN above.
when() {
  local v="${1/ /T}" t
  [[ "$v" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] && v="${v}T09:00"
  [[ "$v" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$ ]] && v="${v}:00"
  if [[ "$v" =~ ^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2})(Z|[+-][0-9]{2}:?[0-9]{2})$ ]]; then
    local off="${BASH_REMATCH[2]}"
    [ "$off" = Z ] && off="+0000"
    t=$(date -j -f "%Y-%m-%dT%H:%M:%S%z" "${BASH_REMATCH[1]}${off/:/}" "+%Y-%m-%dT%H:%M:%S%z" 2>/dev/null) || die "not a time: $1"
  elif [[ "$v" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}$ ]]; then
    t=$(date -j -f "%Y-%m-%dT%H:%M:%S" "$v" "+%Y-%m-%dT%H:%M:%S%z" 2>/dev/null) || die "not a time: $1"
  else
    die "not a time: $1 (use 2026-12-07T09:00)"
  fi
  echo "${t:0:22}:${t:22}"
}

now() { local t; t=$(date "+%Y-%m-%dT%H:%M:%S%z"); echo "${t:0:22}:${t:22}"; }

# Runs jq over the file and replaces it whole, so the panel never reads half of it.
edit() {
  mkdir -p "$DIR"
  [ -s "$FILE" ] || echo '{"version":1,"reminders":[]}' >"$FILE"
  local tmp; tmp=$(mktemp "$DIR/.reminders.XXXXXX")
  if jq "$@" "$FILE" >"$tmp"; then mv "$tmp" "$FILE"; else rm -f "$tmp"; die "couldn't update $FILE"; fi
}

exists() { [ -s "$FILE" ] && jq -e --arg id "$1" 'any(.reminders[]; .id == $id)' "$FILE" >/dev/null || die "no reminder $1"; }

cmd="${1:-}"; shift || true
case "$cmd" in
  add)
    title="" due="" folder="" prompt="" notes="" links="[]"
    while [ $# -gt 0 ]; do
      case "$1" in
        --title) title="$2"; shift 2 ;;
        --due) due=$(when "$2"); shift 2 ;;
        --folder) folder="$2"; shift 2 ;;
        --prompt) prompt="$2"; shift 2 ;;
        --notes) notes="$2"; shift 2 ;;
        --link) [[ "$2" == *=* ]] || die "--link takes LABEL=URL"
          links=$(jq -c --arg l "${2%%=*}" --arg u "${2#*=}" '. + [{label: $l, url: $u}]' <<<"$links"); shift 2 ;;
        *) die "unknown option $1" ;;
      esac
    done
    [ -n "$title" ] || die "--title is required"
    [ -n "$due" ] || die "--due is required"
    if [ -n "$folder" ]; then [ -d "$folder" ] || die "no such folder: $folder"; folder=$(cd "$folder" && pwd); fi
    id="r-$(date +%Y%m%d-%H%M%S)-$RANDOM"
    edit --arg id "$id" --arg title "$title" --arg due "$due" --arg folder "$folder" --arg prompt "$prompt" \
      --arg notes "$notes" --argjson links "$links" --arg created "$(now)" '
      .version //= 1 | .reminders += [{id: $id, title: $title, due: $due, folder: $folder, prompt: $prompt,
        notes: $notes, links: $links, status: "pending", created: $created}
        | with_entries(select(.value != "" and .value != []))]'
    echo "Added $id, due $due: $title"
    ;;
  list)
    [ -s "$FILE" ] || { echo "No reminders."; exit 0; }
    all=false; [ "${1:-}" = --all ] && all=true
    jq -r --argjson all "$all" '.reminders | map(select($all or .status != "done")) | sort_by(.due)
      | if length == 0 then "No reminders." else .[] | "\(.id)  \(.due)  \(.status)  \(.title)\(if .folder then "  (" + .folder + ")" else "" end)" end' "$FILE"
    ;;
  done)
    [ -n "${1:-}" ] || die "done takes an id"; exists "$1"
    edit --arg id "$1" --arg at "$(now)" '.reminders |= map(if .id == $id then .status = "done" | .done_at = $at else . end)'
    echo "Done: $1"
    ;;
  remove)
    [ -n "${1:-}" ] || die "remove takes an id"; exists "$1"
    edit --arg id "$1" '.reminders |= map(select(.id != $id))'
    echo "Removed: $1"
    ;;
  snooze)
    [ -n "${1:-}" ] && [ -n "${2:-}" ] || die "snooze takes an id and a time"; exists "$1"
    due=$(when "$2")
    edit --arg id "$1" --arg due "$due" '.reminders |= map(if .id == $id then .due = $due | .status = "pending" | del(.done_at) else . end)'
    echo "Snoozed $1 to $due"
    ;;
  *) sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
