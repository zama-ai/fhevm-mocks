#!/usr/bin/env bash
# Temporary check of VERSR-02, until `./fhevm-npm-cli check --rule VERSR-02` decides it.
# Usage, from the validator's repository: rules/versioning/checks/VERSR-02.sh [root]
# Exit 0: the commands below find nothing. 1: findings. 2: not decided.
# They print the old IDs: NR-37 (VERSR-02.1 to .4; a lock entry with no version passes, VERSI-02), NR-66 (VERSR-02.4,
# besides the resolution) and NR-88 (VERSR-02.5, besides FHEVM_SOLIDITY_PACKAGE). `version check` also prints NR-36.
set -u
root="${1:-.}"
status=0
source "$(dirname "$0")/lib.sh"

run version check
run check consumer-lockfiles
run sync hh-v2-constants --check
exit "$status"
