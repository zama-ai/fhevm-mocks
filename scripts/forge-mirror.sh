#!/usr/bin/env bash
#
# Mirrors a release of @fhevm/forge into its own repository (zama-ai/fhevm-forge), step by step, so that a
# Foundry user can `forge install zama-ai/fhevm-forge@vX.Y.Z`. Each step checks that the steps before it
# are done, does one thing (or, with --dry-run, says what it would do), and checks its own result.
#
# THE MODEL (forge-std's). Release-line branches carry several versions, and one tag per version is what
# users install. A line branch is release/X.Y.x, as in zama-ai/fhevm; each of its commits holds exactly
# foundry/forge-fhevm-std/pkg of a release tag of this repository, nothing else: no copy of @fhevm/solidity,
# encrypted-types or forge-std, which the user installs. The default branch, main, holds a README only.
#
# THIS SCRIPT CREATES NO TAG AND PUBLISHES NOTHING. Its last step creates a DRAFT GitHub release, which has
# no tag. Publishing it creates the tag vX.Y.Z on the mirror, which can never be deleted or moved: that is
# left to a person (`gh release edit vX.Y.Z --repo OWNER/NAME --draft=false`, or "Publish release").
#
# Usage: ./scripts/forge-mirror.sh <step> [--dry-run] <tag> [options]
#
#   <tag>   a release tag of this repository, vX.Y.Z: a tag whose foundry/forge-fhevm-std/pkg/package.json
#           says version X.Y.Z (pre-release tags such as v0.13.0-1 are not releases).
#
# Steps, in order (`status` tells which one is next):
#   build           create the local preview branch forge-<tag>: exactly what the mirror's line branch will
#                   hold once <tag> is mirrored. One commit per release of the line, up to <tag>, in version
#                   order, each holding exactly pkg/ of its tag; author, committer and dates come from the
#                   tag's commit (committer = its author), so the same releases always give the same commits.
#                   Fails if forge-<tag> exists: `delete` it first.
#   verify          read-only: forge-<tag> was made by `build`, every commit holds exactly pkg/ of its tag, in
#                   version order, and the tip is <tag>. Every later step runs it first.
#   test            the consumer test on forge-<tag>, installed from this repository (local mode).
#   preview-push    push forge-<tag> to --source (default: origin) so it can be browsed and installed there.
#                   Refuses a different forge-<tag> already there: `preview-delete` it first.
#   preview-test    the consumer test on forge-<tag>, installed from GitHub (--source), as a user would.
#   main            give an empty mirror its default branch: one commit with no files on main (in an empty
#                   repository the first branch pushed becomes the default). Nothing to do if main exists.
#   push            push forge-<tag> to the mirror, after the consumer test:
#                   - the line branch does not exist → push it as the line's first commit;
#                   - the line already holds <tag>   → nothing to push;
#                   - otherwise → push it, on top of the line's tip, to the PR branch mirror-<tag>; open a PR
#                     and merge it with a merge commit (squash and rebase write a commit that was not tested).
#   draft-release   once the line holds <tag>: create the draft GitHub release <tag> on the mirror, titled
#                   <tag> (as forge-std and OpenZeppelin do), targeting the exact release commit, with generic
#                   notes. Nothing to do if a release <tag> exists. Then, the mirroring being done, it asks
#                   whether to delete the temporary branch forge-<tag> locally and on --source (`delete` and
#                   `preview-delete`); without a terminal it only prints those two commands.
#   status          read-only: where each step stands, and the next one.
#   delete          delete the local preview branch forge-<tag> (only one that `build` made).
#   preview-delete  delete forge-<tag> on --source (only one that `build` made).
#
# Options:
#   --dry-run       do every check and compute the result, but write nothing: print what the step would do.
#                   (`build` still writes its commits into the object store, as unreferenced objects.)
#   --mirror REPO   the mirror on GitHub, owner/name (default zama-ai/fhevm-forge). Read and written with your
#                   own git credentials; `draft-release` uses the gh CLI.
#   --remote URL    the git URL of the mirror instead of github.com/<mirror> (testing: a local bare
#                   repository). The GitHub repository --mirror still names the release of `draft-release`.
#   --source REPO   where `preview-push` and `preview-test` publish the preview: a git remote name of this
#                   repository (default origin); it must point to GitHub for `preview-test`.
#   --branch NAME   the line branch on the mirror (default release/X.Y.x). Users install a tag, never this
#                   branch: Forge misreads a plain `@release/X.Y.x` ref, because of the `/`.
#   --backfill      run the consumer test with --backfill <tag>, for a release whose README predates the
#                   consumer-test markers (v0.13.0, v0.13.1).
#   -h, --help      print this header and exit.
#
# Example, for a first release of a line:
#   for s in build test preview-push preview-test main push draft-release; do
#     ./scripts/forge-mirror.sh $s --dry-run v0.13.0 --backfill    # look, then run it without --dry-run
#   done
#
set -euo pipefail

readonly PKG=foundry/forge-fhevm-std/pkg
readonly SUBJECT_PREFIX='@fhevm/forge '

usage() {
  sed -n '2,/^set -euo pipefail$/p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//; $d'
}

fail() {
  echo "forge-mirror: $*" >&2
  exit 1
}

# --- arguments -------------------------------------------------------------------------------------------
[[ "${1:-}" != "-h" && "${1:-}" != "--help" ]] || { usage; exit 0; }
[[ $# -ge 1 ]] || fail "usage: $0 <step> [--dry-run] <tag> [options] (see --help)"
step="$1"
shift
tag=""
dry_run=0
mirror="zama-ai/fhevm-forge"
remote=""
source_remote="origin"
branch=""
backfill=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    -h | --help) usage; exit 0 ;;
    --dry-run) dry_run=1; shift ;;
    --mirror) [[ $# -ge 2 ]] || fail "--mirror needs a value"; mirror="$2"; shift 2 ;;
    --remote) [[ $# -ge 2 ]] || fail "--remote needs a value"; remote="$2"; shift 2 ;;
    --source) [[ $# -ge 2 ]] || fail "--source needs a value"; source_remote="$2"; shift 2 ;;
    --branch) [[ $# -ge 2 ]] || fail "--branch needs a value"; branch="$2"; shift 2 ;;
    --backfill) backfill=1; shift ;;
    -*) fail "unknown option $1 (see --help)" ;;
    *) [[ -z "$tag" ]] || fail "unexpected argument $1 (see --help)"; tag="$1"; shift ;;
  esac
done
case "$step" in
  build | verify | test | preview-push | preview-test | main | push | draft-release | status | delete | preview-delete) ;;
  *) fail "unknown step '$step' (see --help)" ;;
esac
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

root="$(git rev-parse --show-toplevel)"
cd "$root"

# --- helpers ---------------------------------------------------------------------------------------------
would() { # <description> <command...>: run the write, or only print it with --dry-run
  local what="$1"
  shift
  if [[ "$dry_run" -eq 1 ]]; then
    echo "DRY RUN, would: $what"
  else
    "$@"
    echo "$what: done"
  fi
}

checked() { # <description>: a check that passed
  echo "  ok: $1"
}

next() { # <text>: what to run next
  echo "next: $*"
}

json_field() { # <field>: read a field of the JSON on stdin
  node -e '
    try { console.log(JSON.parse(require("fs").readFileSync(0, "utf8"))[process.argv[1]] ?? ""); } catch { console.log(""); }
  ' "$1"
}

pkg_version() { # <tag> → the version in its pkg/package.json, empty if it has none
  git show "refs/tags/$1:${PKG}/package.json" 2> /dev/null | json_field version
}

releases() { # → the releases of the line of <tag>, up to and including it, in version order
  local t
  # `|| true`: no tag of the line is not an error here; the caller says so.
  { git tag --list "${line_prefix}*" | grep -E "^${line_prefix//./\\.}[0-9]+$" || true; } | sort -V | while read -r t; do
    if [[ "$(pkg_version "$t")" != "${t#v}" ]]; then
      echo "forge-mirror: skipping $t: its $PKG/package.json is not version ${t#v}" >&2
    elif [[ "$(printf '%s\n%s\n' "$t" "$tag" | sort -V | tail -1)" == "$tag" ]]; then
      echo "$t"
    fi
  done
}

build_commit() { # <tag> <parent or empty> → the release commit
  local t="$1" source_sha tree parent=()
  source_sha="$(git rev-parse "refs/tags/${t}^{commit}")"
  tree="$(git rev-parse "refs/tags/${t}:${PKG}")"
  [[ -z "$2" ]] || parent=(-p "$2")
  # Author and both dates from the tag's commit; the committer is that commit's AUTHOR: a release merged on
  # GitHub has the committer `GitHub <noreply@github.com>`, whose signature a rebuilt commit can't carry.
  GIT_AUTHOR_NAME="$(git log -1 --format=%an "$source_sha")" \
  GIT_AUTHOR_EMAIL="$(git log -1 --format=%ae "$source_sha")" \
  GIT_AUTHOR_DATE="$(git log -1 --format=%aI "$source_sha")" \
  GIT_COMMITTER_NAME="$(git log -1 --format=%an "$source_sha")" \
  GIT_COMMITTER_EMAIL="$(git log -1 --format=%ae "$source_sha")" \
  GIT_COMMITTER_DATE="$(git log -1 --format=%cI "$source_sha")" \
  git commit-tree "$tree" "${parent[@]}" -m "${SUBJECT_PREFIX}${t#v}" -m "${PKG} of zama-ai/fhevm-mocks ${t} (${source_sha})."
}

made_by_build() { # <commit> → true if every commit of its history has a `@fhevm/forge ` subject
  [[ -z "$(git log --format=%s "$1" | grep -v "^${SUBJECT_PREFIX}")" ]]
}

# The release itself, checked once for every step.
release_sha="$(git rev-parse -q --verify "refs/tags/${tag}^{commit}")" || fail "no tag $tag here (git fetch --tags)"
release_tree="$(git rev-parse -q --verify "refs/tags/${tag}:${PKG}")" || fail "$tag has no $PKG: not a release of @fhevm/forge"
[[ "$(pkg_version "$tag")" == "$version" ]] || fail "$tag:$PKG/package.json is not version $version: not a release"

preview_sha() { git rev-parse -q --verify "refs/heads/${preview}" || true; }

verify_preview() { # every later step starts here: forge-<tag> exists and is exactly the release line up to <tag>
  local sha tags expected commits t c i
  sha="$(preview_sha)"
  [[ -n "$sha" ]] || fail "no local branch $preview: run '$0 build $tag' first"
  made_by_build "$sha" || fail "$preview was not made by the build step: look at it, then delete it by hand (git branch -D $preview)"
  tags=($(releases))
  commits=($(git rev-list --reverse "$sha"))
  [[ "${#commits[@]}" -eq "${#tags[@]}" ]] \
    || fail "$preview has ${#commits[@]} commit(s), but the line has ${#tags[@]} release(s) up to $tag (${tags[*]}): delete it and build it again"
  for i in "${!tags[@]}"; do
    t="${tags[$i]}"
    c="${commits[$i]}"
    [[ "$(git log -1 --format=%s "$c")" == "${SUBJECT_PREFIX}${t#v}" ]] \
      || fail "commit $((i + 1)) of $preview is not ${SUBJECT_PREFIX}${t#v}: delete it and build it again"
    [[ "$(git rev-parse "${c}^{tree}")" == "$(git rev-parse "refs/tags/${t}:${PKG}")" ]] \
      || fail "commit $((i + 1)) of $preview ($c) does not hold exactly $PKG of $t: delete it and build it again"
  done
  [[ "$(git rev-parse "${sha}^{tree}")" == "$release_tree" ]] || fail "$preview does not end on $tag"
  checked "$preview = $sha: ${#tags[@]} commit(s), each exactly $PKG of ${tags[*]}"
  checked "its files: $(git ls-tree --name-only "$sha" | tr '\n' ' ')($(git ls-tree -r "$sha" | wc -l | tr -d ' ') files)"
  preview_commit="$sha"
  preview_parent="$(git log -1 --format=%P "$sha")"
}

consumer_test() { # <repo: a local path or owner/name> <commit>
  local args=("$1" "$2")
  [[ "$backfill" -eq 0 ]] || args+=(--backfill "$tag")
  echo "==> consumer test of $2 from $1"
  "$root/scripts/forge-consumer-test.sh" "${args[@]}" || fail "the consumer test failed on $2"
  checked "consumer test of $2 from $1"
}

source_url() { git remote get-url "$source_remote" 2> /dev/null || fail "no git remote '$source_remote' (--source)"; }

source_slug() { # → owner/name of --source on GitHub
  local u
  u="$(source_url)"
  [[ "$u" =~ github\.com[:/]([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)$ ]] || fail "--source $source_remote ($u) is not a GitHub repository"
  echo "${BASH_REMATCH[1]%.git}"
}

remote_ref() { # <url> <ref> → its commit on that remote, empty if absent
  local out
  out="$(git ls-remote "$1" "$2")" || fail "cannot read $1 (private? check your git credentials)"
  awk -v ref="$2" '$2 == ref { print $1 }' <<< "$out"
}

mirror_refs() { git ls-remote "$url" || fail "cannot read $url (private? check your git credentials)"; }

release_view() { # → "draft=<bool> target=<sha>" of the GitHub release <tag> on the mirror, empty if none
  command -v gh > /dev/null || fail "this step needs the gh CLI"
  gh release view "$tag" --repo "$mirror" --json isDraft,targetCommitish \
    --jq '"draft=\(.isDraft) target=\(.targetCommitish)"' 2> /dev/null || true
}

# --- steps -----------------------------------------------------------------------------------------------
step_build() {
  local tags t parent="" commit
  tags="$(releases)"
  [[ " $(echo $tags) " == *" $tag "* ]] || fail "$tag is not a release here (git fetch --tags)"
  if [[ -n "$(preview_sha)" ]]; then
    made_by_build "$(preview_sha)" \
      || fail "branch $preview exists and was not made by this script: look at it, then delete it by hand (git branch -D $preview)"
    fail "branch $preview already exists ($(git log -1 --format='%h %s' "$preview")): run '$0 delete $tag' first"
  fi
  for t in $tags; do
    commit="$(build_commit "$t" "$parent")"
    echo "$t → $commit (tree $(git rev-parse "${commit}^{tree}"))"
    parent="$commit"
  done
  would "create $preview at $commit" git branch "$preview" "$commit"
  if [[ "$dry_run" -eq 0 ]]; then
    verify_preview
  fi
  next "review $preview (git ls-tree -r --name-only $preview), then '$0 test $tag'"
}

step_verify() {
  verify_preview
  next "'$0 test $tag'"
}

step_test() {
  verify_preview
  if [[ "$dry_run" -eq 1 ]]; then
    echo "DRY RUN, would: run the consumer test of $preview_commit from $root"
  else
    consumer_test "$root" "$preview_commit"
  fi
  next "'$0 preview-push $tag' to look at it on GitHub, or '$0 main $tag'"
}

step_preview_push() {
  local u there
  verify_preview
  u="$(source_url)"
  there="$(remote_ref "$u" "refs/heads/${preview}")"
  if [[ "$there" == "$preview_commit" ]]; then
    checked "$source_remote already has $preview = $preview_commit: nothing to push"
  else
    [[ -z "$there" ]] || fail "$source_remote has another $preview ($there): run '$0 preview-delete $tag' first"
    would "push $preview to $source_remote ($u)" git push -q "$source_remote" "${preview_commit}:refs/heads/${preview}"
    if [[ "$dry_run" -eq 0 ]]; then
      [[ "$(remote_ref "$u" "refs/heads/${preview}")" == "$preview_commit" ]] || fail "$source_remote does not show $preview = $preview_commit after the push"
      checked "$source_remote has $preview = $preview_commit"
    fi
  fi
  [[ "$u" != *github.com* ]] || echo "  browse: https://github.com/$(source_slug)/tree/${preview}"
  next "'$0 preview-test $tag'"
}

step_preview_test() {
  local slug
  verify_preview
  slug="$(source_slug)"
  if [[ "$dry_run" -eq 1 ]]; then
    # A dry run of the whole chain has pushed nothing: say what would be tested once it is.
    [[ "$(remote_ref "$(source_url)" "refs/heads/${preview}")" == "$preview_commit" ]] \
      || echo "  (not pushed yet: '$0 preview-push $tag' comes first)"
    echo "DRY RUN, would: run the consumer test of $preview_commit from $slug"
  else
    [[ "$(remote_ref "$(source_url)" "refs/heads/${preview}")" == "$preview_commit" ]] \
      || fail "$slug has no $preview = $preview_commit: run '$0 preview-push $tag' first"
    consumer_test "$slug" "$preview_commit"
  fi
  next "'$0 main $tag'"
}

step_main() {
  local refs main empty commit
  refs="$(mirror_refs)"
  main="$(awk '$2 == "refs/heads/main" { print $1 }' <<< "$refs")"
  if [[ -n "$main" ]]; then
    checked "the mirror has main = $main: nothing to do"
  else
    [[ -z "$refs" ]] \
      || fail "the mirror has refs but no main: its default branch is already something else; ask a repository admin"
    empty="$(git hash-object -t tree /dev/null)"
    commit="$(git commit-tree "$empty" -m "Initial commit" \
      -m "The default branch of the forge mirror of @fhevm/forge. Releases are on the release/X.Y.x branches and the vX.Y.Z tags.")"
    would "push an empty main ($commit) to $url" git push -q "$url" "${commit}:refs/heads/main"
    if [[ "$dry_run" -eq 0 ]]; then
      [[ "$(remote_ref "$url" refs/heads/main)" == "$commit" ]] || fail "the mirror does not show main = $commit after the push"
      checked "the mirror has main = $commit"
    fi
  fi
  next "'$0 push $tag'"
}

step_push() {
  local refs tip tip_version old_pr
  verify_preview
  refs="$(mirror_refs)"
  [[ -n "$(awk '$2 == "refs/heads/main" { print $1 }' <<< "$refs")" ]] || fail "the mirror has no main: run '$0 main $tag' first"
  tip="$(awk -v ref="refs/heads/${branch}" '$2 == ref { print $1 }' <<< "$refs")"

  # 1. No line branch yet: the release is its first commit.
  if [[ -z "$tip" ]]; then
    [[ -z "$preview_parent" ]] \
      || fail "$branch does not exist on the mirror, but $preview has history before $tag: mirror the earlier releases of the line first"
    echo "==> step: $preview as the first commit of $branch"
    [[ "$dry_run" -eq 1 ]] || consumer_test "$root" "$preview_commit"
    would "push $preview_commit as the new branch $branch" git push -q "$url" "${preview_commit}:refs/heads/${branch}"
    if [[ "$dry_run" -eq 0 ]]; then
      [[ "$(remote_ref "$url" "refs/heads/${branch}")" == "$preview_commit" ]] || fail "the mirror does not show $branch = $preview_commit after the push"
      checked "the mirror has $branch = $preview_commit"
    fi
    next "'$0 draft-release $tag'"
    return 0
  fi

  # No --depth: a shallow fetch would turn a full clone into a shallow one.
  git fetch -q "$url" "refs/heads/${branch}"

  # 2. The line already holds the release (first push done, or its PR merged).
  if [[ "$(git rev-parse 'FETCH_HEAD^{tree}')" == "$release_tree" ]]; then
    checked "$branch ($tip) already holds $tag: nothing to push"
    next "'$0 draft-release $tag'"
    return 0
  fi

  # 3. A new release on the line: never older than what the line holds, and through a PR.
  tip_version="$(git show "FETCH_HEAD:package.json" | json_field version)"
  [[ -n "$tip_version" ]] || fail "$branch ($tip) has no package.json version"
  [[ "$tip_version" != "$version" ]] || fail "$branch ($tip) says version $version but does not hold $PKG of $tag: look at it"
  [[ "$(printf '%s\n%s\n' "$tip_version" "$version" | sort -V | tail -1)" == "$version" ]] \
    || fail "$branch holds $tip_version, newer than $tag: a line only moves forward"
  [[ "$preview_parent" == "$tip" ]] \
    || fail "$preview is built on ${preview_parent:-nothing}, not on the mirror's $branch tip $tip: delete it and build it again"
  echo "==> step: $tag on top of $branch ($tip, $tip_version), through the PR branch $pr_branch"
  [[ "$dry_run" -eq 1 ]] || consumer_test "$root" "$preview_commit"
  old_pr="$(awk -v ref="refs/heads/${pr_branch}" '$2 == ref { print $1 }' <<< "$refs")"
  would "push $preview_commit to $pr_branch (lease: ${old_pr:-must not exist})" \
    git push -q --force-with-lease="refs/heads/${pr_branch}:${old_pr}" "$url" "${preview_commit}:refs/heads/${pr_branch}"
  if [[ "$dry_run" -eq 0 ]]; then
    [[ "$(remote_ref "$url" "refs/heads/${pr_branch}")" == "$preview_commit" ]] || fail "the mirror does not show $pr_branch = $preview_commit after the push"
    checked "the mirror has $pr_branch = $preview_commit"
  fi
  next "open a PR $pr_branch → $branch on $mirror, merge it with a merge commit, then '$0 push $tag' again (it then finds the line holds $tag)"
}

step_draft_release() {
  local tip existing name title notes view
  verify_preview
  tip="$(remote_ref "$url" "refs/heads/${branch}")"
  [[ -n "$tip" ]] || fail "the mirror has no $branch: run '$0 push $tag' first"
  git fetch -q "$url" "refs/heads/${branch}"
  [[ "$(git rev-parse 'FETCH_HEAD^{tree}')" == "$release_tree" ]] \
    || fail "$branch ($tip) does not hold $tag yet: run '$0 push $tag' (and merge its PR) first"
  [[ -z "$(remote_ref "$url" "refs/tags/${tag}")" ]] || checked "the mirror already has the tag $tag"
  existing="$(release_view)"
  if [[ -n "$existing" ]]; then
    checked "release $tag already exists on $mirror ($existing): nothing to create"
  else
    name="$(git show "${tip}:package.json" | json_field name)"
    [[ -n "$name" ]] || fail "$tip has no package.json name"
    title="$tag" # the tag itself, as forge-std and OpenZeppelin title their releases
    # Generic: nothing in it is specific to one release, beyond its name, version, mirror and source.
    notes="$(printf '%s\n\n%s\n\n%s\n\n%s\n' \
      "Foundry release of \`$name\` $version: the files of the package, for \`forge install\`." \
      "    forge install ${mirror}@${tag}" \
      "Install the package's own dependencies in your project, and add its remappings; see the README." \
      "Source: $(git log -1 --format=%b "$preview_commit" | head -1)")"
    echo "==> draft release $tag on $mirror, target $tip, title \"$title\", notes:"
    sed 's/^/    | /' <<< "$notes"
    would "create the draft release $tag on $mirror" \
      gh release create "$tag" --repo "$mirror" --target "$tip" --title "$title" --notes "$notes" --draft
    if [[ "$dry_run" -eq 0 ]]; then
      view="$(release_view)"
      [[ "$view" == "draft=true target=$tip" ]] || fail "release $tag on $mirror is '$view', expected a draft targeting $tip"
      checked "release $tag on $mirror is a draft targeting $tip; no tag was created"
    fi
  fi
  next "(yours) review the draft, then publish it, which creates the tag $tag for good:"
  echo "    gh release edit $tag --repo $mirror --draft=false"
  offer_cleanup
}

offer_cleanup() { # the mirroring of <tag> is done: offer to delete the temporary preview branch, never silently
  local answer
  echo
  echo "The mirror holds $tag; the temporary branch $preview is no longer needed."
  if [[ "$dry_run" -eq 1 ]]; then
    echo "DRY RUN, would: ask whether to delete $preview locally and on $source_remote"
    return 0
  fi
  if [[ ! -t 0 || ! -t 1 ]]; then
    echo "No terminal to ask: delete it yourself when you are done:"
    echo "    $0 delete $tag && $0 preview-delete $tag"
    return 0
  fi
  # End of input counts as "no": nothing is deleted without an explicit yes.
  read -r -p "Delete $preview locally and on $source_remote now? [y/N] " answer || answer=""
  if [[ "$answer" == [yY] || "$answer" == [yY][eE][sS] ]]; then
    step_delete
    step_preview_delete
  else
    echo "Kept $preview. Later: $0 delete $tag && $0 preview-delete $tag"
  fi
}

either() { # <value> <text if set, with %s for the value> <text if empty>
  if [[ -n "$1" ]]; then printf "$2\n" "$1"; else echo "$3"; fi
}

step_status() {
  local sha u there refs main tip view tagged
  echo "release $tag: commit $release_sha, $PKG tree $release_tree"
  sha="$(preview_sha)"
  if [[ -z "$sha" ]]; then
    echo "  build:          no local $preview"
  else
    echo "  build:          local $preview = $sha"
  fi
  u="$(source_url)"
  there="$(remote_ref "$u" "refs/heads/${preview}")"
  echo "  preview-push:   $(either "$there" "$source_remote has $preview = %s" "$source_remote has no $preview")"
  refs="$(mirror_refs)"
  main="$(awk '$2 == "refs/heads/main" { print $1 }' <<< "$refs")"
  tip="$(awk -v ref="refs/heads/${branch}" '$2 == ref { print $1 }' <<< "$refs")"
  echo "  main:           $(either "$main" "the mirror has main = %s" "the mirror has no main")"
  if [[ -z "$tip" ]]; then
    echo "  push:           the mirror has no $branch"
  else
    git fetch -q "$url" "refs/heads/${branch}"
    if [[ "$(git rev-parse 'FETCH_HEAD^{tree}')" == "$release_tree" ]]; then
      echo "  push:           $branch = $tip holds $tag"
    else
      echo "  push:           $branch = $tip does not hold $tag$(awk -v ref="refs/heads/${pr_branch}" '$2 == ref { print "; PR branch " ref " = " $1 }' <<< "$refs")"
    fi
  fi
  view="$(release_view)"
  echo "  draft-release:  $(either "$view" "release $tag: %s" "no release $tag")"
  tagged="$(awk -v ref="refs/tags/${tag}" '$2 == ref { print $1 }' <<< "$refs")"
  echo "  tag:            $(either "$tagged" "$tag on the mirror = %s (published; never touched by this script)" "no tag $tag on the mirror")"
}

step_delete() {
  local sha
  sha="$(preview_sha)"
  [[ -n "$sha" ]] || { checked "$preview does not exist: nothing to delete"; return 0; }
  made_by_build "$sha" || fail "$preview was not made by the build step: refusing to delete it"
  # -D: the branch is never merged anywhere, by design. git itself refuses to delete a checked-out branch.
  would "delete the local $preview (was $sha)" git branch -q -D "$preview"
}

step_preview_delete() {
  local u there
  u="$(source_url)"
  there="$(remote_ref "$u" "refs/heads/${preview}")"
  [[ -n "$there" ]] || { checked "$source_remote has no $preview: nothing to delete"; return 0; }
  git fetch -q "$source_remote" "refs/heads/${preview}"
  made_by_build FETCH_HEAD || fail "$preview on $source_remote was not made by the build step: refusing to delete it"
  would "delete $preview on $source_remote (was $there)" \
    git push -q --force-with-lease="refs/heads/${preview}:${there}" "$source_remote" ":refs/heads/${preview}"
}

[[ "$dry_run" -eq 0 ]] || echo "(dry run: nothing is written)"
case "$step" in
  build) step_build ;;
  verify) step_verify ;;
  test) step_test ;;
  preview-push) step_preview_push ;;
  preview-test) step_preview_test ;;
  main) step_main ;;
  push) step_push ;;
  draft-release) step_draft_release ;;
  status) step_status ;;
  delete) step_delete ;;
  preview-delete) step_preview_delete ;;
esac
