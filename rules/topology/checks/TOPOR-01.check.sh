#!/usr/bin/env bash
#
# Checks TOPOR-01 on a workspace root: every line it prints is one finding, under the sub-rule ID it starts
# with. Exit 0: TOPOR-01 holds. Exit 1: findings. Exit 2: not decided (no root, or no npm-manifest.json).
#
# Temporary: it stands in for `./fhevm-npm-cli check --rule TOPOR-01 --root <root>` until that command exists,
# and serves as the oracle of its tests. Delete it in the commit that makes that command pass them.
#
# Usage: rules/topology/checks/TOPOR-01.check.sh <root>
# Needs: bash, git, jq, realpath, comm.
set -uo pipefail

root="${1:-}"
if [ -z "$root" ] || [ ! -f "$root/npm-manifest.json" ]; then
  echo "usage: $0 <root>, where <root>/npm-manifest.json exists" >&2
  exit 2
fi
cd "$root" || exit 2

# TOPOR-01.1 and TOPOR-01.2: a key on disk only, or in the manifest only.
discovered_keys() {
  {
    git ls-files -z --cached --others --exclude-standard -- ':(glob)**/package.json' \
      $(jq -r '.inventory.exclude[]? | ":(exclude,glob)" + ltrimstr("./") + "/**"' npm-manifest.json) \
      $([ -f fhevm-npm/fhevm-npm.ts ] && echo ':(exclude,glob)fhevm-npm/**') | tr '\0' '\n'
    jq -r '[.inventory.exclude[]? + "/"] as $x | .packages | to_entries[] | select(.value.kind == "standalone") | .key as $k | select(any($x[]; . as $e | $k | startswith($e)) | not) | ($k | ltrimstr("./")) + "/package.json"' npm-manifest.json
  } | while read -r f; do [ -f "$f" ] && echo "$f"; done | sed -E 's#^package\.json$#.#; s#^(.+)/package\.json$#./\1#' | sort -u
}
coverage() {
  comm -3 <(discovered_keys) <(jq -r '.packages | keys[]' npm-manifest.json | sort) |
    awk -F '\t' '{ if ($1 == "") print "TOPOR-01.2 in the manifest only: " $2; else print "TOPOR-01.2 on disk only: " $1 }'
}

# TOPOR-01.2: a key written twice in `packages`.
duplicate_keys() {
  jq -r --stream 'select(.[0][0] == "packages") | if length == 2 and (.[0] | length) == 2 then .[0][1], "|" elif length == 2 and (.[0] | length) > 2 then .[0][1] elif length == 1 and (.[0] | length) == 3 then "|" else empty end' npm-manifest.json |
    uniq | grep -vx '|' | sort | uniq -d | sed 's#^#TOPOR-01.2 written twice: #'
}

# TOPOR-01.3: a workspace path that resolves outside its root.
paths_outside() {
  jq -r '(.packages | keys[] | ". \(.)/package.json"), (.inventory.exclude[]? | ". \(.)"), (.packages[] | .publishedRelPath? // empty | ". \(.)"), (.tarballs.relPath? // empty | ". \(.)"), (.docs.products? // {} | to_entries[] | ". \(.key)", ". \(.value.generator)"), (.packages | to_entries[] | .key as $k | .value.vendored[]? | ("\($k) \(.relPath)", (.source | strings | ". \(.)")))' npm-manifest.json |
    while read -r b p; do
      f=$(realpath "$b/$p" 2>/dev/null) || continue
      r=$(realpath "$b")
      case "$f/" in "$r"/*) ;; *) echo "TOPOR-01.3 $p -> $f" ;; esac
    done
}

# TOPOR-01.4: a value that names no key of `packages`.
unknown_references() {
  jq -r '.packages as $p | [(.packages[] | .memberOf?, (.consumerTests? // {} | .[]?[]?)), (.generations? // {} | .[] | .current, .previous?)] | map(select(type == "string" and test("^\\.(?:/(?!\\.{1,2}(?:/|$))[A-Za-z0-9._-]+)*$") and $p[.] == null)) | .[]' npm-manifest.json |
    sed 's#^#TOPOR-01.4 names no key: #'
}

findings=$(coverage; duplicate_keys; paths_outside; unknown_references)
if [ -n "$findings" ]; then
  printf '%s\n' "$findings"
  exit 1
fi
exit 0
