#!/usr/bin/env bash
#
# Proves that one commit of the ready-to-mirror branch (forge-X.Y.x) works for a Foundry user who installs
# it with `forge install`: a fresh project installs it with the `foundry.toml` of the README section
# "Without npm: forge install", runs the README quickstart against it, and compiles every file it ships.
# When the installed README is this checkout's, the docs page installation.md must show the same
# `foundry.toml`.
#
# WHY THIS EXISTS. `forge install` only clones a repository into lib/. It runs nothing, compiles nothing
# and creates no example, and Forge compiles only the files a project imports. So a clean install proves
# nothing on its own: this script plays the user, with the README's own HelloWorld (the Counter contract
# and its test), and then builds the whole installed src/ so an import outside the quickstart is caught too.
#
# WHAT IT GUARDS AGAINST PASSING BY ACCIDENT. The project starts empty (no template Counter that could
# pass instead), nothing comes from npm (no node_modules, so no npm copy of @fhevm/forge can be what
# compiles), the remapping must point at lib/, the README blocks must be found and non-empty, and the test
# run must report exactly one passing test_increment.
#
# Usage: ./scripts/forge-consumer-test.sh <repo> <commit> [--backfill TAG] [--work-dir DIR] [--keep]
#        ./scripts/forge-consumer-test.sh --soldeer <pkg-dir|VERSION> [--work-dir DIR] [--keep]
#
#   <repo>          `owner/name` on GitHub, installed with `forge install … @rev=<commit>` — what CI does.
#                   A local directory instead emulates forge install with a git submodule at <commit>,
#                   for testing a branch that has not been pushed. forge install itself can't read a path.
#   <commit>        full commit SHA of the ready-to-mirror branch. Never a branch name: a ref with a `/`
#                   is misparsed by forge install, and a branch moves while the test runs.
#   --backfill TAG  test a release tagged before the README had its consumer-test markers (v0.13.0,
#                   v0.13.1), for backfilling it into the mirror. A tagged release can't be changed, so:
#                   - the dependency versions are read from TAG, not from this checkout;
#                   - the README quickstart is skipped: the old README has no markers;
#                   - foundry.toml is the one that release documented, written by this script;
#                   - instead, the installed commit's tree must equal TAG:foundry/forge-fhevm-std/pkg,
#                     so the commit holds exactly that release.
#                   The install, the remapping guards and the build of every shipped file still run.
#                   TAG must exist in this checkout (git fetch --tags).
#   --work-dir DIR  build the project in DIR, which must not exist (default: a new temporary directory).
#                   It must be outside this checkout and outside a local <repo>: a consumer test runs
#                   outside every workspace.
#   --keep          keep the project afterwards, to look at it.
#   --soldeer SRC   test the Soldeer install instead (see SOLDEER MODE below); no <repo> <commit>.
#   -h, --help      print this header and exit.
#
# SOLDEER MODE. The user installs every package with `forge soldeer install`, as the README section
# "Without npm: Soldeer" and the docs pages installation.md, quickstart.md and tutorial/setup.md say. Their `foundry.toml` and `remappings.txt`
# are not written here: they are the blocks after the `<!-- consumer-test-soldeer: <path> -->` markers of
# the README of @fhevm/forge, so the test runs the documented setup as written. SRC is either
#   - a local folder (foundry/forge-fhevm-std/pkg), for a version not on Soldeer yet: the other packages
#     come from Soldeer, and the folder is copied where Soldeer would put @fhevm-forge; installation.md,
#     quickstart.md and tutorial/setup.md in this checkout must show the same two blocks as its README;
#   - a version X.Y.Z on Soldeer: everything comes from Soldeer, and the installed @fhevm-forge must be
#     exactly the zip Soldeer serves for X.Y.Z, whose README gave the two blocks.
# In both, the README's foundry.toml must install @fhevm-forge at the version of SRC. The remapping guards,
# the README quickstart and the build of every shipped file run as in the forge install mode, on
# dependencies/ instead of lib/.
#
# The user-side dependencies are installed with Foundry's own tools only, never npm, at the versions
# forge-fhevm-std is built with (with --backfill, as of that tag):
# - forge-std, at the version in foundry/forge-fhevm-std/foundry.toml, with `forge install` into lib/;
# - encrypted-types, at the floor of its range in foundry/forge-fhevm-std/package.json, with `forge install`
#   from its git repository (see encrypted_types_ref for which git ref holds which npm version);
# - @fhevm/solidity, at the floor of its range in that package.json, with `forge soldeer install` of the
#   Soldeer package @fhevm-solidity into dependencies/. Its lib/ and config/ are identical to the npm
#   package's (checked for 0.13.3 and 0.13.4).
#
# Example:
#   ./scripts/forge-consumer-test.sh zama-ai/fhevm-mocks "$(git ls-remote origin refs/heads/forge-0.14.x | cut -f1)"
#
set -euo pipefail

readonly ALIAS=fhevm-forge
readonly MARKER_PREFIX='<!-- consumer-test: '
readonly SOLDEER_MARKER_PREFIX='<!-- consumer-test-soldeer: '
readonly FORGE_MARKER_PREFIX='<!-- consumer-test-forge: '
readonly SOLDEER_API=https://api.soldeer.xyz/api/v1/revision-cli
readonly ENCRYPTED_TYPES_REPO=confidential-token-association/encrypted-types

# The git ref of the encrypted-types repository that holds each npm version. The repository's tags do not
# follow the npm versions: npm 0.0.4 is the tag v0.4.0, whose package.json says 0.0.4 and whose
# EncryptedTypes.sol is byte-identical to the npm tarball's (it only adds Soldeer config files). A version
# missing here stops the test: add it after comparing the tag with the npm tarball.
encrypted_types_ref() {
  case "$1" in
    0.0.4) echo v0.4.0 ;;
    *) return 1 ;;
  esac
}

usage() {
  sed -n '2,/^set -euo pipefail$/p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//; $d'
}

fail() {
  echo "forge-consumer-test: $*" >&2
  exit 1
}

repo=""
commit=""
work_dir=""
keep=0
backfill=""
soldeer=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    -h | --help) usage; exit 0 ;;
    --work-dir) [[ $# -ge 2 ]] || fail "--work-dir needs a value"; work_dir="$2"; shift 2 ;;
    --backfill) [[ $# -ge 2 ]] || fail "--backfill needs a tag"; backfill="$2"; shift 2 ;;
    --keep) keep=1; shift ;;
    --soldeer) [[ $# -ge 2 ]] || fail "--soldeer needs a folder or a version"; soldeer="$2"; shift 2 ;;
    -*) fail "unknown option $1 (see --help)" ;;
    *)
      if [[ -z "$repo" ]]; then repo="$1"
      elif [[ -z "$commit" ]]; then commit="$1"
      else fail "unexpected argument $1 (see --help)"
      fi
      shift ;;
  esac
done
if [[ -n "$soldeer" ]]; then
  [[ -z "$repo" && -z "$commit" ]] || fail "--soldeer takes no <repo> <commit>"
  [[ -z "$backfill" ]] || fail "--soldeer and --backfill do not go together"
else
  [[ -n "$repo" && -n "$commit" ]] || fail "usage: $0 <repo> <commit> [--backfill TAG] [--work-dir DIR] [--keep]"
  [[ "$commit" =~ ^[0-9a-f]{40}$ ]] || fail "<commit> must be a full 40-character commit SHA, got '$commit'"
fi

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly STD_PATH=foundry/forge-fhevm-std

# --- the user-side versions, from what forge-fhevm-std is built with --------------------------------------
# From this checkout, or with --backfill from the tag: an old release was built with its own versions.
if [[ -n "$backfill" ]]; then
  git -C "$root" rev-parse -q --verify "refs/tags/$backfill^{commit}" > /dev/null \
    || fail "--backfill $backfill: no such tag in $root (git fetch --tags)"
  backfill_tree="$(git -C "$root" rev-parse -q --verify "refs/tags/$backfill:$STD_PATH/pkg")" \
    || fail "--backfill $backfill: the tag has no $STD_PATH/pkg"
  versions_from="tag $backfill"
else
  versions_from="$root"
fi
std_file() { # <file under foundry/forge-fhevm-std> → its content, from this checkout or from the tag
  if [[ -n "$backfill" ]]; then
    git -C "$root" show "refs/tags/$backfill:$STD_PATH/$1" || fail "no $STD_PATH/$1 in tag $backfill"
  else
    cat "$root/$STD_PATH/$1"
  fi
}
dev_dependency() { # <package name> → its range in devDependencies of foundry/forge-fhevm-std/package.json
  std_file package.json | node -e '
    const pkg = JSON.parse(require("fs").readFileSync(0, "utf8"));
    console.log(pkg.devDependencies?.[process.argv[1]] ?? "");
  ' "$1"
}
solidity_range="$(dev_dependency @fhevm/solidity)"
solidity_version="${solidity_range#[~^]}"
types_range="$(dev_dependency encrypted-types)"
forge_std_version="$(std_file foundry.toml | sed -n 's/^forge-std = "\([0-9.]*\)"$/\1/p')"
[[ -n "$solidity_range" ]] || fail "no @fhevm/solidity in $STD_PATH/package.json ($versions_from)"
[[ -n "$types_range" ]] || fail "no encrypted-types in $STD_PATH/package.json ($versions_from)"
[[ -n "$forge_std_version" ]] || fail "no forge-std version in $STD_PATH/foundry.toml ($versions_from)"
types_version="${types_range#[~^]}"
types_ref="$(encrypted_types_ref "$types_version")" \
  || fail "no git ref known for encrypted-types $types_version (from '$types_range'); add one to encrypted_types_ref"

# --- soldeer mode: where @fhevm-forge comes from ------------------------------------------------------------
soldeer_local=""
forge_version=""
if [[ -n "$soldeer" ]]; then
  if [[ -d "$soldeer" ]]; then
    soldeer_local="$(cd "$soldeer" && pwd -P)"
    [[ -f "$soldeer_local/package.json" ]] || fail "--soldeer $soldeer: no package.json (expected $STD_PATH/pkg)"
    forge_version="$(node -p 'require(process.argv[1]).version' "$soldeer_local/package.json")"
  elif [[ "$soldeer" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    forge_version="$soldeer"
  else
    fail "--soldeer $soldeer: neither a folder nor a version X.Y.Z"
  fi
fi

# --- a fresh, empty project -----------------------------------------------------------------------------
# Both paths are made absolute here, before the script moves into the project: a relative <repo> would
# otherwise stop being a directory and be taken for a GitHub name, and the trap would remove the wrong path.
#
# A consumer test runs outside every workspace: a project inside this checkout, or inside the local repo
# under test, could resolve an import from the files around it instead of from what it installed. So the
# project path, resolved to its real location, must be outside both, also for the default temporary folder
# (a TMPDIR inside the checkout would put it there).
real_path() { # <path that may not exist yet> → its absolute, symlink-free path; creates nothing
  # The part that exists is resolved by the shell (`..` and symlinks included). The part that does not
  # exist yet is kept as text, so a `..` in it would survive unresolved and fool the comparison below:
  # it is refused.
  local path="$1" rest=""
  while [[ ! -d "$path" ]]; do
    rest="/$(basename "$path")$rest"
    path="$(dirname "$path")"
  done
  [[ "$rest/" != *"/../"* ]] || fail "--work-dir $1: no '..' after a folder that does not exist yet"
  echo "$(cd "$path" && pwd -P)$rest"
}
refuse_inside() { # <project path> <root> <what the root is>
  [[ "$1/" != "$2/"* ]] || fail "the project $1 is inside $3 ($2): a consumer test runs outside every workspace"
}

local_repo=0
if [[ -d "$repo" ]]; then
  repo="$(cd "$repo" && pwd -P)"
  local_repo=1
fi
if [[ -z "$work_dir" ]]; then
  # The temporary folder exists from here on: remove it on any exit, including a refusal just below.
  # An explicit template: macOS mktemp ignores TMPDIR without one, Linux does not, and both must agree.
  cleanup_dir="$(cd "$(mktemp -d "${TMPDIR:-/tmp}/forge-consumer-test.XXXXXX")" && pwd -P)"
  trap 'rm -rf "$cleanup_dir"' EXIT
  work_dir="$cleanup_dir/project"
else
  [[ ! -e "$work_dir" ]] || fail "--work-dir $work_dir already exists"
  work_dir="$(real_path "$work_dir")"
  cleanup_dir="$work_dir"
fi
refuse_inside "$work_dir" "$(cd "$root" && pwd -P)" "this checkout"
if [[ "$local_repo" -eq 1 ]]; then
  refuse_inside "$work_dir" "$repo" "the repository under test"
fi
if [[ -n "$soldeer_local" ]]; then
  refuse_inside "$work_dir" "$soldeer_local" "the folder under test"
fi
# Nothing was created for --work-dir before the refusals above, so a refused path leaves nothing behind.
if [[ "$keep" -eq 0 ]]; then
  trap 'rm -rf "$cleanup_dir"' EXIT
else
  trap - EXIT
fi
mkdir -p "$(dirname "$work_dir")"

# Each `<!-- PREFIX<path> -->` marker of a Markdown file is followed by one fenced code block: that block is the
# file <path>, written in the current folder. A marker and its block may be indented (a numbered step): the
# indentation of the fence is removed from every line of the block. Prints the paths, in the file's order.
extract_blocks() { # <marker prefix> <markdown file>
  awk -v prefix="$1" '
    { match($0, /^[ \t]*/); indent = RLENGTH; text = substr($0, indent + 1) }
    index(text, prefix) == 1 {
      path = substr(text, length(prefix) + 1); sub(/ *-->$/, "", path); want = 1; next
    }
    want && text ~ /^```/ { inside = 1; want = 0; cut = indent; printf "" > path; print path; next }
    inside && text ~ /^```/ { inside = 0; close(path); next }
    inside { print substr($0, cut + 1) > path }
  ' "$2"
}

if [[ -n "$soldeer" ]]; then
installed_dir="dependencies/@fhevm-forge-$forge_version"
echo "==> project:  $work_dir"
echo "==> install:  @fhevm-forge $forge_version from ${soldeer_local:-Soldeer}, with the README's Soldeer setup"
forge init --empty --offline "$work_dir" > /dev/null
cd "$work_dir"

# --- the README that gives the setup: the local folder's, or the one in the zip Soldeer serves ------------
if [[ -n "$soldeer_local" ]]; then
  source_dir="$soldeer_local"
else
  url="$(curl -fsS "$SOLDEER_API?project_name=%40fhevm-forge&revision=$forge_version" | node -p '
    const r = JSON.parse(require("fs").readFileSync(0, "utf8"));
    (r.data ?? []).find((d) => d.version === process.argv[1] && !d.deleted)?.url ?? ""
  ' "$forge_version")" || fail "no answer from Soldeer for @fhevm-forge $forge_version"
  [[ -n "$url" ]] || fail "@fhevm-forge $forge_version is not on Soldeer"
  # Inside the project, so it goes with it; a hidden folder, which Forge neither compiles nor remaps.
  source_dir="$work_dir/.soldeer-zip"
  mkdir "$source_dir"
  curl -fsSL "$url" -o "$source_dir.zip"
  unzip -q "$source_dir.zip" -d "$source_dir"
  rm "$source_dir.zip"
fi
[[ -f "$source_dir/README.md" ]] || fail "$source_dir/README.md is missing"

# --- foundry.toml and remappings.txt, as the README writes them (they replace forge init's) ---------------
extracted="$(extract_blocks "$SOLDEER_MARKER_PREFIX" "$source_dir/README.md" | sort)"
[[ "$extracted" == "$(printf 'foundry.toml\nremappings.txt')" ]] \
  || fail "README Soldeer markers gave [$(echo "$extracted" | tr '\n' ' ')], expected [foundry.toml remappings.txt]"
for file in foundry.toml remappings.txt; do
  [[ -s "$file" ]] || fail "the README Soldeer block for $file is empty"
done
if [[ -n "$soldeer_local" ]]; then
  # The docs pages must show the same setup as the README they are published with.
  for page in installation.md quickstart.md tutorial/setup.md; do
    mkdir .page
    page_files="$(cd .page && extract_blocks "$SOLDEER_MARKER_PREFIX" "$root/$STD_PATH/docs/$page" | sort)"
    [[ "$page_files" == "$extracted" ]] \
      || fail "$page Soldeer markers gave [$(echo "$page_files" | tr '\n' ' ')], expected [foundry.toml remappings.txt]"
    for file in foundry.toml remappings.txt; do
      diff "$file" ".page/$file" \
        || fail "the $file of $page differs from the README's (< README, > $page)"
    done
    rm -rf .page
  done
fi
grep -qxF "\"@fhevm-forge\" = \"$forge_version\"" foundry.toml \
  || fail "the README's foundry.toml does not install @fhevm-forge $forge_version"

# --- forge soldeer install, as the user runs it ------------------------------------------------------------
if [[ -n "$soldeer_local" ]]; then
  # Not on Soldeer yet: install the other packages, then put the folder where Soldeer puts @fhevm-forge.
  grep -vxF "\"@fhevm-forge\" = \"$forge_version\"" foundry.toml > foundry.toml.tmp
  mv foundry.toml.tmp foundry.toml
  forge soldeer install < /dev/null
  [[ ! -e "$installed_dir" ]] || fail "$installed_dir exists before the copy"
  cp -R "$soldeer_local" "$installed_dir"
else
  forge soldeer install < /dev/null
  [[ -d "$installed_dir" ]] || fail "forge soldeer install did not put @fhevm-forge $forge_version in $installed_dir"
  diff -r "$installed_dir" "$source_dir" \
    || fail "the installed $installed_dir differs from the zip Soldeer serves for $forge_version"
fi

# --- guards: what compiles must be the installed copies ----------------------------------------------------
[[ ! -e node_modules ]] || fail "node_modules exists: nothing in this consumer test may come from npm"
[[ ! -e lib ]] || fail "lib/ exists: the Soldeer setup installs nothing with forge install"
remappings="$(forge remappings)"
for expected in "forge-std/=dependencies/forge-std-$forge_std_version/src/" "@fhevm/forge/=$installed_dir/src/" \
  "encrypted-types/=dependencies/@encrypted-types-$types_version/" "@fhevm/solidity/=dependencies/@fhevm-solidity-$solidity_version/"; do
  grep -qxF "$expected" <<< "$remappings" || fail "forge remappings lacks $expected:"$'\n'"$remappings"
done
[[ "$(grep -c '^encrypted-types/=' <<< "$remappings")" -eq 1 ]] \
  || fail "more than one encrypted-types/ remapping: two copies would make two incompatible euint* types"

else
installed_dir="lib/$ALIAS"
echo "==> project:  $work_dir"
echo "==> install:  $repo @ $commit"
[[ -z "$backfill" ]] || echo "==> backfill: release $backfill, no README quickstart; the tree must equal $backfill:$STD_PATH/pkg"
echo "==> user deps: forge-std v$forge_std_version, encrypted-types $types_version ($types_ref), @fhevm/solidity $solidity_version (Soldeer)"

forge init --empty --offline "$work_dir" > /dev/null
cd "$work_dir"

solidity_dir="dependencies/@fhevm-solidity-$solidity_version"

# --- the user's own dependencies (never @fhevm/forge) ----------------------------------------------------
forge install "foundry-rs/forge-std@v$forge_std_version"
forge install "$ENCRYPTED_TYPES_REPO@$types_ref"
installed_types="$(node -p "require('./lib/encrypted-types/package.json').version")"
[[ "$installed_types" == "$types_version" ]] \
  || fail "$ENCRYPTED_TYPES_REPO@$types_ref is version $installed_types, expected $types_version: fix encrypted_types_ref"

# --- the install under test (before Soldeer, see foundry.toml above) ------------------------------------
if [[ "$local_repo" -eq 1 ]]; then
  echo "==> local mode: emulating forge install with a git submodule"
  git -c protocol.file.allow=always submodule add -q "$repo" "lib/$ALIAS"
  git -C "lib/$ALIAS" checkout -q "$commit"
else
  forge install "$ALIAS=$repo@rev=$commit"
fi
[[ -d "lib/$ALIAS" ]] || fail "forge install did not put $ALIAS in lib/"
[[ "$(git -C "lib/$ALIAS" rev-parse HEAD)" == "$commit" ]] || fail "lib/$ALIAS is not at $commit"
if [[ -n "$backfill" ]]; then
  installed_tree="$(git -C "lib/$ALIAS" rev-parse "HEAD^{tree}")"
  [[ "$installed_tree" == "$backfill_tree" ]] \
    || fail "$commit has tree $installed_tree, but $backfill:$STD_PATH/pkg is $backfill_tree: it is not release $backfill"
fi

# --- foundry.toml (replaces forge init's) -----------------------------------------------------------------
# The user writes it before the installs; forge install changes only lib/, .gitmodules and foundry.lock, so
# writing it here, once the README is installed, gives the same project. libs = ["lib"]: forge install
# writes into the LAST folder of libs, and `forge soldeer install` appends "dependencies" to libs, so every
# forge install runs before Soldeer. The empty [dependencies] table keeps `forge soldeer install` from
# prompting without a terminal, and remappings_generate = false stops Soldeer from writing a mismatched
# `@fhevm-solidity-X.Y.Z/=` remappings.txt. Only `@fhevm/solidity/` is remapped explicitly: forge-std,
# encrypted-types, and @fhevm/forge are auto-detected from lib/.
if [[ -n "$backfill" ]]; then
  # The README of an old release has no consumer-test-forge marker: write the setup it documented.
  cat > foundry.toml <<EOF
[profile.default]
src = "src"
test = "test"
libs = ["lib"]
solc_version = "0.8.24"
evm_version = "cancun"
remappings = ["@fhevm/solidity/=$solidity_dir/"]

[dependencies]

[soldeer]
remappings_generate = false
EOF
else
  # The README section "Without npm: forge install" gives it, as the user copies it.
  extracted="$(extract_blocks "$FORGE_MARKER_PREFIX" "lib/$ALIAS/README.md")"
  [[ "$extracted" == foundry.toml ]] \
    || fail "README forge install markers gave [$(echo "$extracted" | tr '\n' ' ')], expected [foundry.toml]"
  [[ -s foundry.toml ]] || fail "the README forge install block for foundry.toml is empty"
  if cmp -s "lib/$ALIAS/README.md" "$root/$STD_PATH/pkg/README.md"; then
    # The installed README is this checkout's: its docs page must show the same foundry.toml.
    for page in installation.md; do
      mkdir .page
      page_files="$(cd .page && extract_blocks "$FORGE_MARKER_PREFIX" "$root/$STD_PATH/docs/$page")"
      [[ "$page_files" == foundry.toml ]] \
        || fail "$page forge install markers gave [$(echo "$page_files" | tr '\n' ' ')], expected [foundry.toml]"
      diff foundry.toml .page/foundry.toml \
        || fail "the foundry.toml of $page differs from the README's (< README, > $page)"
      rm -rf .page
    done
  else
    echo "==> docs:     the installed README is not this checkout's: docs pages not compared"
  fi
fi

# --- @fhevm/solidity from Soldeer, last ------------------------------------------------------------------
forge soldeer install "@fhevm-solidity~$solidity_version" < /dev/null
[[ -f "$solidity_dir/lib/FHE.sol" ]] || fail "$solidity_dir/lib/FHE.sol is missing after forge soldeer install"
# @fhevm/solidity's FHE.sol imports encrypted-types/EncryptedTypes.sol too, and Soldeer installs no
# dependency of its own: the auto-detected encrypted-types/ remapping, to lib/, serves both, so FHE.sol
# and this library share one EncryptedTypes.sol, which their euint* types need.

if [[ -n "$backfill" && ! -f "lib/$ALIAS/foundry.toml" ]]; then
  echo "@fhevm/forge/=lib/$ALIAS/src/" > remappings.txt
fi

# --- guards: what compiles must be the installed copy ----------------------------------------------------
[[ ! -e node_modules ]] || fail "node_modules exists: nothing in this consumer test may come from npm"
remappings="$(forge remappings)"
for expected in "forge-std/=lib/forge-std/src/" "@fhevm/forge/=lib/$ALIAS/src/" "encrypted-types/=lib/encrypted-types/" "@fhevm/solidity/=$solidity_dir/"; do
  grep -qxF "$expected" <<< "$remappings" || fail "forge remappings lacks $expected:"$'\n'"$remappings"
done
[[ "$(grep -c '^encrypted-types/=' <<< "$remappings")" -eq 1 ]] \
  || fail "more than one encrypted-types/ remapping: two copies would make two incompatible euint* types"
fi

# --- the README's HelloWorld -----------------------------------------------------------------------------
if [[ -n "$backfill" ]]; then
  echo "==> backfill: README quickstart skipped (the README of $backfill has no consumer-test markers)"
else
# Each `<!-- consumer-test: <path> -->` marker in the installed README is followed by one fenced code
# block: that block is the file <path>. Exactly two are expected.
readme="$installed_dir/README.md"
[[ -f "$readme" ]] || fail "$readme is missing"
extracted="$(awk -v prefix="$MARKER_PREFIX" '
  index($0, prefix) == 1 {
    path = substr($0, length(prefix) + 1); sub(/ *-->$/, "", path); want = 1; next
  }
  want && /^```/ { inside = 1; want = 0; printf "" > path; print path; next }
  inside && /^```/ { inside = 0; close(path); next }
  inside { print > path }
' "$readme")"
expected="$(printf 'src/Counter.sol\ntest/Counter.t.sol')"
[[ "$extracted" == "$expected" ]] \
  || fail "README markers gave [$(echo "$extracted" | tr '\n' ' ')], expected [src/Counter.sol test/Counter.t.sol]"
for file in src/Counter.sol test/Counter.t.sol; do
  [[ -s "$file" ]] || fail "the README block for $file is empty"
done

# --- run it ----------------------------------------------------------------------------------------------
# --match-test matches the signature, `test_increment()`, so the pattern anchors on the opening paren.
# A pattern that matches nothing makes forge print "No tests found" and exit 0: the count below catches it.
echo "==> forge test --match-test test_increment"
forge test --match-test '^test_increment\(' --json > test-result.json || {
  forge test --match-test '^test_increment\(' || true
  fail "the README quickstart failed against the installed commit"
}
node -e '
  const results = Object.values(require("./test-result.json")).flatMap((s) => Object.entries(s.test_results));
  const passed = results.filter(([, r]) => r.status === "Success").map(([n]) => n);
  if (results.length !== 1 || passed.length !== 1 || !passed[0].startsWith("test_increment(")) {
    console.error("expected exactly one passing test_increment, got", JSON.stringify(results.map(([n, r]) => [n, r.status])));
    process.exit(1);
  }
  console.log("[PASS] " + passed[0] + ": exactly 1 passed");
' || fail "the test run did not report exactly one passing test_increment"
fi

echo "==> forge build $installed_dir/src (every shipped file)"
forge build "$installed_dir/src" || fail "a file of $installed_dir/src does not compile with the documented dependencies"

if [[ -n "$soldeer" ]]; then
  echo "==> OK: @fhevm-forge $forge_version from ${soldeer_local:-Soldeer} installs with the README's Soldeer setup, runs the README quickstart, and compiles"
elif [[ -n "$backfill" ]]; then
  echo "==> OK: $repo @ $commit is release $backfill, installs, and compiles"
else
  echo "==> OK: $repo @ $commit installs, runs the README quickstart, and compiles"
fi
