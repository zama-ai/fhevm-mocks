#!/usr/bin/env bash
# Temporary check of VERSR-01, until `./fhevm-npm-cli check --rule VERSR-01` decides it.
# Usage, from the validator's repository: rules/versioning/checks/VERSR-01.sh [root]
# Exit 0: nothing found. 1: findings. 2: not decided.
# `version check` decides VERSR-01.1 to VERSR-01.3 under the old ID NR-36, VERSR-01.1 loosely (VERSI-01), and VERSR-02
# under NR-37. VERSR-01.4 is decided below.
set -u
root="${1:-.}"
status=0
source "$(dirname "$0")/lib.sh"

run version check

echo "\$ VERSR-01.4"
list=$(packages_json)
folders=$(live_folders) || { undecided "the workspace manifest cannot be read"; exit "$status"; }
branch=$(echo "$folders" | awk '$1 == "current" { print $2 }' | while read -r f; do line_of "$f"; done | sort -u)
[ "$(echo "$branch" | grep -c .)" -eq 1 ] || { echo "note: no branch release line (none, never released, or two)"; branch=''; }
fetched=1; tags_fetched || fetched=0
all_tags=$( [ "$fetched" -eq 1 ] && git -C "$root" tag -l 'v*')

while read -r key central; do
  line="$branch"
  while read -r role folder; do
    case "$key/" in "$folder/"*) line=$(line_of "$folder") ;; esac
  done <<< "$folders"
  [ -n "$line" ] || continue
  case "$central" in "$line".*) continue ;; esac
  if [ "$central" = 0.0.0 ]; then
    if [ "$fetched" -eq 0 ]; then undecided "VERSR-01.4 $key: 0.0.0, and the tags are not fetched"; continue; fi
    # shellcheck disable=SC2086
    [ -z "$(releases_of "$key" $all_tags)" ] && continue
  fi
  finding "VERSR-01.4 $key: central version $central is not on line $line"
done < <(echo "$list" | jq -r '.[] | "\(.key) \(.central)"')

exit "$status"
