#!/usr/bin/env bash
#
# Checks TOPOR-04 on a workspace root: every line it prints is one finding, under the sub-rule ID it starts
# with, values as JSON. Exit 0: TOPOR-04 holds. Exit 1: findings. Exit 2: not decided (no root, a
# `package.json` missing (a TOPOR-01.2 finding) or not a JSON object, or a command failed; the reason on stderr).
#
# Temporary: it stands in for `./fhevm-npm-cli check --rule TOPOR-04 --root <root>` until that command exists,
# and serves as the oracle of its tests. Delete it in the commit that makes that command pass them.
#
# Usage: rules/topology/checks/TOPOR-04.check.sh <root>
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
inputs=$(jq -r '.packages | to_entries[] | select(.value.kind | IN("dev", "shared-helper", "internal-consumer", "published")) | .key' npm-manifest.json | while read -r k; do if [ -f "$k/package.json" ]; then jq -r --arg k "$k" 'select(type != "object") | "\($k) not an object"' "$k/package.json" 2>/dev/null || echo "$k not an object"; else echo "$k missing"; fi; done)
if [ -n "$inputs" ]; then
  echo "TOPOR-04 not decided: fix each package.json below first (missing is a TOPOR-01.2 finding)." >&2
  printf '%s\n' "$inputs" >&2
  exit 2
fi

P='.packages | to_entries[] | select(.value.kind | IN("dev", "shared-helper", "internal-consumer")) | .key'

# TOPOR-04.1: <key> name=<name>
names() {
  jq -r "$P" npm-manifest.json | while read -r k; do jq -r --arg k "$k" 'select(if (.name | type) == "string" then (.name | endswith("-dev") | not) else true end) | "\($k) name=\(.name | tojson)"' "$k/package.json"; done |
    sed 's#^#TOPOR-04.1 #'
}

# TOPOR-04.2: <key> private=<value>
private_flags() {
  jq -r "$P" npm-manifest.json | while read -r k; do jq -r --arg k "$k" 'select(.private != true) | "\($k) private=\(.private | tojson)"' "$k/package.json"; done |
    sed 's#^#TOPOR-04.2 #'
}

# TOPOR-04.3: <key> version=<value>
versions() {
  jq -r "$P" npm-manifest.json | while read -r k; do jq -r --arg k "$k" 'select(.version != "0.0.0") | "\($k) version=\(.version | tojson)"' "$k/package.json"; done |
    sed 's#^#TOPOR-04.3 #'
}

# TOPOR-04.4: <key> name=<name>
published_names() {
  jq -r '.packages | to_entries[] | select(.value.kind == "published") | .key' npm-manifest.json | while read -r k; do jq -r --arg k "$k" 'select((.name | type) == "string" and (.name | endswith("-dev"))) | "\($k) name=\(.name | tojson)"' "$k/package.json"; done |
    sed 's#^#TOPOR-04.4 #'
}

findings=$({ names; private_flags; versions; published_names; } 2>>"$errors")
[ -n "$findings" ] && printf '%s\n' "$findings"
if [ -s "$errors" ]; then
  echo "TOPOR-04 not decided:" >&2
  cat "$errors" >&2
  exit 2
fi
[ -z "$findings" ]
