#!/usr/bin/env bash
#
# Checks TOPOR-05 on a workspace root: every line it prints is one finding, under the sub-rule ID it starts
# with, values as JSON. A wrong `publishedRelPath` can print under TOPOR-05.2 and TOPOR-05.3 too: each line is
# a finding of its own ID. Exit 0: TOPOR-05 holds. Exit 1: findings. Exit 2: not decided (no root, a
# `package.json` of a `dev` or `published` entry missing (a TOPOR-01.2 finding) or not a JSON object, or a
# command failed; the reason on stderr).
#
# Temporary: it stands in for `./fhevm-npm-cli check --rule TOPOR-05 --root <root>` until that command exists,
# and serves as the oracle of its tests. Delete it in the commit that makes that command pass them.
#
# Usage: rules/topology/checks/TOPOR-05.check.sh <root>
# Needs: bash, jq.
set -u

root="${1:-}"
if [ -z "$root" ] || [ ! -f "$root/npm-manifest.json" ]; then
  echo "usage: $0 <root>, where <root>/npm-manifest.json exists" >&2
  exit 2
fi
cd "$root" || exit 2
errors=$(mktemp)
trap 'rm -f "$errors"' EXIT

# Inputs: <key> missing | <key> not an object. The sub-rules are decided only when this prints nothing.
inputs=$(jq -r '.packages | to_entries[] | select(.value.kind | IN("dev", "published")) | .key' npm-manifest.json | while read -r k; do if [ -f "$k/package.json" ]; then jq -r --arg k "$k" 'select(type != "object") | "\($k) not an object"' "$k/package.json" 2>/dev/null || echo "$k not an object"; else echo "$k missing"; fi; done)
if [ -n "$inputs" ]; then
  echo "TOPOR-05 not decided: fix each package.json below first (missing is a TOPOR-01.2 finding)." >&2
  printf '%s\n' "$inputs" >&2
  exit 2
fi

# TOPOR-05.1: <key> publishedRelPath=<value>
published_paths() {
  jq -r '.packages | to_entries[] | select(.value.kind == "dev" and (.value.publishedRelPath | type) == "string" and .value.publishedRelPath != .key + "/pkg") | "\(.key) publishedRelPath=\(.value.publishedRelPath | tojson)"' npm-manifest.json |
    sed 's#^#TOPOR-05.1 #'
}

# TOPOR-05.2: <key> -> <target> kind=<kind>
target_kinds() {
  jq -r '.packages as $p | $p | to_entries[] | select(.value.kind == "dev" and (.value.publishedRelPath | type) == "string") | .value.publishedRelPath as $t | select($p[$t].kind != "published") | "\(.key) -> \($t) kind=\($p[$t].kind | tojson)"' npm-manifest.json |
    sed 's#^#TOPOR-05.2 #'
}

# TOPOR-05.3: <published key> owners=<count>
owner_counts() {
  jq -r '.packages as $p | $p | to_entries[] | select(.value.kind == "published") | .key as $k | ([$p[] | select(.kind == "dev" and .publishedRelPath == $k)] | length) as $n | select($n != 1) | "\($k) owners=\($n)"' npm-manifest.json |
    sed 's#^#TOPOR-05.3 #'
}

# TOPOR-05.4: <published key> scripts | devDependencies
published_fields() {
  jq -r '.packages | to_entries[] | select(.value.kind == "published" and ((.value.distribution // ["npm"]) | index("npm"))) | .key' npm-manifest.json | while read -r k; do jq -r --arg k "$k" '(select((.scripts // {}) | length > 0) | "\($k) scripts"), (select(has("devDependencies")) | "\($k) devDependencies")' "$k/package.json"; done |
    sed 's#^#TOPOR-05.4 #'
}

# TOPOR-05.5: <published key> <script>
published_forge_scripts() {
  jq -r '.packages | to_entries[] | select(.value.kind == "published") | .key' npm-manifest.json | while read -r k; do jq -r --arg k "$k" '.scripts // {} | to_entries[] | select((.key | IN("forge:fmt", "forge:lint")) and (.value | type == "string" and test("\\S"))) | "\($k) \(.key)"' "$k/package.json"; done |
    sed 's#^#TOPOR-05.5 #'
}

# TOPOR-05.6: <owner key> pack:tarball=<value>
pack_scripts() {
  jq -r '.packages as $p | $p | to_entries[] | select(.value.kind == "dev" and (.value.publishedRelPath | type) == "string") | select($p[.value.publishedRelPath].kind == "published" and (($p[.value.publishedRelPath].distribution // ["npm"]) | index("npm"))) | .key' npm-manifest.json | while read -r k; do jq -r --arg k "$k" '.scripts["pack:tarball"] as $c | select($c | type == "string" and test("^(node \\S*fhevm-npm\\.ts|\\S*fhevm-npm-cli) publish pack \\S+$") and (split(" ") | last) == $k | not) | "\($k) pack:tarball=\($c | tojson)"' "$k/package.json"; done |
    sed 's#^#TOPOR-05.6 #'
}

# TOPOR-05.7: <key> <script>
owner_only_scripts() {
  jq -r '.packages | to_entries[] | select(.value.kind != "dev") | .key' npm-manifest.json | while read -r k; do [ -f "$k/package.json" ] && jq -r --arg k "$k" '.scripts // {} | keys[] | select(IN("check:publint", "test:consumer")) | "\($k) \(.)"' "$k/package.json"; done |
    sed 's#^#TOPOR-05.7 #'
}

findings=$({ published_paths; target_kinds; owner_counts; published_fields; published_forge_scripts; pack_scripts; owner_only_scripts; } 2>>"$errors")
[ -n "$findings" ] && printf '%s\n' "$findings"
if [ -s "$errors" ]; then
  echo "TOPOR-05 not decided:" >&2
  cat "$errors" >&2
  exit 2
fi
[ -z "$findings" ]
