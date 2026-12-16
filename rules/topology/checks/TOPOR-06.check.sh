#!/usr/bin/env bash
#
# Checks TOPOR-06 on a workspace root: every line it prints is one finding, under the sub-rule ID it starts
# with. Exit 0: TOPOR-06 holds. Exit 1: findings. Exit 2: not decided (no root, or a command failed; the reason
# on stderr, and the lines printed are still findings). TOPOR-06.1 skips the lines of TOPOR-06.reviewed.txt,
# next to this script.
#
# Temporary: it stands in for `./fhevm-npm-cli check --rule TOPOR-06 --root <root>` until that command exists,
# and serves as the oracle of its tests. Delete it in the commit that makes that command pass them.
#
# Usage: rules/topology/checks/TOPOR-06.check.sh <root>
# Needs: bash, grep, sed, xargs.
set -u

root="${1:-}"
if [ -z "$root" ] || [ ! -f "$root/npm-manifest.json" ]; then
  echo "usage: $0 <root>, where <root>/npm-manifest.json exists" >&2
  exit 2
fi
reviewed="$(cd "$(dirname "$0")" && pwd)/TOPOR-06.reviewed.txt"
cd "$root" || exit 2
errors=$(mktemp)
trap 'rm -f "$errors"' EXIT

# TOPOR-06.1: <file>:<line> that obtains or uses a repository root, or passes a pathspec in a file that holds
# one, and is not reviewed.
repository_roots() {
  local R='show-toplevel|show-prefix|gitRepositoryRoot|resolveRepoRoot|gitRepoRoot|\b(repositoryRoot|repoRoot)\b'
  { grep -rE "$R" fhevm-npm --include='*.ts' --exclude-dir=node_modules --exclude-dir=test; grep -rlE "$R" fhevm-npm --include='*.ts' --exclude-dir=node_modules --exclude-dir=test | xargs grep -HE "'--', "; } | sed -E 's/^([^:]+):[[:space:]]*/\1:/' | sort -u | grep -vxFf "$reviewed" |
    sed 's#^#TOPOR-06.1 #'
}

# TOPOR-06.2: a line when no test that runs has the name.
below_root_test() {
  grep -hE "^[[:space:]]*(void )?test\(['\"\`][^'\"\`]*below the repository root" fhevm-npm/test/*.test.ts | grep -vqE 'todo|skip' || echo "TOPOR-06.2 no test named '… below the repository root …'"
}

# TOPOR-06.3: <check> that runs before check manifest-coverage, or a line that does not stop the gate.
gate_order() {
  local G
  G=$(sed -n '/^check-npm-cli-pre-build:/,/^$/p' Makefile | grep -vE '^[[:space:]]*@?#')
  echo "$G" | grep -q 'run-fhevm-npm,check manifest-coverage' || echo "TOPOR-06.3 no check manifest-coverage"
  echo "$G" | grep -oE 'run-fhevm-npm,[a-z0-9 -]+' | sed 's/run-fhevm-npm,//; s/ *$//' | sed '/^check manifest-coverage/q' | grep -vE '^check (manifest-coverage|fhetest-consistency)( |$)' | sed 's#^#TOPOR-06.3 runs before check manifest-coverage: #'
  echo "$G" | grep -E '^[[:space:]]-|\|\| *(true|:)|; *true' | sed 's#^#TOPOR-06.3 does not stop the gate: #'
}

findings=$({ repository_roots; below_root_test; gate_order; } 2>>"$errors")
[ -n "$findings" ] && printf '%s\n' "$findings"
if [ -s "$errors" ]; then
  echo "TOPOR-06 not decided:" >&2
  cat "$errors" >&2
  exit 2
fi
[ -z "$findings" ]
