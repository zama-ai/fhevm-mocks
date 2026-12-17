#!/usr/bin/env bash
# Temporary check of VENDR-03.1 to VENDR-03.3, and VENDR-03.4 for each source tag, until
# `./fhevm-npm-cli check --rule VENDR-03` decides it.
# Usage, from the validator's repository: rules/vendoring/checks/VENDR-03.sh [root]
# Reads upstream and runs forge fmt. Exit 0: the commands below find nothing. 1: findings. 2: not decided.
# A read failure prints as a finding today (VENDI-10). The tags of deployedFromOlder are not read (VENDI-14).
set -u
root="${1:-.}"
status=0

# Runs one command. Any finding makes the result 1; any other failure, with no finding, 2.
run() {
  echo "\$ ./fhevm-npm-cli $* --root $root"
  ./fhevm-npm-cli "$@" --root "$root"
  local code=$?
  if [ "$code" -eq 1 ]; then status=1; elif [ "$code" -ne 0 ] && [ "$status" -eq 0 ]; then status=2; fi
}

# One bump per pinned key that no other pinned key holds, at its own tag, or its commit when it has none.
pins=$(jq -r '.packages | to_entries[]
  | .key as $key
  | .value.vendored[]?
  | select(.source | type == "object")
  | "\($key) \(.source.tag // "") \(.source.commit)"' "$root/npm-manifest.json") || exit 2
keys=$(printf '%s\n' "$pins" | cut -d' ' -f1 | sort -u)
while read -r key tag commit; do
  holder=$(printf '%s\n' "$keys" | while read -r other; do
    case "$key" in "$other"/*) echo "$other" ;; esac
  done)
  [ -n "$holder" ] && continue
  if [ -n "$tag" ]; then run bump vendored "$key" --tag "$tag" --check
  else run bump vendored "$key" --commit "$commit" --check; fi
done < <(printf '%s\n' "$pins" | sort -u -k1,1)
exit "$status"
