#!/usr/bin/env bash
# Temporary check of VENDR-02, until `./fhevm-npm-cli check --rule VENDR-02` decides it.
# Usage, from the validator's repository: rules/vendoring/checks/VENDR-02.sh [root]
# Exit 0: the commands below find nothing. 1: findings. 2: not decided.
# Each command prints the old IDs or the tags vendored-sync and vendored-origin.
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

run sync vendored --check
run check vendored-origin
exit "$status"
