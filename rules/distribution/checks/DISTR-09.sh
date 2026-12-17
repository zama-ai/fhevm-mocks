#!/usr/bin/env bash
# Temporary check of DISTR-09.1 and DISTR-09.2 for foundry/forge-fhevm-std/pkg only, until
# `./fhevm-npm-cli check --rule DISTR-09` decides it (DISTI-06).
# Usage, from the validator's repository: rules/distribution/checks/DISTR-09.sh
# Reads npmjs.com, once per release tag of this repository whose pkg/package.json says its version.
# Exit 0: the step finds nothing. 1: findings, or a read failure: the script cannot tell them apart today.
set -u
status=0

for tag in $(git tag -l 'v[0-9]*.[0-9]*.[0-9]*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V); do
  version=$(git show "$tag:foundry/forge-fhevm-std/pkg/package.json" 2>/dev/null | jq -r '.version // empty')
  [ "v$version" = "$tag" ] || continue
  echo "\$ ./scripts/forge-mirror.sh npm $tag"
  ./scripts/forge-mirror.sh npm "$tag" || status=1
done
exit "$status"
