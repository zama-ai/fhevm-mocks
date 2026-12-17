#!/usr/bin/env bash
#
# Mirrors a release of @fhevm/forge into its own repository (zama-ai/fhevm-forge), step by step, so that a
# Foundry user can `forge install zama-ai/fhevm-forge@vX.Y.Z`. A thin caller: every step is
# `./fhevm-npm-cli mirror <step> ./foundry/forge-fhevm-std/pkg <tag>`, the mirroring engine
# (fhevm-npm/base/mirror.ts), which reads the destination and its layout from the entry's `distribution.git`
# in npm-manifest.json. Each step checks that the steps before it are done, does one thing (or, with
# --dry-run, says what it would do), and checks its own result.
#
# THE MODEL (forge-std's). Release-line branches carry several versions, and one tag per version is what
# users install. A line branch is release/X.Y.x, as in zama-ai/fhevm; each release on it holds exactly
# foundry/forge-fhevm-std/pkg of a release tag of this repository, nothing else: no copy of @fhevm/solidity,
# encrypted-types or forge-std, which the user installs. The default branch, main, starts as an empty commit
# on an empty mirror, then follows the highest published release: the step `main` moves it forward.
#
# NPM FIRST. `push`, `draft-release` and `publish` start with the `npm` check: npm must serve this exact
# version, equal to its render. Nothing is written to the mirror for a version npm does not serve.
#
# ONLY `publish` CREATES A TAG. `draft-release` creates a DRAFT GitHub release, which has no tag. Publishing
# it creates the tag vX.Y.Z on the mirror, which can never be deleted or moved: `publish` first checks that
# the tag is absent or already on the release commit. A person can stop at the draft and publish later.
#
# MANUAL OR CI. The steps are the same. A person runs them one by one with their own git and gh credentials
# (scripts/forge-mirror-by-hand.sh chains them and asks before each write). CI sets FHEVM_MIRROR_TOKEN, merges
# the mirror PR itself (push --merge-pr), then runs publish, main and final-check. Every step can be run
# again: it reads the mirror first and skips what is done, so a failed run resumes where it stopped.
#
# Usage: ./scripts/forge-mirror.sh <step> [--dry-run] <tag> [options]
#
#   <tag>   a release tag of this repository, vX.Y.Z: a tag whose foundry/forge-fhevm-std/pkg/package.json
#           says version X.Y.Z (pre-release tags such as v0.13.0-1 are not releases).
#
# Steps, in order (`status` says which one is next):
#   build           create the local preview branch forge-<tag>: the line's tip plus one commit for <tag>, or
#                   one commit with no parent for the line's first release. Fails if forge-<tag> exists.
#   verify          read-only: forge-<tag>, if there is one, and the commit of the mirror's line that holds
#                   <tag>, if it does, are exactly what `build` makes, rebuilt and compared.
#   test            the consumer test on forge-<tag>, installed from this repository.
#   preview-push    push forge-<tag> to --source (default origin), to look at it on GitHub.
#   preview-test    the consumer test on forge-<tag>, installed from GitHub (--source).
#   npm             read-only: npm serves <tag>'s version, equal to its render.
#   main            an empty mirror: push an empty main, its default branch. Otherwise move main forward to the
#                   highest published release of the mirror, once that tag holds its release and is on its line.
#   push            after the npm check and the consumer test: the line's first commit, or the PR branch
#                   mirror-<tag> (merge it with a merge commit, by hand or with --merge-pr).
#   draft-release   create the draft GitHub release <tag>, targeting the commit of the line that holds <tag>.
#   publish         publish the draft, which CREATES THE TAG <tag> on the mirror, for good.
#   final-check     read-only: the mirror's tag holds exactly pkg/ of <tag> and is on the line, its release is
#                   published, npm agrees, and the consumer test installs it from the mirror.
#   status          read-only: where each step stands, and the next one to run.
#   delete          delete the local forge-<tag> (only one that `build` makes).
#   preview-delete  delete forge-<tag> on --source (only one that `build` makes).
#
# Options (passed on to the engine):
#   --dry-run       run every check, write nothing: print each write instead. (`build` and `main` still write
#                   commit objects to the object store, unreferenced.)
#   --mirror REPO   the mirror on GitHub, owner/name (default: git.repository of the manifest entry).
#   --remote URL    the git URL of the mirror instead of github.com/<mirror>, for testing (a local bare
#                   repository). The gh steps then refuse to run unless --mirror names another repository.
#   --source REMOTE the git remote of this repository where the preview goes and the source tag is checked
#                   (default origin).
#   --branch NAME   the line branch on the mirror (default release/X.Y.x).
#   --backfill      the consumer test of a release that predates its README markers; automatic for a release
#                   older than the first whose README has them.
#   --merge-pr      `push`, for a later release: merge the PR mirror-<tag> with a merge commit pinned to the
#                   tested commit.
#   -h, --help      print this header and exit.
#
# Environment:
#   FHEVM_MIRROR_TOKEN  a token that may write to the mirror (CI: a GitHub App token). It reaches only the git
#                   commands on the mirror's URL (as an HTTP header in their environment, never in a URL or an
#                   argument) and gh (as GH_TOKEN). It is removed from the consumer test.
#
# Example, by hand, for v0.13.2 (each step: first with --dry-run, then without):
#   ./scripts/forge-mirror.sh build v0.13.2        # local only; then look at forge-v0.13.2
#   ./scripts/forge-mirror.sh test v0.13.2
#   ./scripts/forge-mirror.sh push --dry-run v0.13.2
#   ./scripts/forge-mirror.sh push v0.13.2         # then merge the PR (merge commit) and run push again
#   ./scripts/forge-mirror.sh draft-release v0.13.2
#   ./scripts/forge-mirror.sh publish v0.13.2      # creates the tag v0.13.2 on the mirror, for good
#   ./scripts/forge-mirror.sh main v0.13.2         # main follows the highest release
#
set -euo pipefail

readonly KEY=./foundry/forge-fhevm-std/pkg

if [[ $# -eq 0 || "$1" == -h || "$1" == --help ]]; then
  sed -n '2,/^set -euo pipefail$/p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//; $d'
  [[ $# -gt 0 ]] || exit 1
  exit 0
fi

# The step first, then the options and the tag in any order, as before; the engine takes the step, the key,
# the tag, then the options.
step="$1"
shift
tag=""
options=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    -h | --help) exec "$0" --help ;;
    --mirror | --remote | --source | --branch)
      [[ $# -ge 2 ]] || { echo "forge-mirror: $1 needs a value" >&2; exit 1; }
      options+=("$1" "$2")
      shift 2 ;;
    --dry-run | --backfill | --merge-pr) options+=("$1"); shift ;;
    -*) echo "forge-mirror: unknown option $1 (see --help)" >&2; exit 1 ;;
    *)
      [[ -z "$tag" ]] || { echo "forge-mirror: unexpected argument $1 (see --help)" >&2; exit 1; }
      tag="$1"
      shift ;;
  esac
done
[[ -n "$tag" ]] || { echo "forge-mirror: usage: $0 $step [--dry-run] <tag> [options] (see --help)" >&2; exit 1; }

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec "$root/fhevm-npm-cli" mirror "$step" "$KEY" "$tag" --root "$root" ${options[@]+"${options[@]}"}
