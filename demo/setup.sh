#!/bin/sh
# Lays out the demo: a throwaway copy of the project and a cantrip config of its own, so the row
# starts as a new user's (starter dictionary, no word yet familiar) and your own ledger stays untouched.
# Usage: demo/setup.sh [dir]     CANTRIP_DEMO_LANGUAGE=en for the English row
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=${1:-$(mktemp -d)}
mkdir -p "$root/config/cantrip"
cp -R "$here/project" "$root/work"
printf '{"language": "%s"}\n' "${CANTRIP_DEMO_LANGUAGE:-zh}" > "$root/config/cantrip/config.json"
echo "cd $root/work && XDG_CONFIG_HOME=$root/config claude"
echo "afterwards: python3 $here/check.py $root"
