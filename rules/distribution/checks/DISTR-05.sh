#!/usr/bin/env bash
# Temporary check of DISTR-05.1, until `./fhevm-npm-cli check --rule DISTR-05` decides it (DISTI-03).
# Usage, from the validator's repository: rules/distribution/checks/DISTR-05.sh [root]
# Exit 0: the command below finds nothing. 1: findings. 2: not decided.
# `check names` reads `kind: published`, not `npm.release: here`, finds `private: true` but not `private: false`, and
# prints the old ID NR-09.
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

run check names
exit "$status"
