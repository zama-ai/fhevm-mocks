#!/usr/bin/env bash
#
# Runs forge-fhevm-std's tests twice: as the engine decides, then rehearsing the newer-stack path.
#
# WHY THIS EXISTS. The engine prepares a production fork one way or the other, and decides alone (owner,
# 2026-12-08): a stack this release supports is swapped for the cleartext one; a stack on a newer protocol takes
# the newer-stack path (wrap, library signers, fork-time self-check). A newer stack only exists once a chain
# upgrades first, so the test build can force that path on every fork (FHEVM_TEST_FORCE_NEWER_PATH=true, read by
# test/support/forkPath/LibForkPath.sol, which replaces the engine's own file in this repository only). Every
# test entry point of this package runs its selection twice. A test that pins the way itself
# (`LibForkPath.pin`) runs the same way twice.
#
# The forge run itself, and the refusal of a run that ran no test, stay in ../../scripts/forge-test.sh:
# this script calls it once per way, with the same arguments. Other packages call that script directly:
# the way means nothing to them.
#
#   - FHEVM_TEST_LIST=1: one call. Listing selects the same tests in both runs, so the test engine sees
#     exactly what one run selects.
#   - FHEVM_TEST_FORCE_NEWER_PATH already set: one call, that way. A developer picks one run this way.
#     The anvil and anvil-mirror suites set it to false (package.json): on an anvil node the library puts
#     its own cleartext stack, so the rehearsal never applies there, and both runs would share one node,
#     the second meeting the stack the first one wrote (CI, 2026-12-08: "NOT A HOST CONTRACT").
#   - Otherwise: the engine's way, then the rehearsal. Both always run; the script fails when either failed.
#
# Usage: ./forge-test.sh [forge test args...]

set -uo pipefail

shared="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../scripts" && pwd)/forge-test.sh"

if [[ "${FHEVM_TEST_LIST:-}" == "1" || -n "${FHEVM_TEST_FORCE_NEWER_PATH+set}" ]]; then
  exec "${shared}" "$@"
fi

echo "==== forge-fhevm-std: as the engine decides (FHEVM_TEST_FORCE_NEWER_PATH unset)"
"${shared}" "$@"
engine_status=$?

echo "==== forge-fhevm-std: newer-stack path rehearsed (FHEVM_TEST_FORCE_NEWER_PATH=true)"
FHEVM_TEST_FORCE_NEWER_PATH=true "${shared}" "$@"
newer_status=$?

if [[ "${engine_status}" -ne 0 || "${newer_status}" -ne 0 ]]; then
  echo "forge-test.sh: engine run exit ${engine_status}, newer-stack rehearsal exit ${newer_status}." >&2
  if [[ "${engine_status}" -ne 0 ]]; then exit "${engine_status}"; fi
  exit "${newer_status}"
fi
