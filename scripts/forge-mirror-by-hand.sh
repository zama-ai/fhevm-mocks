#!/usr/bin/env bash
#
# Mirrors one release of @fhevm/forge into zama-ai/fhevm-forge, by hand, step by step, then copies it to the
# mirror's main. It only chains the steps of scripts/forge-mirror.sh (in the same folder), a thin caller of
# the mirroring engine (`./fhevm-npm-cli mirror`), and asks before every write.
#
# Usage: ./scripts/forge-mirror-by-hand.sh [--dry-run] vX.Y.Z
#        ./scripts/forge-mirror-by-hand.sh --help
#
#   --dry-run   a rehearsal: writes nothing on GitHub and creates no branch, and asks nothing. Locally it only
#               fetches (from origin: the tag vX.Y.Z and the pinned branch; objects of the mirror), and the
#               consumer test runs in a temporary folder. Every step of forge-mirror.sh runs with --dry-run;
#               a step that fails is listed at the end, and the rehearsal exits 1.
#   -h, --help  print this help and exit.
#
# Example, for v0.14.1, from a clean checkout of origin/release/0.14.x:
#
#   git switch release/0.14.x && git pull --ff-only
#   ./scripts/forge-mirror-by-hand.sh --dry-run v0.14.1   # rehearse: writes nothing on GitHub, asks nothing
#   ./scripts/forge-mirror-by-hand.sh v0.14.1             # the real run: type v0.14.1 to confirm it, then
#                                                         # answer y or n before each write
#
# Without --dry-run, every write runs first with --dry-run, then for real once you answer y. Answer n to stop.
# The script reads where the release stands first (forge-mirror.sh status), so running it again resumes: the
# steps already done are skipped.
#
# ONLY REVIEWED CODE RUNS. origin must be zama-ai/fhevm-mocks. The code that runs (this script,
# forge-mirror.sh, forge-consumer-test.sh, the engine: fhevm-npm-cli and every tracked file of fhevm-npm/, and
# npm-manifest.json, which gives the engine its arguments) must be, byte for byte, the one of
# origin/release/0.14.x, with no untracked file among it; the
# two files that give the consumer test its dependency versions must be the ones of the tag (the stop says how
# to restore them). This is checked at the start and again before every step, so a checkout or an edit during
# a pause stops the run. Otherwise the run stops, the rehearsal too. FORGE_MIRROR_UNPINNED=1 lets a --dry-run
# go on anyway, to rehearse a script that is not merged yet; then the "writes nothing" above rests on
# unreviewed code. A real run never accepts it.
# (A modified copy of this script can drop the check: the check guards against mistakes, not against you.)
#
# Step 9 is the engine's step `main`: main moves forward to the highest published release of the mirror, with
# your own git credentials, or FHEVM_MIRROR_TOKEN when it is set.
#
set -euo pipefail

# The whole script is one function, called on the last line: bash has read all of it before anything runs,
# so an edit of this file during a pause changes nothing in the run.
main() {

# =========================================================================================================
# Settings
# =========================================================================================================

if [[ "${1:-}" == -h || "${1:-}" == --help ]]; then
  usage
  exit 0
fi
DRY_RUN=0
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=1
  shift
fi
TAG="${1:-}"
[[ $# -eq 1 && "$TAG" =~ ^v([0-9]+)\.([0-9]+)\.[0-9]+$ ]] || { echo "usage: $0 [--dry-run] vX.Y.Z (see --help)" >&2; exit 1; }
LINE="release/${BASH_REMATCH[1]}.${BASH_REMATCH[2]}.x"

SOURCE_REPO="zama-ai/fhevm-mocks"
MIRROR_REPO="zama-ai/fhevm-forge"
MIRROR_URL="https://github.com/${MIRROR_REPO}.git" # the same URL as forge-mirror.sh
PIN_BRANCH="release/0.14.x"                       # where the reviewed mirror scripts live
# The reviewed code: the scripts, and the engine they call with what it reads.
PINNED_PATHS=(scripts/forge-mirror-by-hand.sh scripts/forge-mirror.sh scripts/forge-consumer-test.sh fhevm-npm-cli fhevm-npm npm-manifest.json)
TAG_FILES=(foundry/forge-fhevm-std/package.json foundry/forge-fhevm-std/foundry.toml) # read by the consumer test
# The README markers the consumer test reads; a README without one of them predates the markers (DISTI-09): its
# consumer test reads TAG_FILES from the tag.
MARKERS=('<!-- consumer-test: ' '<!-- consumer-test-forge: ')
PKG="foundry/forge-fhevm-std/pkg"
PREVIEW="forge-${TAG}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && git rev-parse --show-toplevel)"
cd "$ROOT"
MIRROR="./scripts/forge-mirror.sh"

FAILED=()     # dry run: the steps that did not pass
MAIN_RESULT="not reached"
PIN_COMMIT=""
UNPINNED_NOTED=0

[[ "$DRY_RUN" -eq 0 ]] || banner "DRY RUN of $TAG: nothing written on GitHub, no branch created, nothing asked"

# -----------------------------------------------------------------------
# Confirm the version
#    A real run starts only once you type the version again: the tag it
#    creates on the mirror is for good.
# -----------------------------------------------------------------------
if [[ "$DRY_RUN" -eq 0 ]]; then
  banner "Mirror $TAG to $MIRROR_REPO ($LINE), then copy it to main"
  read -r -p "Type the version to mirror ($TAG) to go on: " typed || stop "no answer: nothing was done"
  [[ "$typed" == "$TAG" ]] || stop "you typed '$typed', not $TAG: nothing was done"
fi

# -----------------------------------------------------------------------
# 0. Where the release stands
#    origin is zama-ai/fhevm-mocks; the scripts that run are the
#    reviewed ones. Then the tag fetched from origin (nothing is tagged
#    here: it must be published on origin), and forge-mirror.sh status:
#    the steps already done are skipped below.
# -----------------------------------------------------------------------
banner "0. Where $TAG stands ($LINE)"
[[ "$(git remote get-url origin)" =~ ^(https://|ssh://git@|git@)github\.com[:/]${SOURCE_REPO}(\.git)?$ ]] \
  || stop "origin is $(git remote get-url origin), not $SOURCE_REPO"
git fetch origin tag "$TAG"
git fetch -q origin "refs/heads/$PIN_BRANCH"
PIN_COMMIT="$(git rev-parse FETCH_HEAD)"
echo "pinned: the scripts of origin/$PIN_BRANCH at $PIN_COMMIT"
check_pins verbose
read_state
echo "next step: $NEXT"

# -----------------------------------------------------------------------
# 1. Build the preview
#    Local only: the branch forge-<tag>, the mirror's line plus one
#    commit. Kept when it already exists (a run that stopped later).
# -----------------------------------------------------------------------
banner "1. Build the preview $PREVIEW"
if after push; then
  echo "skipped: $LINE already holds $TAG"
else
  has_preview || write_step build
  if has_preview; then
    read_step verify
    git --no-pager log --stat -2 "$PREVIEW"
    [[ "$DRY_RUN" -eq 1 ]] || ask "Is this what must be mirrored?" || stop "after the review of $PREVIEW"
  fi
fi

# -----------------------------------------------------------------------
# 2. Consumer test
#    Local only: the README quickstart, built against the preview.
#    (push, in step 5, runs it again before it writes.)
# -----------------------------------------------------------------------
banner "2. Consumer test on $PREVIEW"
if after push; then
  echo "skipped: $LINE already holds $TAG"
elif has_preview || ! not_yet "needs the preview $PREVIEW (step 1)"; then
  read_step test
fi

# -----------------------------------------------------------------------
# 3. Preview on GitHub (optional)
#    Pushes forge-<tag> to origin, and installs it from there.
# -----------------------------------------------------------------------
banner "3. Preview on GitHub (optional)"
if after push; then
  echo "skipped: $LINE already holds $TAG"
elif has_preview || ! not_yet "needs the preview $PREVIEW (step 1)"; then
  if mirror preview-push --dry-run "$TAG"; then
    if [[ "$DRY_RUN" -eq 0 ]] && ask "Push $PREVIEW to origin and test it from GitHub?"; then
      mirror preview-push "$TAG"
      mirror preview-test "$TAG"
    fi
  else
    echo "skipped: preview-push cannot run (see above); this step is optional"
  fi
fi

# -----------------------------------------------------------------------
# 4. npm
#    Read-only: npm has this version, with exactly pkg/ at the tag.
# -----------------------------------------------------------------------
banner "4. npm check"
read_step npm

# -----------------------------------------------------------------------
# 5. Push to the mirror
#    The first release of a line is pushed as the line itself. A later
#    one goes to the branch mirror-<tag>: open a PR from it into the
#    line, and merge it with a MERGE COMMIT (never squash or rebase).
# -----------------------------------------------------------------------
banner "5. Push to $MIRROR_REPO ($LINE)"
if after push && has_preview; then
  # The line holds the files of the release. Check that it holds the TESTED commit too (a squash or rebase
  # merge would not): the guard of forge-mirror.sh push, which the later steps don't make. Made here, it
  # writes nothing on GitHub and still holds once newer releases are on top of the line.
  echo "$LINE already holds $TAG: checking that it holds the tested commit"
  read_step verify
  git fetch -q "$MIRROR_URL" "refs/heads/$LINE"
  if git merge-base --is-ancestor "refs/heads/$PREVIEW" FETCH_HEAD; then
    echo "  ok: $LINE holds the tested commit $(git rev-parse "refs/heads/$PREVIEW")"
  else
    problem "$LINE holds the files of $TAG but not the tested commit (squash or rebase merge?): look at it"
  fi
elif after push; then
  echo "skipped: $LINE already holds $TAG ($PREVIEW is gone: the merge-commit check of push cannot run)"
elif has_preview || ! not_yet "needs the preview $PREVIEW (step 1)"; then
  ! absent_on "$MIRROR_URL" refs/heads/main || write_step main # only an empty mirror has no main
  write_step push
  if [[ "$DRY_RUN" -eq 0 ]]; then
    read_state
    if ! after push; then
      echo
      echo "Open a PR mirror-$TAG -> $LINE and merge it with a MERGE COMMIT:"
      echo "  https://github.com/$MIRROR_REPO/compare/$LINE...mirror-$TAG"
      ask "Is the PR merged?" || stop "before the PR merge: run this script again once it is merged"
      mirror push "$TAG"
      read_state
      after push || stop "$LINE still does not hold $TAG: look at the PR"
    fi
  fi
fi

# -----------------------------------------------------------------------
# 6. Draft release
#    A draft has no tag yet. Look at it on GitHub before publishing.
# -----------------------------------------------------------------------
banner "6. Draft release $TAG"
if after draft-release; then
  echo "skipped: the release $TAG exists"
elif after push || ! not_yet "needs $LINE to hold $TAG (step 5)"; then
  write_step draft-release
  [[ "$DRY_RUN" -eq 1 ]] || ask "Draft checked on https://github.com/$MIRROR_REPO/releases?" || stop "before publishing"
fi

# -----------------------------------------------------------------------
# 7. Publish
#    CREATES THE TAG ON THE MIRROR, FOR GOOD: it can never be deleted
#    or moved.
# -----------------------------------------------------------------------
banner "7. Publish $TAG (creates the tag on the mirror, for good)"
if after publish; then
  echo "skipped: the mirror has the tag $TAG"
elif after draft-release || ! not_yet "needs the draft release $TAG (step 6)"; then
  write_step publish
fi

# -----------------------------------------------------------------------
# 8. Final check
#    Read-only: the tag holds pkg/, the release is published, npm
#    agrees, and the consumer test installs it from the mirror.
# -----------------------------------------------------------------------
banner "8. Final check"
if [[ "$DRY_RUN" -eq 0 ]] || after publish || ! not_yet "needs the published release $TAG (step 7)"; then
  read_step final-check
fi

# -----------------------------------------------------------------------
# 9. Copy to main
#    The engine's step main: main moves forward to the highest published
#    release of the mirror, once that tag holds exactly pkg/ of its
#    release and is on its line. A fast-forward, or a forced update with
#    a lease from the empty first commit or from an older release, onto
#    the first release of a new line (which has no parent).
# -----------------------------------------------------------------------
banner "9. Copy the highest release to main"
if [[ "$DRY_RUN" -eq 0 ]] || after publish || ! not_yet "needs the published release $TAG (step 7)"; then
  write_step main
fi
MAIN_COMMIT="$(git ls-remote "$MIRROR_URL" refs/heads/main | cut -f1)"
MAIN_RESULT="at ${MAIN_COMMIT:-nothing}"
echo "main: $MAIN_RESULT"
git ls-remote "$MIRROR_URL" refs/heads/main "refs/heads/$LINE" "refs/tags/$TAG" "refs/tags/${TAG}^{}"

# -----------------------------------------------------------------------
# 10. Clean up
#     The local preview, and the one on origin, when they are there.
# -----------------------------------------------------------------------
banner "10. Clean up the previews"
! has_preview || write_step delete optional
absent_on origin "refs/heads/${PREVIEW}" || write_step preview-delete optional
echo "Delete the PR branch mirror-$TAG on $MIRROR_REPO by hand, if there is one: no step deletes it."

if [[ "$DRY_RUN" -eq 1 ]]; then
  banner "End of the DRY RUN of $TAG: nothing written on GitHub; main $MAIN_RESULT"
  if [[ ${#FAILED[@]} -gt 0 ]]; then
    echo "${#FAILED[@]} problem(s):"
    printf '  %s\n' "${FAILED[@]}"
    exit 1
  fi
else
  banner "Done: $TAG is on $MIRROR_REPO ($LINE, tag $TAG); main $MAIN_RESULT"
fi
}

# =========================================================================================================
# Helpers (defined before main runs: main is called on the last line)
# =========================================================================================================

usage() { # the header of this file, without its comment marks
  sed -n '2,/^set -euo pipefail$/p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//; $d'
}

banner() { # <title>
  echo
  echo "# -----------------------------------------------------------------------"
  echo "# $1"
  echo "# -----------------------------------------------------------------------"
}

stop() { # <message>
  echo "stopped: $1" >&2
  exit 1
}

ask() { # <question> → true on y. A dry run never asks: it answers no.
  local answer
  [[ "$DRY_RUN" -eq 0 ]] || return 1
  read -r -p "$1 [y/N] " answer
  [[ "$answer" == y || "$answer" == Y ]]
}

problem() { # <message>: a real run stops; a dry run records it and goes on
  [[ "$DRY_RUN" -eq 1 ]] || stop "$1"
  FAILED+=("$1")
  echo "DRY RUN: problem: $1"
}

same_file() { # <file> <expected blob, may be empty> → true if the file is that blob, byte for byte
  [[ -n "$2" && -f "$1" && ! -L "$1" && "$(git hash-object --no-filters -- "$1")" == "$2" ]]
}

check_pins() { # [verbose]: the code is the reviewed one, and the consumer test reads the tag's versions
  local f bad=() versions=()
  while IFS= read -r f; do
    [[ -z "$f" ]] || bad+=("$f")
  done < <(pinned_differences)
  if has_markers; then # not a backfill release: the test reads them from this checkout
    for f in "${TAG_FILES[@]}"; do
      same_file "$f" "$(git rev-parse -q --verify "refs/tags/$TAG:$f" || true)" || versions+=("$f")
    done
  fi
  if [[ ${#bad[@]} -gt 0 ]]; then
    if [[ "$UNPINNED_NOTED" -eq 0 ]]; then
      for f in "${bad[@]}"; do echo "  not the one of origin/$PIN_BRANCH: $f" >&2; done
    fi
    if [[ "$DRY_RUN" -eq 1 && "${FORGE_MIRROR_UNPINNED:-}" == 1 ]]; then
      [[ "$UNPINNED_NOTED" -eq 1 ]] || FAILED+=("unpinned code (FORGE_MIRROR_UNPINNED=1): ${#bad[@]} file(s), listed at the start")
      UNPINNED_NOTED=1
    else
      stop "only the reviewed scripts run: check out origin/$PIN_BRANCH, clean (git status)"
    fi
  fi
  if [[ ${#versions[@]} -gt 0 ]]; then
    printf '  not the one of %s: %s\n' "$TAG" "${versions[@]}" >&2
    stop "the consumer test must install the dependency versions of $TAG: run
    git restore --source $TAG --worktree -- ${versions[*]}
  then run this script again (git restore --worktree -- ${versions[*]} undoes it afterwards)"
  fi
  [[ "${1:-}" != verbose ]] || echo "  ok: ${PINNED_PATHS[*]}; the consumer test reads the versions of $TAG"
  return 0
}

has_markers() { # → true if the README of $TAG has every marker the consumer test reads
  local readme marker
  readme="$(git show "refs/tags/$TAG:$PKG/README.md" 2> /dev/null)" || return 1
  for marker in "${MARKERS[@]}"; do
    grep -qF "$marker" <<< "$readme" || return 1
  done
}

pinned_differences() { # → each pinned path that differs from PIN_COMMIT, or is untracked there, one per line
  git diff --name-only "$PIN_COMMIT" -- "${PINNED_PATHS[@]}"
  git ls-files --others --exclude-standard -- "${PINNED_PATHS[@]}"
}

mirror() { # <forge-mirror.sh arguments...>: run it, after checking again that it is the reviewed one
  check_pins
  "$MIRROR" "$@"
}

run() { # <command...>: a real run stops on a failure; a dry run records it and goes on
  if [[ "$DRY_RUN" -eq 0 ]]; then
    "$@"
  elif ! "$@"; then
    FAILED+=("$*")
    echo "DRY RUN: '$*' did not pass (see above); the rehearsal goes on"
  fi
}

write_step() { # <step> [optional]: forge-mirror.sh <step> with --dry-run, then for real after a yes
  run mirror "$1" --dry-run "$TAG"
  [[ "$DRY_RUN" -eq 0 ]] || return 0
  if ask "Run '$1 $TAG' for real?"; then
    mirror "$1" "$TAG"
  elif [[ "${2:-}" == optional ]]; then
    echo "skipped: $1"
  else
    stop "before '$1'"
  fi
}

read_step() { # <step>: a read-only step of forge-mirror.sh
  run mirror "$1" "$TAG"
}

has_preview() {
  git rev-parse -q --verify "refs/heads/${PREVIEW}" > /dev/null
}

absent_on() { # <remote or url> <ref> → true only when the remote answers that <ref> is not there
  local code=0
  git ls-remote --exit-code "$1" "$2" > /dev/null || code=$?
  [[ "$code" -eq 2 ]]
}

not_yet() { # <reason> → true in a dry run when the step needs what only a real run makes: it says so
  [[ "$DRY_RUN" -eq 1 ]] || return 1
  echo "DRY RUN: cannot run yet: $1"
}

read_state() { # sets NEXT: the next step that forge-mirror.sh status names (build, main, push, draft-release, ...)
  local out
  out="$(mirror status "$TAG")" || { echo "$out"; stop "forge-mirror.sh status failed"; }
  echo "$out"
  NEXT="$(sed -n "s/^next: '\([a-z-]*\) v[0-9].*/\1/p" <<< "$out" | tail -1)"
  [[ -n "$NEXT" ]] || stop "cannot read the next step from forge-mirror.sh status"
}

after() { # <step> → true if the release is already past <step>
  local order="build main push draft-release publish final-check" s
  for s in $order; do
    [[ "$s" != "$NEXT" ]] || return 1 # NEXT comes first: not past <step>
    [[ "$s" != "$1" ]] || return 0    # <step> comes first: past it
  done
  return 1
}

main "$@"; exit
