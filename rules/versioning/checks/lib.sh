#!/usr/bin/env bash
# Shared by the temporary checks of rules/versioning/checks/, sourced from the validator's repository.
# Each script sets root and status before it sources this file.

# Runs one fhevm-npm command. Any finding makes the result 1; any other failure, with no finding, 2.
run() {
  echo "\$ ./fhevm-npm-cli $* --root $root"
  ./fhevm-npm-cli "$@" --root "$root"
  local code=$?
  if [ "$code" -eq 1 ]; then status=1; elif [ "$code" -ne 0 ] && [ "$status" -eq 0 ]; then status=2; fi
}

finding() { echo "$*"; status=1; }
undecided() { echo "not decided: $*"; [ "$status" -eq 0 ] && status=2; }

# The published packages as `version list --json` gives them, or exit 2.
packages_json() {
  ./fhevm-npm-cli version list --json --root "$root" 2>/dev/null || { echo "not decided: version list failed"; exit 2; }
}

# The folders of the live generations: one line "<role> <folder>", role current or previous.
live_folders() {
  jq -r '.generations // {} | to_entries[] | .value
    | ("current " + .current),
      (.previous | if type == "object" then "previous " + .path elif type == "string" then "previous " + . else empty end)' \
    "$root/npm-manifest.json"
}

# The D-02 line of a generation folder (v<N>: 0.<N>; v<M>.<N>: <M>.<N>), empty when it will never be released.
line_of() {
  local base l=''
  base=$(basename "$1")
  if [[ $base =~ ^v(0|[1-9][0-9]*)$ ]]; then l="0.${BASH_REMATCH[1]}"
  elif [[ $base =~ ^v([1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then l="${BASH_REMATCH[1]}.${BASH_REMATCH[2]}"; fi
  local never
  never=$(sed -n "s/.*NEVER_RELEASED_GENERATIONS[^=]*= *\[\(.*\)\];.*/\1/p" fhevm-npm/base/generation-names.ts | tr -d "' ")
  case ",$never," in *",$l,"*) l='' ;; esac
  echo "$l"
}

# 0 when the tags are fetched: a clone that is not shallow and holds some v* tag.
tags_fetched() {
  [ "$(git -C "$root" rev-parse --is-shallow-repository 2>/dev/null)" = false ] && [ -n "$(git -C "$root" tag -l 'v*')" ]
}

# The releases (VERSD-04) of a key among the given tags, one version per line.
releases_of() {
  local key=$1; shift
  local prefix path t v
  prefix=$(git -C "$root" rev-parse --show-prefix)
  path="${prefix}${key#./}/package.json"
  for t in "$@"; do
    case "$t" in *-*) continue ;; esac
    v=$(git -C "$root" show "$t:$path" 2>/dev/null | jq -r '.version // empty' 2>/dev/null)
    [ "$v" = "${t#v}" ] && echo "$v"
  done
}
