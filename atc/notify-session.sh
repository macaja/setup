#!/bin/sh
# Notifies when a session needs you or finishes a turn, even while atc shows it.
# atc reports a turn that ends in a watched session as idle, so "turn done" in
# lastMsg marks a finished turn in both idle and done.
line=$(jq -r '.session | select(. != null) | [.id, .state, (.lastMsg // ""), .name] | @tsv')
[ -n "$line" ] || exit 0

id=$(printf '%s' "$line" | cut -f1)
state=$(printf '%s' "$line" | cut -f2)
last_msg=$(printf '%s' "$line" | cut -f3)
name=$(printf '%s' "$line" | cut -f4-)

seen_dir="${XDG_CACHE_HOME:-$HOME/.cache}/atc-notify"
seen_file="$seen_dir/$id"
mkdir -p "$seen_dir"

case "$state" in
  blocked) kind=blocked; text="$name is waiting for you" ;;
  idle | done)
    [ "$last_msg" = "turn done" ] || exit 0
    kind=finished; text="$name finished"
    ;;
  *)
    rm -f "$seen_file"
    exit 0
    ;;
esac

# atc can repeat a SessionState with the same state, so notify once per turn.
[ "$(cat "$seen_file" 2>/dev/null)" = "$kind" ] && exit 0
printf '%s' "$kind" > "$seen_file"

terminal-notifier -title atc -message "$text" -group "atc-$id" -activate com.mitchellh.ghostty >/dev/null 2>&1 ||
  osascript -e 'on run argv' -e 'display notification (item 1 of argv) with title "atc"' -e 'end run' "$text"
