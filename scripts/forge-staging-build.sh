#!/usr/bin/env bash
#
# (Re)builds the ready-to-mirror branch from scratch: one parentless commit whose tree is exactly
# foundry/forge-fhevm-std/pkg of a source commit. Whatever the branch held before is replaced, never built
# upon, so deleting the branch and running this again gives the same result.
#
# WHY THIS EXISTS. The branch is what the mirror would receive, and what forge-consumer-test.sh installs.
# CI keeps forge-X.Y.x on GitHub equal to its release/X.Y.x branch (sdk-cleartext-forge-staging.yml runs
# this in remote mode); a developer builds the same commit as a local branch to test it before pushing.
#
# THE SAME COMMIT EVERY TIME. Author, committer and both dates are those of the source commit, and the
# message names it (`forge staging of <sha>`), so building the same source always gives the same commit
# SHA, locally (without --working-tree) and in CI. But remote mode keeps the existing commit while the
# pkg/ tree is unchanged, and that commit names an older source: to compare a local build with the branch
# on GitHub, compare trees (`<commit>^{tree}`), not commits.
#
# Usage: ./scripts/forge-staging-build.sh [<source>] [options]
#
#   <source>            commit whose pkg/ is used (default HEAD). In remote mode, a full commit SHA.
#
#   Local mode (the default): (re)create a branch of this repository. It is never pushed.
#   --branch NAME       the local branch to (re)create (default local/forge-staging). Not forge-X.Y.x:
#                       that name belongs to the branch CI owns on GitHub. An existing branch is replaced
#                       only if it is itself a staging build (one parentless `forge staging of` commit).
#   --working-tree      take pkg/ from the working tree, uncommitted changes included, instead of from
#                       <source>; <source> then only gives the author and the dates.
#
#   Remote mode: rebuild forge-X.Y.x on a remote, as CI does.
#   --release BRANCH    the release branch, release/X.Y.x; the staging branch is forge-X.Y.x. Required.
#                       If <source> is no longer the tip of BRANCH on the remote, nothing is pushed: a
#                       re-run of an old CI run would otherwise put old content back.
#   --github REPO       the remote is github.com/REPO (owner/name). Reads are anonymous; the push uses the
#                       token in FHEVM_PUSH_TOKEN, which never appears in the output.
#   --remote URL        any other git URL or path, read and pushed as is (no token). For testing.
#
#   --output FILE       append `commit=<sha>` and `changed=<true|false>` to FILE (CI passes
#                       $GITHUB_OUTPUT). `commit` is empty when a stale remote run pushes nothing.
#   -h, --help          print this header and exit.
#
# The last line printed is always `commit=<sha> changed=<true|false>`.
#
# Examples:
#   ./scripts/forge-staging-build.sh --working-tree                      # local/forge-staging from your edits
#   ./scripts/forge-consumer-test.sh "$PWD" <printed commit> --keep    # then test it
#   ./scripts/forge-staging-build.sh "$GITHUB_SHA" --release release/0.14.x --github zama-ai/fhevm-mocks
#
set -euo pipefail

readonly PKG=foundry/forge-fhevm-std/pkg

usage() {
  sed -n '2,/^set -euo pipefail$/p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//; $d'
}

fail() {
  echo "forge-staging-build: $*" >&2
  exit 1
}

source_ref=HEAD
branch=local/forge-staging
working_tree=0
release=""
github=""
remote=""
output=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    -h | --help) usage; exit 0 ;;
    --branch) [[ $# -ge 2 ]] || fail "--branch needs a value"; branch="$2"; shift 2 ;;
    --working-tree) working_tree=1; shift ;;
    --release) [[ $# -ge 2 ]] || fail "--release needs a value"; release="$2"; shift 2 ;;
    --github) [[ $# -ge 2 ]] || fail "--github needs a value"; github="$2"; shift 2 ;;
    --remote) [[ $# -ge 2 ]] || fail "--remote needs a value"; remote="$2"; shift 2 ;;
    --output) [[ $# -ge 2 ]] || fail "--output needs a value"; output="$2"; shift 2 ;;
    -*) fail "unknown option $1 (see --help)" ;;
    *) source_ref="$1"; shift ;;
  esac
done

cd "$(git rev-parse --show-toplevel)"

report() { # <commit> <changed>
  echo "commit=$1 changed=$2"
  if [[ -n "$output" ]]; then
    printf 'commit=%s\nchanged=%s\n' "$1" "$2" >> "$output"
  fi
}

# The source commit gives the author and the dates; its pkg/ is the content unless --working-tree.
source_sha="$(git rev-parse --verify "${source_ref}^{commit}")" || fail "<source> '$source_ref' is not a commit"

build_commit() { # <tree> <message>  → prints the commit
  GIT_AUTHOR_NAME="$(git log -1 --format=%an "$source_sha")" \
  GIT_AUTHOR_EMAIL="$(git log -1 --format=%ae "$source_sha")" \
  GIT_AUTHOR_DATE="$(git log -1 --format=%aI "$source_sha")" \
  GIT_COMMITTER_NAME="$(git log -1 --format=%cn "$source_sha")" \
  GIT_COMMITTER_EMAIL="$(git log -1 --format=%ce "$source_sha")" \
  GIT_COMMITTER_DATE="$(git log -1 --format=%cI "$source_sha")" \
  git commit-tree "$1" -m "$2"
}

# --- remote mode -----------------------------------------------------------------------------------------
if [[ -n "$release" || -n "$github" || -n "$remote" ]]; then
  [[ "$working_tree" -eq 0 ]] || fail "--working-tree is for local mode only: CI builds committed content"
  [[ -n "$release" ]] || fail "remote mode needs --release release/X.Y.x"
  [[ "$release" =~ ^release/[0-9]+\.[0-9]+\.x$ ]] || fail "--release must be release/X.Y.x, got '$release'"
  [[ -n "$github" && -z "$remote" || -z "$github" && -n "$remote" ]] || fail "remote mode needs exactly one of --github or --remote"
  [[ "$source_ref" =~ ^[0-9a-f]{40}$ ]] || fail "in remote mode <source> must be a full commit SHA, got '$source_ref'"
  staging="forge-${release#release/}"

  if [[ -n "$github" ]]; then
    [[ "$github" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || fail "--github must be owner/name, got '$github'"
    [[ -n "${FHEVM_PUSH_TOKEN:-}" ]] || fail "--github needs the push token in FHEVM_PUSH_TOKEN"
    read_url="https://github.com/${github}.git"
    push_url="https://x-access-token:${FHEVM_PUSH_TOKEN}@github.com/${github}.git"
  else
    read_url="$remote"
    push_url="$remote"
  fi

  tip="$(git ls-remote "$read_url" "refs/heads/${release}" | cut -f1)"
  [[ -n "$tip" ]] || fail "${release} does not exist on the remote: wrong --release, --github or --remote?"
  if [[ "$tip" != "$source_sha" ]]; then
    echo "::notice::${source_sha} is no longer the tip of ${release} (${tip}); a newer run owns ${staging}"
    report "" false
    exit 0
  fi

  tree="$(git rev-parse "${source_sha}:${PKG}")"
  old="$(git ls-remote "$read_url" "refs/heads/${staging}" | cut -f1)"
  if [[ -n "$old" ]]; then
    # No --depth: a shallow fetch would turn a developer's full clone into a shallow one.
    git fetch -q "$read_url" "refs/heads/${staging}"
    if [[ "$(git rev-parse 'FETCH_HEAD^{tree}')" == "$tree" ]]; then
      echo "${staging} already holds ${PKG} of ${release} @ ${source_sha}: ${old}"
      report "$old" false
      exit 0
    fi
  fi

  commit="$(build_commit "$tree" "forge staging of ${source_sha}")"
  # The lease refuses the push if the branch moved since it was read; an empty value means "must not
  # exist yet". The push URL may hold the token: git prints only the ref names.
  git push -q --force-with-lease="refs/heads/${staging}:${old}" "$push_url" "${commit}:refs/heads/${staging}"
  echo "${staging} = ${commit} (${PKG} of ${release} @ ${source_sha})"
  report "$commit" true
  exit 0
fi

# --- local mode ------------------------------------------------------------------------------------------
[[ "$branch" != forge-* ]] || fail "--branch $branch: forge-X.Y.x is the name CI owns on GitHub; pick a local name"

if [[ "$working_tree" -eq 1 ]]; then
  # A temporary index: the real one, and so what you have staged, is never touched.
  index="$(mktemp)"
  trap 'rm -f "$index"' EXIT
  GIT_INDEX_FILE="$index" git read-tree "$source_sha"
  GIT_INDEX_FILE="$index" git add -A -- "$PKG"
  tree="$(git rev-parse "$(GIT_INDEX_FILE="$index" git write-tree):${PKG}")"
  message="forge staging of the working tree on ${source_sha}"
else
  tree="$(git rev-parse "${source_sha}:${PKG}")"
  message="forge staging of ${source_sha}"
fi

changed=true
if old="$(git rev-parse -q --verify "refs/heads/${branch}")"; then
  # Replace only a staging build: one parentless commit whose message starts with `forge staging of`.
  # Anything else (--branch main, say) would lose its history.
  [[ -z "$(git log -1 --format=%P "$old")" && "$(git log -1 --format=%s "$old")" == "forge staging of "* ]] \
    || fail "branch $branch exists and is not a staging build; refusing to replace it"
  [[ "$(git rev-parse "${old}^{tree}")" != "$tree" ]] || changed=false
fi
commit="$(build_commit "$tree" "$message")"
git branch -f "$branch" "$commit"
if [[ "$working_tree" -eq 1 ]]; then
  echo "${branch} = ${commit} (${PKG} of the working tree on ${source_sha})"
else
  echo "${branch} = ${commit} (${PKG} of ${source_sha})"
fi
report "$commit" "$changed"
