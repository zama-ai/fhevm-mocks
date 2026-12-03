#!/usr/bin/env bash
#
# Mirrors a release of @fhevm/forge into its own repository (zama-ai/fhevm-forge), step by step, so that a
# Foundry user can `forge install zama-ai/fhevm-forge@vX.Y.Z`. Each step checks that the steps before it
# are done, does one thing (or, with --dry-run, says what it would do), and checks its own result.
#
# THE MODEL (forge-std's). Release-line branches carry several versions, and one tag per version is what
# users install. A line branch is release/X.Y.x, as in zama-ai/fhevm; each release on it holds exactly
# foundry/forge-fhevm-std/pkg of a release tag of this repository, nothing else: no copy of @fhevm/solidity,
# encrypted-types or forge-std, which the user installs. The default branch, main, is an empty commit; its
# README comes later.
#
# NPM FIRST. `push`, `draft-release` and `publish` start with the `npm` check: npm must have this exact
# version, its tarball must match the integrity npm records, and its files must be exactly pkg/ at the tag.
# Nothing is written to the mirror for a version npm does not have.
#
# ONLY `publish` CREATES A TAG. `draft-release` creates a DRAFT GitHub release, which has no tag. Publishing
# it creates the tag vX.Y.Z on the mirror, which can never be deleted or moved: `publish` first checks that
# the tag is absent or already on the release commit. A person can stop at the draft and publish later.
#
# MANUAL OR CI. The steps are the same. A person runs them one by one with their own git and gh credentials,
# looking at the preview on GitHub on the way (preview-push, preview-test). CI sets FHEVM_MIRROR_TOKEN, merges
# the mirror PR itself (push --merge-pr), then runs publish and final-check. Every step can be run again: it
# reads the mirror first and skips what is done, so a failed run resumes where it stopped.
#
# Usage: ./scripts/forge-mirror.sh <step> [--dry-run] <tag> [options]
#
#   <tag>   a release tag of this repository, vX.Y.Z: a tag whose foundry/forge-fhevm-std/pkg/package.json
#           says version X.Y.Z (pre-release tags such as v0.13.0-1 are not releases).
#
# Steps, in order (`status` says which one is next):
#   build           create the local preview branch forge-<tag>: what the mirror's line will hold once <tag>
#                   is mirrored. With no line on the mirror, one commit with no parent (<tag> must be the
#                   line's first release); otherwise the line's tip, which must hold the previous release,
#                   plus one commit for <tag>. Author, committer (the author) and dates come from the tag's
#                   commit, so the same tag on the same tip always gives the same commit.
#                   Fails if forge-<tag> exists: `delete` it first.
#   verify          read-only: forge-<tag> is exactly what `build` makes, rebuilt and compared commit for
#                   commit. Every later step that uses the preview runs it first.
#   test            the consumer test on forge-<tag>, installed from this repository.
#   preview-push    push forge-<tag> to --source (default origin), to look at it on GitHub.
#   preview-test    the consumer test on forge-<tag>, installed from GitHub (--source).
#   npm             read-only: npm has <tag>'s version, with exactly the files of pkg/ at <tag>.
#   main            give an empty mirror its default branch: an empty commit on main (in an empty repository
#                   the first branch pushed becomes the default). Nothing to do if main exists.
#   push            after the npm check and the consumer test:
#                   - no line on the mirror      → push forge-<tag> as the line's first commit;
#                   - the line holds <tag>       → nothing to push;
#                   - otherwise → push it to the PR branch mirror-<tag>, then open a PR and merge it with a
#                     merge commit, by hand or with --merge-pr (squash and rebase write an untested commit).
#   draft-release   create the draft GitHub release <tag>, titled <tag>, targeting the commit of the line that
#                   holds <tag>. Nothing to do if a release <tag> with that target exists.
#   publish         publish the draft, which CREATES THE TAG <tag> on the mirror, for good. Works for any
#                   release of the line, also after newer ones landed. Nothing to do if already published.
#   final-check     read-only: the mirror's tag <tag> holds exactly pkg/ of <tag> and is on the line, its
#                   release is published, npm agrees, and the consumer test installs it from the mirror.
#   status          read-only: where each step stands, and the next one to run.
#   delete          delete the local forge-<tag> (only one that `build` makes).
#   preview-delete  delete forge-<tag> on --source (only one that `build` makes).
#
# Options:
#   --dry-run       run every check, write nothing: print each write instead. (`build` and `main` still write
#                   commit objects to the object store, unreferenced.)
#   --mirror REPO   the mirror on GitHub, owner/name (default zama-ai/fhevm-forge). The gh steps (push
#                   --merge-pr, draft-release, publish, final-check, status) act on it.
#   --remote URL    the git URL of the mirror instead of github.com/<mirror>, for testing (a local bare
#                   repository). The gh steps then refuse to run unless --mirror names another repository
#                   than the default: a test must never reach the live mirror's releases.
#   --source REMOTE the git remote of this repository where the preview goes and the source tag is checked
#                   (default origin).
#   --branch NAME   the line branch on the mirror (default release/X.Y.x). Users install a tag, never this
#                   branch: Forge misreads a plain `@release/X.Y.x` ref, because of the `/`.
#   --backfill      the consumer test skips the README quickstart and reads the dependency versions from the
#                   tag: for releases whose README predates the consumer-test markers. Automatic for v0.13.0
#                   and v0.13.1; any other release without markers fails unless the option is given.
#   --merge-pr      `push`, for a later release: open the PR mirror-<tag> → the line (or reuse the open one)
#                   and merge it with a merge commit pinned to the tested commit.
#   -h, --help      print this header and exit.
#
# Environment:
#   FHEVM_MIRROR_TOKEN  a token that may write to the mirror (CI: a GitHub App token). When set, it reaches only
#                   the git commands on the mirror's URL (as an HTTP header in their environment, never in a
#                   URL or an argument) and gh (as GH_TOKEN). It is removed from the consumer test.
#
# Error contract (for whoever edits this file): a function that can `fail` is called only as a statement or
# in an assignment on its own line (`x="$(f)"`, with `local x` on a line before), never inside `[[ ]]`, an
# argument, a condition or a pipeline: bash does not stop a script on a failure there.
#
# Example, by hand, for v0.13.2 (each step: first with --dry-run, then without):
#   ./scripts/forge-mirror.sh build v0.13.2        # local only; then look at forge-v0.13.2
#   ./scripts/forge-mirror.sh test v0.13.2
#   ./scripts/forge-mirror.sh push --dry-run v0.13.2
#   ./scripts/forge-mirror.sh push v0.13.2         # then merge the PR (merge commit) and run push again
#   ./scripts/forge-mirror.sh draft-release v0.13.2
#   ./scripts/forge-mirror.sh publish v0.13.2      # creates the tag v0.13.2 on the mirror, for good
#
set -euo pipefail

readonly PKG=foundry/forge-fhevm-std/pkg
readonly SUBJECT_PREFIX='@fhevm/forge '
readonly DEFAULT_MIRROR="zama-ai/fhevm-forge"
readonly MARKER='<!-- consumer-test: '
readonly PRE_MARKER_RELEASES="v0.13.0 v0.13.1"
readonly STEPS="build verify test preview-push preview-test npm main push draft-release publish final-check status delete preview-delete"

# =========================================================================================================
# Helpers: output
# =========================================================================================================

usage() {
  sed -n '2,/^set -euo pipefail$/p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//; $d'
}

fail() { # <message>: stop the script
  echo "forge-mirror: $*" >&2
  exit 1
}

checked() { # <description>: a check that passed
  echo "  ok: $1"
}

next() { # <text>: what to run next
  echo "next: $*"
}

would() { # <description> <command...>: THE dry-run gate: run the write, or only print it
  local what="$1"
  shift
  if [[ "$dry_run" -eq 1 ]]; then
    echo "DRY RUN, would: $what"
    return 0
  fi
  "$@"
  echo "$what: done"
}

# =========================================================================================================
# Helpers: git, JSON and versions
# =========================================================================================================

json_field() { # <field>: a field of the JSON on stdin, empty if absent
  node -e '
    try { console.log(JSON.parse(require("fs").readFileSync(0, "utf8"))[process.argv[1]] ?? ""); } catch { console.log(""); }
  ' "$1"
}

pkg_version() { # <tag> → the version in its pkg/package.json, empty if it has none
  git show "refs/tags/$1:${PKG}/package.json" 2> /dev/null | json_field version
}

tag_tree() { # <tag> → the tree of its pkg/
  git rev-parse "refs/tags/$1:${PKG}"
}

tree_of() { # <commit> → its tree
  git rev-parse "$1^{tree}"
}

basic_auth() { # → the Authorization header value for FHEVM_MIRROR_TOKEN
  printf 'AUTHORIZATION: basic %s' "$(printf 'x-access-token:%s' "$FHEVM_MIRROR_TOKEN" | base64 | tr -d '\n')"
}

# =========================================================================================================
# Helpers: the release line and its commits
# =========================================================================================================

line_releases() { # → every release of the line of <tag>, in version order
  local t
  for t in $({ git tag --list "${line_prefix}*" | grep -E "^${line_prefix//./\\.}[0-9]+$" || true; } | sort -V); do
    [[ "$(pkg_version "$t")" != "${t#v}" ]] || echo "$t"
  done
}

previous_release() { # → the release of the line just before <tag>, empty if <tag> is the first
  local t prev=""
  for t in $(line_releases); do
    [[ "$t" != "$tag" ]] || break
    prev="$t"
  done
  echo "$prev"
}

identity_of() { # <commit> <git format: %an %ae %aI %cI> → that field
  git log -1 --format="$2" "$1"
}

build_commit() { # <tag> <parent or empty> → the release commit of <tag>, the same every time
  local t="$1" source_sha parent=()
  source_sha="$(git rev-parse "refs/tags/${t}^{commit}")"
  [[ -z "$2" ]] || parent=(-p "$2")
  # Author and both dates from the tag's commit; the committer is that commit's AUTHOR: a release merged on
  # GitHub has the committer `GitHub <noreply@github.com>`, whose signature a rebuilt commit can't carry.
  GIT_AUTHOR_NAME="$(identity_of "$source_sha" %an)" GIT_AUTHOR_EMAIL="$(identity_of "$source_sha" %ae)" \
  GIT_AUTHOR_DATE="$(identity_of "$source_sha" %aI)" \
  GIT_COMMITTER_NAME="$(identity_of "$source_sha" %an)" GIT_COMMITTER_EMAIL="$(identity_of "$source_sha" %ae)" \
  GIT_COMMITTER_DATE="$(identity_of "$source_sha" %cI)" \
    git commit-tree "$(tag_tree "$t")" ${parent[@]+"${parent[@]}"} -m "${SUBJECT_PREFIX}${t#v}" \
      -m "${PKG} of zama-ai/fhevm-mocks ${t} (${source_sha})."
}

is_build_of() { # <commit> <tag> → true if <commit> is exactly what build makes for <tag> on its own parent
  local parents rebuilt
  parents="$(git log -1 --format=%P "$1")"
  [[ "$(wc -w <<< "$parents" | tr -d ' ')" -le 1 ]] || return 1
  rebuilt="$(build_commit "$2" "$parents")" || return 1
  [[ "$rebuilt" == "$1" ]]
}

# =========================================================================================================
# Helpers: remotes, and the token
# =========================================================================================================

mirror_git() { # <git arguments...>: git on the mirror; FHEVM_MIRROR_TOKEN reaches the mirror's URL only
  if [[ -z "${FHEVM_MIRROR_TOKEN:-}" || "$url" != https://github.com/* ]]; then
    git "$@"
    return
  fi
  # Through the environment, not an argument (no token in `ps`); scoped to the mirror's URL; the first value
  # empties any extraheader a checkout persisted, so exactly one Authorization header is sent.
  GIT_CONFIG_COUNT=2 \
  GIT_CONFIG_KEY_0="http.${url}.extraheader" GIT_CONFIG_VALUE_0="" \
  GIT_CONFIG_KEY_1="http.${url}.extraheader" GIT_CONFIG_VALUE_1="$(basic_auth)" \
    git "$@"
}

mirror_gh() { # <gh arguments...>: gh on the mirror repository, with FHEVM_MIRROR_TOKEN when it is set
  if [[ -n "${FHEVM_MIRROR_TOKEN:-}" ]]; then
    GH_TOKEN="$FHEVM_MIRROR_TOKEN" gh "$@"
  else
    gh "$@"
  fi
}

require_gh() { # the gh steps: gh exists, and a test (--remote) never reaches the live mirror's releases
  command -v gh > /dev/null || fail "this step needs the gh CLI"
  [[ -z "$remote" || "$mirror" != "$DEFAULT_MIRROR" ]] \
    || fail "--remote is for testing: this step uses gh on $mirror; name a test repository with --mirror"
}

list_refs() { # <url> → its refs, as git ls-remote prints them; fails if the remote can't be read
  if [[ "$1" == "$url" ]]; then
    mirror_git ls-remote "$1" || fail "cannot read $1 (check your git credentials or FHEVM_MIRROR_TOKEN)"
  else
    git ls-remote "$1" || fail "cannot read $1 (check your git credentials)"
  fi
}

ref_in() { # <refs as listed> <ref> → its commit (a tag peeled to its commit), empty if absent
  local peeled
  peeled="$(awk -v ref="$2^{}" '$2 == ref { print $1 }' <<< "$1")"
  if [[ -n "$peeled" ]]; then
    echo "$peeled"
  else
    awk -v ref="$2" '$2 == ref { print $1 }' <<< "$1"
  fi
}

fetch_commit() { # <url or remote> <ref> <commit>: fetch <ref>, and require it to still be <commit>
  if [[ "$1" == "$url" ]]; then
    mirror_git fetch -q "$1" "$2" || fail "cannot fetch $2 from $1"
  else
    git fetch -q "$1" "$2" || fail "cannot fetch $2 from $1"
  fi
  [[ "$(git rev-parse FETCH_HEAD)" == "$3" ]] || fail "$2 on $1 moved while this step ran: run it again"
}

source_url() {
  git remote get-url "$source_remote" 2> /dev/null || fail "no git remote '$source_remote' (--source)"
}

source_slug() { # → owner/name of --source on GitHub
  local u
  u="$(source_url)"
  [[ "$u" =~ github\.com[:/]([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)$ ]] || fail "--source $source_remote ($u) is not a GitHub repository"
  echo "${BASH_REMATCH[1]%.git}"
}

# =========================================================================================================
# State: read once per step. Each reader sets only the variables it names, and fails if it can't read.
# =========================================================================================================

read_mirror() { # sets mirror_main, mirror_tip, mirror_tip_tree, mirror_pr, mirror_tag, mirror_highest_tag
  local refs
  refs="$(list_refs "$url")"
  mirror_main="$(ref_in "$refs" refs/heads/main)"
  mirror_tip="$(ref_in "$refs" "refs/heads/${branch}")"
  mirror_pr="$(ref_in "$refs" "refs/heads/${pr_branch}")"
  mirror_tag="$(ref_in "$refs" "refs/tags/${tag}")"
  mirror_highest_tag="$(awk '$2 ~ /^refs\/tags\/v[0-9]+\.[0-9]+\.[0-9]+$/ { sub("refs/tags/", "", $2); print $2 }' <<< "$refs" | sort -V | tail -1)"
  mirror_tip_tree=""
  if [[ -n "$mirror_tip" ]]; then
    fetch_commit "$url" "refs/heads/${branch}" "$mirror_tip"
    mirror_tip_tree="$(tree_of "$mirror_tip")"
  fi
}

read_preview() { # sets preview_commit and preview_parent from the local forge-<tag>, verified by a rebuild
  preview_commit="$(git rev-parse -q --verify "refs/heads/${preview}" || true)"
  [[ -n "$preview_commit" ]] || fail "no local branch $preview: run '$0 build $tag' first"
  is_build_of "$preview_commit" "$tag" \
    || fail "$preview is not what build makes for $tag: look at it, delete it, and build it again"
  preview_parent="$(git log -1 --format=%P "$preview_commit")"
  checked "$preview = $preview_commit is the build of $tag on ${preview_parent:-no parent}"
}

read_release_view() { # sets release_draft (true|false) and release_target; both empty when there is no release
  local out
  release_draft="" release_target=""
  if ! out="$(mirror_gh release view "$tag" --repo "$mirror" --json isDraft,targetCommitish \
    --jq '"\(.isDraft) \(.targetCommitish)"' 2>&1)"; then
    [[ "$out" == *"release not found"* ]] && return 0
    fail "cannot read the release $tag on $mirror: $out"
  fi
  read -r release_draft release_target <<< "$out"
}

release_commit_on_line() { # → the commit of the line (first-parent history) that holds <tag>, empty if none
  local c
  [[ -n "$mirror_tip" ]] || return 0
  for c in $(git rev-list --first-parent "$mirror_tip"); do
    if [[ "$(tree_of "$c")" == "$release_tree" ]]; then
      echo "$c"
      return 0
    fi
  done
}

# =========================================================================================================
# Checks shared by several steps
# =========================================================================================================

require_source_tag() { # the tag <tag> of --source is the local one (a stale or local-only tag stops here)
  local refs there
  refs="$(list_refs "$(source_url)")"
  there="$(ref_in "$refs" "refs/tags/${tag}")"
  [[ "$there" == "$release_sha" ]] || fail "$tag here is $release_sha, but on $source_remote it is '${there:-absent}'"
  checked "$tag = $release_sha here and on $source_remote"
}

require_npm_published() { # npm has <tag>'s version, matching its recorded integrity, with exactly pkg/ at <tag>
  local name meta tarball integrity work
  name="$(git show "refs/tags/${tag}:${PKG}/package.json" | json_field name)"
  if ! meta="$(npm view "${name}@${version}" dist.tarball dist.integrity --json 2>&1)"; then
    [[ "$meta" == *E404* ]] && fail "npm has no ${name}@${version}: publish it first; nothing was written"
    fail "cannot ask npm about ${name}@${version}: $meta"
  fi
  tarball="$(json_field dist.tarball <<< "$meta")"
  integrity="$(json_field dist.integrity <<< "$meta")"
  [[ -n "$tarball" && -n "$integrity" ]] || fail "npm gave no tarball or integrity for ${name}@${version}"
  work="$(mktemp -d)"
  npm_tarball_matches "$work" "$tarball" "$integrity" || { rm -rf "$work"; fail "npm ${name}@${version} does not hold exactly $PKG of $tag (or its tarball does not match its integrity)"; }
  rm -rf "$work"
  checked "npm ${name}@${version} holds exactly $PKG of $tag"
}

npm_tarball_matches() { # <work dir> <tarball url> <integrity> → true if it matches the integrity and pkg/ at <tag>
  curl -fsSL "$2" -o "$1/npm.tgz" || return 1
  [[ "sha512-$(openssl dgst -sha512 -binary "$1/npm.tgz" | base64 | tr -d '\n')" == "$3" ]] || return 1
  mkdir "$1/npm" "$1/tag"
  tar -xzf "$1/npm.tgz" -C "$1/npm" || return 1
  git archive "refs/tags/${tag}:${PKG}" | tar -x -C "$1/tag" || return 1
  diff -rq "$1/npm/package" "$1/tag" > /dev/null
}

choose_backfill() { # sets backfill: given, automatic for the pre-marker releases, otherwise markers required
  local readme
  [[ "$backfill" -eq 0 ]] || return 0
  readme="$(git show "refs/tags/${tag}:${PKG}/README.md")"
  ! grep -qF "$MARKER" <<< "$readme" || return 0
  [[ " $PRE_MARKER_RELEASES " == *" $tag "* ]] \
    || fail "the README of $tag has no consumer-test marker: give --backfill if that is intended"
  backfill=1
  echo "  note: $tag predates the consumer-test markers: the consumer test runs with --backfill $tag"
}

consumer_test() { # <repo: a local path or owner/name> <commit>: never with the mirror's token in its env
  local args=("$1" "$2")
  choose_backfill
  [[ "$backfill" -eq 0 ]] || args+=(--backfill "$tag")
  echo "==> consumer test of $2 from $1"
  env -u FHEVM_MIRROR_TOKEN -u GH_TOKEN "$root/scripts/forge-consumer-test.sh" "${args[@]}" \
    || fail "the consumer test failed on $2"
  checked "consumer test of $2 from $1"
}

require_tag_free_or_at() { # <commit>: the mirror's tag <tag> is absent, or already on <commit>
  [[ -z "$mirror_tag" || "$mirror_tag" == "$1" ]] \
    || fail "the mirror already has the tag $tag on $mirror_tag, not on $1: a tag can't be moved; look at it"
}

require_release_on_line() { # → the commit of the line that holds <tag>; fails if the line doesn't hold it
  local commit
  [[ -n "$mirror_tip" ]] || fail "the mirror has no $branch: run '$0 push $tag' first"
  commit="$(release_commit_on_line)"
  [[ -n "$commit" ]] || fail "$branch ($mirror_tip) does not hold $tag: run '$0 push $tag' (and merge its PR) first"
  echo "$commit"
}

# =========================================================================================================
# Steps: the preview
# =========================================================================================================

step_build() {
  local prev on_line parent="" commit
  [[ -z "$(git rev-parse -q --verify "refs/heads/${preview}" || true)" ]] \
    || fail "branch $preview already exists: run '$0 delete $tag' first"
  read_mirror
  prev="$(previous_release)"
  on_line="$(release_commit_on_line)"
  [[ -z "$on_line" ]] || fail "$branch already holds $tag (at $on_line): nothing to build; next: '$0 draft-release $tag'"
  if [[ -z "$mirror_tip" ]]; then
    [[ -z "$prev" ]] || fail "$branch is not on the mirror yet: mirror its first release before $tag"
  else
    [[ -n "$prev" && "$mirror_tip_tree" == "$(tag_tree "$prev")" ]] \
      || fail "$branch ($mirror_tip) does not hold ${prev:-the previous release}: mirror the releases in order"
    parent="$mirror_tip"
  fi
  commit="$(build_commit "$tag" "$parent")"
  echo "$tag → $commit (tree $(tree_of "$commit")) on ${parent:-no parent}"
  would "create $preview at $commit" git branch "$preview" "$commit"
  next "look at $preview (git ls-tree -r --name-only $preview), then '$0 test $tag'"
}

step_verify() {
  read_preview
  next "'$0 test $tag'"
}

step_test() {
  read_preview
  consumer_test "$root" "$preview_commit"
  next "'$0 preview-push $tag' to look at it on GitHub, or '$0 push $tag'"
}

step_preview_push() {
  local u refs there
  read_preview
  u="$(source_url)"
  refs="$(list_refs "$u")"
  there="$(ref_in "$refs" "refs/heads/${preview}")"
  if [[ "$there" == "$preview_commit" ]]; then
    checked "$source_remote already has $preview = $preview_commit"
  else
    [[ -z "$there" ]] || fail "$source_remote has another $preview ($there): run '$0 preview-delete $tag' first"
    would "push $preview to $source_remote" \
      git push -q --force-with-lease="refs/heads/${preview}:" "$source_remote" "${preview_commit}:refs/heads/${preview}"
  fi
  [[ "$u" != *github.com* ]] || echo "  browse: https://github.com/$(source_slug)/tree/${preview}"
  next "'$0 preview-test $tag'"
}

step_preview_test() {
  local slug refs
  read_preview
  slug="$(source_slug)"
  refs="$(list_refs "$(source_url)")"
  [[ "$(ref_in "$refs" "refs/heads/${preview}")" == "$preview_commit" ]] \
    || fail "$slug has no $preview = $preview_commit: run '$0 preview-push $tag' first"
  consumer_test "$slug" "$preview_commit"
  next "'$0 push $tag'"
}

# =========================================================================================================
# Steps: npm, main, push
# =========================================================================================================

step_npm() {
  require_npm_published
  next "'$0 push $tag'"
}

step_main() {
  local refs empty commit
  refs="$(list_refs "$url")"
  if [[ -n "$(ref_in "$refs" refs/heads/main)" ]]; then
    checked "the mirror has main: nothing to do"
  else
    [[ -z "$refs" ]] || fail "the mirror has refs but no main: its default branch is something else; ask a repository admin"
    empty="$(git hash-object -t tree /dev/null)"
    commit="$(git commit-tree "$empty" -m "Initial commit" \
      -m "The default branch of the forge mirror of @fhevm/forge. Releases are on the release/X.Y.x branches and the vX.Y.Z tags.")"
    would "push an empty main ($commit) to $url" \
      mirror_git push -q --force-with-lease=refs/heads/main: "$url" "${commit}:refs/heads/main"
  fi
  next "'$0 push $tag'"
}

step_push() {
  read_preview
  require_source_tag
  require_npm_published
  read_mirror
  [[ -n "$mirror_main" ]] || fail "the mirror has no main: run '$0 main $tag' first"
  if [[ -z "$mirror_tip" ]]; then
    push_first_commit
  elif [[ "$mirror_tip_tree" == "$release_tree" ]]; then
    git merge-base --is-ancestor "$preview_commit" "$mirror_tip" \
      || fail "$branch holds $tag's files, but not the tested commit $preview_commit (squash or rebase merge?): look at it"
    checked "$branch ($mirror_tip) already holds $tag: nothing to push"
    next "'$0 draft-release $tag'"
  else
    push_pr_branch
  fi
}

push_first_commit() { # no line yet: the preview, with no parent, is its first commit
  [[ -z "$preview_parent" ]] || fail "$branch is not on the mirror, but $preview has a parent: delete it and build it again"
  consumer_test "$root" "$preview_commit"
  would "push $preview_commit as the new branch $branch" \
    mirror_git push -q --force-with-lease="refs/heads/${branch}:" "$url" "${preview_commit}:refs/heads/${branch}"
  [[ "$dry_run" -eq 1 ]] || require_mirror_branch_at "$branch" "$preview_commit"
  next "'$0 draft-release $tag'"
}

push_pr_branch() { # a later release: the preview, built on the line's tip, goes through a PR
  [[ "$preview_parent" == "$mirror_tip" ]] \
    || fail "$preview is built on ${preview_parent:-nothing}, but $branch is now at $mirror_tip: delete it and build it again"
  consumer_test "$root" "$preview_commit"
  would "push $preview_commit to $pr_branch (lease: ${mirror_pr:-must not exist})" \
    mirror_git push -q --force-with-lease="refs/heads/${pr_branch}:${mirror_pr}" "$url" "${preview_commit}:refs/heads/${pr_branch}"
  [[ "$dry_run" -eq 1 ]] || require_mirror_branch_at "$pr_branch" "$preview_commit"
  if [[ "$merge_pr" -eq 0 ]]; then
    next "open a PR $pr_branch → $branch on $mirror, merge it with a merge commit, then '$0 push $tag' again"
    return 0
  fi
  merge_pr_branch
}

require_mirror_branch_at() { # <branch> <commit>: after a push, the mirror shows it
  local refs
  refs="$(list_refs "$url")"
  [[ "$(ref_in "$refs" "refs/heads/$1")" == "$2" ]] || fail "the mirror does not show $1 = $2 after the push"
  checked "the mirror has $1 = $2"
}

merge_pr_branch() { # --merge-pr: the PR, merged with a merge commit pinned to the tested commit
  local pr
  require_gh
  pr="$(open_pr)"
  would "merge $pr with a merge commit pinned to $preview_commit" \
    mirror_gh pr merge "$pr" --repo "$mirror" --merge --match-head-commit "$preview_commit"
  [[ "$dry_run" -eq 0 ]] || return 0
  read_mirror
  [[ "$mirror_tip_tree" == "$release_tree" ]] || fail "$branch does not hold $tag after merging $pr"
  git merge-base --is-ancestor "$preview_commit" "$mirror_tip" || fail "$branch does not contain the tested commit after merging $pr"
  checked "$branch = $mirror_tip holds $tag, with the tested commit"
  next "'$0 draft-release $tag'"
}

open_pr() { # → the URL of the open PR mirror-<tag> → the line, created if there is none (a dry run: a placeholder)
  local pr
  pr="$(mirror_gh pr list --repo "$mirror" --head "$pr_branch" --base "$branch" --state open --json url --jq '.[0].url // ""')" \
    || fail "cannot list the PRs of $mirror"
  if [[ -n "$pr" ]]; then
    echo "  ok: reuse the open PR $pr" >&2
  elif [[ "$dry_run" -eq 1 ]]; then
    echo "DRY RUN, would: open the PR $pr_branch → $branch on $mirror" >&2
    pr="(the new PR)"
  else
    pr="$(mirror_gh pr create --repo "$mirror" --base "$branch" --head "$pr_branch" --title "$tag" \
      --body "Mirror of @fhevm/forge $version: $PKG of zama-ai/fhevm-mocks $tag ($release_sha). Merge it with a merge commit, so the tested commit stays in the history unchanged.")" \
      || fail "cannot open the PR $pr_branch → $branch on $mirror"
    pr="$(tail -1 <<< "$pr")"
    [[ "$pr" == http* ]] || fail "gh gave no PR URL for $pr_branch → $branch (got '$pr')"
    echo "open the PR $pr: done" >&2
  fi
  echo "$pr"
}

# =========================================================================================================
# Steps: the release
# =========================================================================================================

step_draft_release() {
  local commit
  require_gh
  require_source_tag
  require_npm_published
  read_mirror
  commit="$(require_release_on_line)"
  require_tag_free_or_at "$commit"
  read_release_view
  if [[ -z "$release_draft" ]]; then
    create_draft_release "$commit"
  elif [[ "$release_target" == "$commit" || ( "$release_draft" == false && "$mirror_tag" == "$commit" ) ]]; then
    checked "release $tag on $mirror exists (draft=$release_draft, on $commit): nothing to create"
  else
    fail "release $tag on $mirror targets $release_target, not $commit: delete it (gh release delete $tag --repo $mirror) and run this again"
  fi
  next "'$0 publish $tag' (creates the tag $tag for good), or stop here and publish later"
  echo "  the temporary branch $preview can go when you are done: $0 delete $tag && $0 preview-delete $tag"
}

create_draft_release() { # <commit>: titled with the tag, as forge-std and OpenZeppelin title theirs
  local name notes
  name="$(git show "refs/tags/${tag}:${PKG}/package.json" | json_field name)"
  notes="$(printf '%s\n\n%s\n\n%s\n\n%s\n' \
    "Foundry release of \`$name\` $version: the files of the package, for \`forge install\`." \
    "    forge install ${mirror}@${tag}" \
    "Install the package's own dependencies in your project, and add its remappings; see the README." \
    "Source: $PKG of zama-ai/fhevm-mocks $tag ($release_sha).")"
  echo "==> draft release $tag on $mirror, target $1, title \"$tag\", notes:"
  sed 's/^/    | /' <<< "$notes"
  would "create the draft release $tag on $mirror" \
    mirror_gh release create "$tag" --repo "$mirror" --target "$1" --title "$tag" --notes "$notes" --draft
  [[ "$dry_run" -eq 0 ]] || return 0
  read_release_view
  [[ "$release_draft" == true && "$release_target" == "$1" ]] \
    || fail "release $tag on $mirror is draft=$release_draft target=$release_target, expected a draft targeting $1"
  checked "release $tag on $mirror is a draft targeting $1; no tag was created"
}

step_publish() {
  local commit latest=false
  require_gh
  require_source_tag
  require_npm_published
  read_mirror
  commit="$(require_release_on_line)"
  require_tag_free_or_at "$commit"
  read_release_view
  [[ -n "$release_draft" ]] || fail "no release $tag on $mirror: run '$0 draft-release $tag' first"
  if [[ "$release_draft" == false ]]; then
    [[ "$mirror_tag" == "$commit" ]] || fail "release $tag is published, but the tag is on '${mirror_tag:-nothing}', not $commit"
    checked "release $tag on $mirror is already published, tag on $commit: nothing to do"
  else
    [[ "$release_target" == "$commit" ]] || fail "the draft $tag targets $release_target, not $commit: delete it and run '$0 draft-release $tag'"
    # "Latest" goes to the highest version only: a patch of an older line must not take it.
    [[ "$(printf '%s\n%s\n' "$tag" "$mirror_highest_tag" | sort -V | tail -1)" != "$tag" ]] || latest=true
    would "publish the release $tag (latest=$latest), which creates the tag $tag on $commit for good" \
      mirror_gh release edit "$tag" --repo "$mirror" --draft=false --latest="$latest"
    [[ "$dry_run" -eq 1 ]] || require_published_at "$commit"
  fi
  next "'$0 final-check $tag'"
}

require_published_at() { # <commit>: after publishing, the release is published and the tag is on <commit>
  read_mirror
  [[ "$mirror_tag" == "$1" ]] || fail "the mirror shows the tag $tag on '${mirror_tag:-nothing}', expected $1"
  read_release_view
  [[ "$release_draft" == false ]] || fail "release $tag on $mirror is still a draft"
  checked "release $tag is published, and the mirror has the tag $tag = $1"
}

step_final_check() {
  require_gh
  require_npm_published
  read_mirror
  [[ -n "$mirror_tag" ]] || fail "no tag $tag on the mirror: run '$0 publish $tag' first"
  [[ -n "$mirror_tip" ]] || fail "the mirror has no $branch"
  fetch_commit "$url" "refs/tags/${tag}" "$mirror_tag"
  [[ "$(tree_of "$mirror_tag")" == "$release_tree" ]] || fail "the mirror's tag $tag ($mirror_tag) does not hold exactly $PKG of $tag"
  checked "the mirror's tag $tag = $mirror_tag holds exactly $PKG of $tag"
  git merge-base --is-ancestor "$mirror_tag" "$mirror_tip" || fail "the mirror's tag $tag ($mirror_tag) is not on $branch"
  checked "the tag $tag is on $branch"
  read_release_view
  [[ "$release_draft" == false ]] || fail "release $tag on $mirror is not published (draft='$release_draft')"
  checked "release $tag on $mirror is published"
  consumer_test_from_mirror
  next "nothing: $tag is mirrored and published"
}

consumer_test_from_mirror() { # install the tag from the mirror; a private mirror needs the token for the clone
  local private args
  if [[ -n "$remote" ]]; then
    consumer_test "$url" "$mirror_tag"
    return 0
  fi
  private="$(mirror_gh api "repos/${mirror}" --jq .private)" || fail "cannot read the visibility of $mirror"
  if [[ "$private" != true || -z "${FHEVM_MIRROR_TOKEN:-}" ]]; then
    consumer_test "$mirror" "$mirror_tag"
    return 0
  fi
  # A private mirror with a token: the clone needs it, scoped to the mirror's URL as in mirror_git.
  choose_backfill
  args=("$mirror" "$mirror_tag")
  [[ "$backfill" -eq 0 ]] || args+=(--backfill "$tag")
  GIT_CONFIG_COUNT=2 GIT_CONFIG_KEY_0="http.${url}.extraheader" GIT_CONFIG_VALUE_0="" \
  GIT_CONFIG_KEY_1="http.${url}.extraheader" GIT_CONFIG_VALUE_1="$(basic_auth)" \
    env -u FHEVM_MIRROR_TOKEN -u GH_TOKEN "$root/scripts/forge-consumer-test.sh" "${args[@]}" \
    || fail "the consumer test failed on $mirror_tag from $mirror"
  checked "consumer test of $mirror_tag from $mirror"
}

# =========================================================================================================
# Steps: status and deletes
# =========================================================================================================

step_status() {
  local local_preview refs there line commit step_next=build
  local_preview="$(git rev-parse -q --verify "refs/heads/${preview}" || true)"
  refs="$(list_refs "$(source_url)")"
  there="$(ref_in "$refs" "refs/heads/${preview}")"
  read_mirror
  commit="$(release_commit_on_line)"
  echo "release $tag: commit $release_sha, $PKG tree $release_tree"
  echo "  preview:        local ${local_preview:-none}; on $source_remote ${there:-none}"
  echo "  mirror main:    ${mirror_main:-none}"
  if [[ -z "$mirror_tip" ]]; then
    line="no $branch"
  elif [[ -n "$commit" ]]; then
    line="$branch = $mirror_tip holds $tag at $commit"
  else
    line="$branch = $mirror_tip does not hold $tag${mirror_pr:+; PR branch $pr_branch = $mirror_pr}"
  fi
  echo "  mirror line:    $line"
  echo "  mirror tag:     ${mirror_tag:-none}"
  release_draft=""
  if command -v gh > /dev/null && [[ -z "$remote" || "$mirror" != "$DEFAULT_MIRROR" ]]; then
    read_release_view
    echo "  release:        ${release_draft:+draft=$release_draft target=$release_target}${release_draft:-none}"
  fi
  [[ -n "$mirror_main" ]] || step_next=main
  [[ -z "$local_preview" ]] || step_next=push
  [[ -z "$commit" ]] || step_next=draft-release
  [[ "$release_draft" != true ]] || step_next=publish
  [[ -z "$mirror_tag" ]] || step_next=final-check
  next "'$0 $step_next $tag'"
}

step_delete() {
  local sha
  sha="$(git rev-parse -q --verify "refs/heads/${preview}" || true)"
  [[ -n "$sha" ]] || { checked "$preview does not exist: nothing to delete"; return 0; }
  is_build_of "$sha" "$tag" || fail "$preview is not what build makes for $tag: refusing to delete it (git branch -D $preview)"
  # -D: the branch is never merged anywhere, by design. git itself refuses to delete a checked-out branch.
  would "delete the local $preview (was $sha)" git branch -q -D "$preview"
}

step_preview_delete() {
  local u refs there
  u="$(source_url)"
  refs="$(list_refs "$u")"
  there="$(ref_in "$refs" "refs/heads/${preview}")"
  [[ -n "$there" ]] || { checked "$source_remote has no $preview: nothing to delete"; return 0; }
  fetch_commit "$source_remote" "refs/heads/${preview}" "$there"
  is_build_of "$there" "$tag" || fail "$preview on $source_remote is not what build makes for $tag: refusing to delete it"
  would "delete $preview on $source_remote (was $there)" \
    git push -q --force-with-lease="refs/heads/${preview}:${there}" "$source_remote" ":refs/heads/${preview}"
}

# =========================================================================================================
# Main flow
# =========================================================================================================

parse_args() { # <arguments...>: sets step, tag and the options
  [[ "${1:-}" != "-h" && "${1:-}" != "--help" ]] || { usage; exit 0; }
  [[ $# -ge 1 ]] || fail "usage: $0 <step> [--dry-run] <tag> [options] (see --help)"
  step="$1"
  shift
  tag="" dry_run=0 mirror="$DEFAULT_MIRROR" remote="" source_remote="origin" branch="" backfill=0 merge_pr=0
  while [[ $# -gt 0 ]]; do
    case "$1" in
      -h | --help) usage; exit 0 ;;
      --dry-run) dry_run=1; shift ;;
      --mirror) [[ $# -ge 2 ]] || fail "--mirror needs a value"; mirror="$2"; shift 2 ;;
      --remote) [[ $# -ge 2 ]] || fail "--remote needs a value"; remote="$2"; shift 2 ;;
      --source) [[ $# -ge 2 ]] || fail "--source needs a value"; source_remote="$2"; shift 2 ;;
      --branch) [[ $# -ge 2 ]] || fail "--branch needs a value"; branch="$2"; shift 2 ;;
      --backfill) backfill=1; shift ;;
      --merge-pr) merge_pr=1; shift ;;
      -*) fail "unknown option $1 (see --help)" ;;
      *) [[ -z "$tag" ]] || fail "unexpected argument $1 (see --help)"; tag="$1"; shift ;;
    esac
  done
  # A local path given as --remote is made absolute now: the script moves to the repository root below.
  if [[ -n "$remote" && -e "$remote" ]]; then
    remote="$(cd "$remote" && pwd -P)"
  fi
}

derive_names() { # from the tag and the options: version, line, branches, mirror URL
  [[ " $STEPS " == *" $step "* ]] || fail "unknown step '$step' (see --help)"
  [[ -n "$tag" ]] || fail "usage: $0 $step [--dry-run] <tag> [options] (see --help)"
  [[ "$tag" =~ ^v([0-9]+)\.([0-9]+)\.([0-9]+)$ ]] || fail "<tag> must be a release tag vX.Y.Z, got '$tag'"
  version="${tag#v}"
  line_prefix="v${BASH_REMATCH[1]}.${BASH_REMATCH[2]}."
  branch="${branch:-release/${BASH_REMATCH[1]}.${BASH_REMATCH[2]}.x}"
  git check-ref-format --branch "$branch" > /dev/null 2>&1 || fail "--branch: '$branch' is not a valid branch name"
  [[ "$mirror" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || fail "--mirror must be owner/name, got '$mirror'"
  url="${remote:-https://github.com/${mirror}.git}"
  preview="forge-${tag}"
  pr_branch="mirror-${tag}"
}

read_release() { # the tag exists here and is a release of @fhevm/forge: sets release_sha and release_tree
  release_sha="$(git rev-parse -q --verify "refs/tags/${tag}^{commit}" || true)"
  [[ -n "$release_sha" ]] || fail "no tag $tag here (git fetch --tags)"
  release_tree="$(git rev-parse -q --verify "refs/tags/${tag}:${PKG}" || true)"
  [[ -n "$release_tree" ]] || fail "$tag has no $PKG: not a release of @fhevm/forge"
  [[ "$(pkg_version "$tag")" == "$version" ]] || fail "$tag:$PKG/package.json is not version $version: not a release"
}

# ---------------------------------------------------------------------------------------------------------
# 1. Arguments
#    The step first, then the options and the tag in any order. Every name the steps use is derived here
#    once: the version, the line (release/X.Y.x), the preview branch (forge-vX.Y.Z), the PR branch
#    (mirror-vX.Y.Z) and the mirror's URL.
# ---------------------------------------------------------------------------------------------------------
parse_args "$@"
derive_names

# ---------------------------------------------------------------------------------------------------------
# 2. Repository
#    Every git command runs from the root of this repository, wherever the script is called from: the
#    release tags, the preview branch and forge-consumer-test.sh all live here.
# ---------------------------------------------------------------------------------------------------------
root="$(git rev-parse --show-toplevel)"
cd "$root"

# ---------------------------------------------------------------------------------------------------------
# 3. Release
#    The tag must be a release of @fhevm/forge before any step runs: it exists here, it has the package
#    folder, and its package.json says the tag's version. A pre-release or a tag of another package stops
#    here, before anything is read from or written to a remote.
# ---------------------------------------------------------------------------------------------------------
read_release

# ---------------------------------------------------------------------------------------------------------
# 4. Step
#    Exactly one step runs. Each checks that the steps before it are done, does its one thing (or, with
#    --dry-run, prints the write instead: `would` is the only gate), checks its own result, and ends with
#    the next step to run. Only `publish` creates a tag.
# ---------------------------------------------------------------------------------------------------------
[[ "$dry_run" -eq 0 ]] || echo "(dry run: nothing is written)"
"step_${step//-/_}"
