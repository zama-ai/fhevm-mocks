#!/usr/bin/env bash
# Temporary check of DISTR-11.1, DISTR-11.2 and DISTR-11.6 for foundry/forge-fhevm-std/pkg only, until
# `./fhevm-npm-cli check --rule DISTR-11` decides it (DISTI-06, DISTI-07).
# Usage, from the validator's repository: rules/distribution/checks/DISTR-11.sh
# Reads GitHub and npmjs.com and runs the consumer test, once per release tag of this repository whose
# pkg/package.json says its version. It reads neither the layout of main nor the writes of the mirror.
# --backfill: the consumer test, which DISTR-11 does not ask for, reads its dependencies from the tag, so a release
# whose README predates the consumer-test markers (v0.14.0, v0.14.1) is not a finding.
# Exit 0: the step finds nothing. 1: findings, or a read failure: the script cannot tell them apart today.
set -u
status=0

for tag in $(git tag -l 'v[0-9]*.[0-9]*.[0-9]*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V); do
  version=$(git show "$tag:foundry/forge-fhevm-std/pkg/package.json" 2>/dev/null | jq -r '.version // empty')
  [ "v$version" = "$tag" ] || continue
  echo "\$ ./scripts/forge-mirror.sh final-check $tag --backfill"
  ./scripts/forge-mirror.sh final-check "$tag" --backfill || status=1
done
exit "$status"
