#!/bin/sh
line=$(jq -r 'select(.session.state == "blocked" or .session.state == "done") | "\(.session.state)\t\(.session.name)"')
[ -n "$line" ] || exit 0
state=$(printf '%s' "$line" | cut -f1)
name=$(printf '%s' "$line" | cut -f2-)
case "$state" in
  blocked) text="$name is waiting for you" ;;
  done) text="$name finished" ;;
esac
osascript -e 'on run argv' -e 'display notification (item 1 of argv) with title "atc"' -e 'end run' "$text"
