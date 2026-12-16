#!/usr/bin/env bash
#
# Checks TOPOR-03 on a workspace root: every line it prints is one finding, under the sub-rule ID it starts
# with. Exit 0: TOPOR-03 holds. Exit 1: findings. Exit 2: not decided (no root, or a command failed; the reason
# on stderr, and the lines printed are still findings).
#
# Temporary: it stands in for `./fhevm-npm-cli check --rule TOPOR-03 --root <root>` until that command exists,
# and serves as the oracle of its tests. Delete it in the commit that makes that command pass them.
#
# Usage: rules/topology/checks/TOPOR-03.check.sh <root>
# Needs: bash, jq, comm, awk.
set -u

root="${1:-}"
if [ -z "$root" ] || [ ! -f "$root/npm-manifest.json" ]; then
  echo "usage: $0 <root>, where <root>/npm-manifest.json exists" >&2
  exit 2
fi
cd "$root" || exit 2
errors=$(mktemp)
trap 'rm -f "$errors"' EXIT

# TOPOR-03.1: <package key> <glob entry>
glob_entries() {
  jq -r '.packages | keys[]' npm-manifest.json | while read -r k; do jq -r --arg k "$k" '.workspaces[]? | select(test("[*?\\[\\]{}]")) | "\($k) \(.)"' "$k/package.json"; done |
    sed 's#^#TOPOR-03.1 glob entry: #'
}

# TOPOR-03.2: <root> <path> listed only in workspaces, or expected only. A path that is a `standalone` entry is
# a TOPOR-03.3 finding.
workspace_lists() {
  local standalone
  standalone=$(jq -r '.packages | to_entries[] | select(.value.kind == "standalone") | .key' npm-manifest.json)
  comm -3 <(jq -r '.packages | to_entries[] | select(.value.kind == "workspace-root") | .key' npm-manifest.json | while read -r r; do jq -r --arg r "$r" '.workspaces[]? | select(test("[*?\\[\\]{}]") | not) | "\($r) \(.)"' "$r/package.json"; done | sort) <(jq -r '.packages | to_entries[] | select(.value.member) | (.value.memberOf // ".") as $r | "\($r) \(if $r == "." then .key[2:] else .key[($r | length) + 1:] end)"' npm-manifest.json | sort) |
    STANDALONE="$standalone" awk '
      BEGIN { n = split(ENVIRON["STANDALONE"], keys, "\n"); for (i = 1; i <= n; i++) isStandalone[keys[i]] = 1 }
      {
        side = "listed only in workspaces"; line = $0
        if (substr(line, 1, 1) == "\t") { side = "expected only"; line = substr(line, 2) }
        r = line; sub(/ .*/, "", r); p = substr(line, length(r) + 2)
        key = (r == ".") ? "./" p : r "/" p
        print ((key in isStandalone) ? "TOPOR-03.3" : "TOPOR-03.2") " " side ": " line
      }'
}

# TOPOR-03.3: <key> <kind> member=<value>
member_flags() {
  jq -r '.packages | to_entries[] | select(.value.kind != "published" and .value.member != (.value.kind | IN("dev", "shared-helper", "internal-consumer"))) | "\(.key) \(.value.kind) member=\(.value.member)"' npm-manifest.json |
    sed 's#^#TOPOR-03.3 #'
}

# TOPOR-03.4: <name> held by two or more published members
shared_names() {
  jq -r '.packages | to_entries[] | select(.value.kind == "published" and .value.member) | .key' npm-manifest.json | while read -r k; do jq -r .name "$k/package.json"; done | sort | uniq -d |
    sed 's#^#TOPOR-03.4 name held twice: #'
}

# TOPOR-03.5: <key> memberOf=<root>
member_roots() {
  jq -r '.packages | [to_entries[] | select(.value.kind == "workspace-root" and .key != ".") | .key] as $roots | to_entries[] | select(.value.member) | (.value.memberOf // ".") as $r | .key as $k | select(if $r == "." then any($roots[]; . as $o | $k | startswith($o + "/")) else ($k | startswith($r + "/")) | not end) | "\($k) memberOf=\($r)"' npm-manifest.json |
    sed 's#^#TOPOR-03.5 #'
}

findings=$({ glob_entries; workspace_lists; member_flags; shared_names; member_roots; } 2>>"$errors")
[ -n "$findings" ] && printf '%s\n' "$findings"
if [ -s "$errors" ]; then
  echo "TOPOR-03 not decided:" >&2
  cat "$errors" >&2
  exit 2
fi
[ -z "$findings" ]
