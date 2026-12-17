#!/usr/bin/env bash
# Temporary check of VERSR-03, until `./fhevm-npm-cli check --rule VERSR-03` decides it.
# Usage, from the validator's repository: rules/versioning/checks/VERSR-03.sh [root]
# Exit 0: nothing found. 1: findings. 2: not decided.
# Judges the `publish render` output of each npm-released payload, resolving each `file:` link by folder. The tarball
# half is `publish check <payload>`'s, in the publish job: it packs, and finds the range by name (VERSI-03).
set -u
root="${1:-.}"
status=0
source "$(dirname "$0")/lib.sh"

list=$(packages_json)
# The npm-released payloads: channel `npm`, not `npm:none`; before Distribution's field, every npm channel.
scope=$(echo "$list" | jq -r '.[] | select(.channels | index("npm")) | .key')
abs() { (cd "$1" 2>/dev/null && pwd -P); }

for key in $scope; do
  echo "\$ ./fhevm-npm-cli publish render $key --root $root"
  out=$(./fhevm-npm-cli publish render "$key" --root "$root" 2>&1) || { echo "$out"; undecided "publish render $key failed"; continue; }
  pairs=$(echo "$out" | awk '
    /^-.*"file:/ { match($0, /"[^"]+":/); dep = substr($0, RSTART + 1, RLENGTH - 3)
                   match($0, /"file:[^"]*"/); path = substr($0, RSTART + 6, RLENGTH - 7); next }
    /^\+/ && dep != "" { match($0, /: "[^"]*"/); print dep, path, substr($0, RSTART + 3, RLENGTH - 4); dep = "" }')
  while read -r dep path got; do
    [ -n "$dep" ] || continue
    target=$(abs "$root/${key#./}/$path")
    central=''
    while read -r k c; do [ "$(abs "$root/${k#./}")" = "$target" ] && central=$c; done < <(echo "$list" | jq -r '.[] | "\(.key) \(.central)"')
    if [ -z "$central" ]; then undecided "VERSR-03.1 $key: $dep links $path, no central version"; continue; fi
    case "$central" in *-*) want=$central ;; *) want="~$central" ;; esac
    [ "$got" = "$want" ] || finding "VERSR-03.1 $key: $dep renders $got, expected $want ($path)"
  done <<< "$pairs"
done
exit "$status"
