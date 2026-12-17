#!/usr/bin/env bash
# Temporary check of VERSR-04, until `./fhevm-npm-cli check --rule VERSR-04` decides it.
# Usage, from the validator's repository: rules/versioning/checks/VERSR-04.sh [root]
# Exit 0: nothing found. 1: findings. 2: not decided (a shallow clone, or no v* tag).
set -u
root="${1:-.}"
status=0
source "$(dirname "$0")/lib.sh"

tags_fetched || { undecided "VERSR-04: the tags are not fetched"; exit "$status"; }
list=$(packages_json)
previous=$(live_folders | awk '$1 == "previous" { print $2 }')

while read -r key central; do
  skip=0
  for f in $previous; do case "$key/" in "$f/"*) skip=1 ;; esac; done
  [ "$skip" -eq 0 ] || continue
  xy=${central%.*}; z=${central##*.}; patch=${z%%-*}
  # shellcheck disable=SC2046
  high=$(releases_of "$key" $(git -C "$root" tag --merged HEAD -l "v$xy.*") | awk -F. '{ print $3 }' | sort -n | tail -1)
  if [ -z "$high" ]; then echo "note: VERSR-04 $key: no release on line $xy"; continue; fi
  if [ "$patch" -lt "$high" ] || { [ "$patch" -eq "$high" ] && [ "$z" != "$patch" ]; }; then
    finding "VERSR-04.1 $key: central version $central is below the release $xy.$high"
  fi
done < <(echo "$list" | jq -r '.[] | "\(.key) \(.central)"')
exit "$status"
