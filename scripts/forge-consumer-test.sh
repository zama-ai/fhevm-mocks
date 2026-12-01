#!/usr/bin/env bash
#
# Proves that one commit of the ready-to-mirror branch (forge-X.Y.x) works for a Foundry user who installs
# it with `forge install`: a fresh project installs it, runs the README quickstart against it, and compiles
# every file it ships.
#
# WHY THIS EXISTS. `forge install` only clones a repository into lib/. It runs nothing, compiles nothing
# and creates no example, and Forge compiles only the files a project imports. So a clean install proves
# nothing on its own: this script plays the user, with the README's own HelloWorld (the Counter contract
# and its test), and then builds the whole installed src/ so an import outside the quickstart is caught too.
#
# WHAT IT GUARDS AGAINST PASSING BY ACCIDENT. The project starts empty (no template Counter that could
# pass instead), nothing comes from npm (no node_modules, so no npm copy of @fhevm/forge can be what
# compiles), the remapping must point at lib/, both README blocks must be found and non-empty, and the test
# run must report exactly one passing test_increment.
#
# Usage: ./scripts/forge-consumer-test.sh <repo> <commit> [--work-dir DIR] [--keep]
#
#   <repo>          `owner/name` on GitHub, installed with `forge install … @rev=<commit>` — what CI does.
#                   A local directory instead emulates forge install with a git submodule at <commit>,
#                   for testing a branch that has not been pushed. forge install itself can't read a path.
#   <commit>        full commit SHA of the ready-to-mirror branch. Never a branch name: a ref with a `/`
#                   is misparsed by forge install, and a branch moves while the test runs.
#   --work-dir DIR  build the project in DIR, which must not exist (default: a new temporary directory).
#                   It must be outside this checkout and outside a local <repo>: a consumer test runs
#                   outside every workspace.
#   --keep          keep the project afterwards, to look at it.
#   -h, --help      print this header and exit.
#
# The user-side dependencies are installed with Foundry's own tools only, never npm, at the versions
# forge-fhevm-std is built with:
# - forge-std, at the version in foundry/forge-fhevm-std/foundry.toml, with `forge install` into lib/;
# - encrypted-types, at the floor of its range in foundry/forge-fhevm-std/package.json, with `forge install`
#   from its git repository (see encrypted_types_ref for which git ref holds which npm version);
# - @fhevm/solidity, at the floor of its range in that package.json, with `forge soldeer install` of the
#   Soldeer package @fhevm-solidity into dependencies/. Its lib/ and config/ are identical to the npm
#   package's (checked for 0.13.4).
#
# Example:
#   ./scripts/forge-consumer-test.sh zama-ai/fhevm-mocks "$(git ls-remote origin refs/heads/forge-0.14.x | cut -f1)"
#
set -euo pipefail

readonly ALIAS=fhevm-forge
readonly MARKER_PREFIX='<!-- consumer-test: '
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
while [[ $# -gt 0 ]]; do
  case "$1" in
    -h | --help) usage; exit 0 ;;
    --work-dir) [[ $# -ge 2 ]] || fail "--work-dir needs a value"; work_dir="$2"; shift 2 ;;
    --keep) keep=1; shift ;;
    -*) fail "unknown option $1 (see --help)" ;;
    *)
      if [[ -z "$repo" ]]; then repo="$1"
      elif [[ -z "$commit" ]]; then commit="$1"
      else fail "unexpected argument $1 (see --help)"
      fi
      shift ;;
  esac
done
[[ -n "$repo" && -n "$commit" ]] || fail "usage: $0 <repo> <commit> [--work-dir DIR] [--keep]"
[[ "$commit" =~ ^[0-9a-f]{40}$ ]] || fail "<commit> must be a full 40-character commit SHA, got '$commit'"

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
std_dir="$root/foundry/forge-fhevm-std"

# --- the user-side versions, from what forge-fhevm-std is built with --------------------------------------
solidity_range="$(node -p "require('$std_dir/package.json').devDependencies['@fhevm/solidity'] ?? ''")"
solidity_version="${solidity_range#[~^]}"
types_range="$(node -p "require('$std_dir/package.json').devDependencies['encrypted-types'] ?? ''")"
forge_std_version="$(sed -n 's/^forge-std = "\([0-9.]*\)"$/\1/p' "$std_dir/foundry.toml")"
[[ -n "$solidity_range" ]] || fail "no @fhevm/solidity in $std_dir/package.json"
[[ -n "$types_range" ]] || fail "no encrypted-types in $std_dir/package.json"
[[ -n "$forge_std_version" ]] || fail "no forge-std version in $std_dir/foundry.toml"
types_version="${types_range#[~^]}"
types_ref="$(encrypted_types_ref "$types_version")" \
  || fail "no git ref known for encrypted-types $types_version (from '$types_range'); add one to encrypted_types_ref"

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
# Nothing was created for --work-dir before the refusals above, so a refused path leaves nothing behind.
if [[ "$keep" -eq 0 ]]; then
  trap 'rm -rf "$cleanup_dir"' EXIT
else
  trap - EXIT
fi
mkdir -p "$(dirname "$work_dir")"

echo "==> project:  $work_dir"
echo "==> install:  $repo @ $commit"
echo "==> user deps: forge-std v$forge_std_version, encrypted-types $types_version ($types_ref), @fhevm/solidity $solidity_version (Soldeer)"

forge init --empty --offline "$work_dir" > /dev/null
cd "$work_dir"

# The README's foundry.toml says libs = []: that is for npm installs. libs = ["lib"]: forge install writes
# into the LAST folder of libs, and `forge soldeer install` appends "dependencies" to libs. So every
# forge install runs before Soldeer, and the install under test is checked to be in lib/ afterwards.
# remappings.txt below names every path, so forge finds the Soldeer package in dependencies/ either way.
# The empty [dependencies] table keeps `forge soldeer install` from asking where to keep its
# configuration, a question it cannot ask without a terminal. Soldeer writes no remappings.
cat > foundry.toml <<'EOF'
[profile.default]
src = "src"
test = "test"
libs = ["lib"]
solc_version = "0.8.24"
evm_version = "cancun"

[dependencies]

[soldeer]
remappings_generate = false
EOF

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

# --- @fhevm/solidity from Soldeer, last ------------------------------------------------------------------
forge soldeer install "@fhevm-solidity~$solidity_version" < /dev/null
solidity_dir="dependencies/@fhevm-solidity-$solidity_version"
[[ -f "$solidity_dir/lib/FHE.sol" ]] || fail "$solidity_dir/lib/FHE.sol is missing after forge soldeer install"
# @fhevm/solidity's FHE.sol imports encrypted-types/EncryptedTypes.sol too, and Soldeer installs no
# dependency of its own: the one encrypted-types/ remapping, to lib/, serves both, so FHE.sol and this
# library share one EncryptedTypes.sol, which their euint* types need.

# Written here, not copied from the README: the README's remappings point into node_modules.
cat > remappings.txt <<EOF
forge-std/=lib/forge-std/src/
encrypted-types/=lib/encrypted-types/
@fhevm/solidity/=$solidity_dir/
@fhevm/forge/=lib/$ALIAS/src/
EOF

# --- guards: what compiles must be the installed copy ----------------------------------------------------
[[ ! -e node_modules ]] || fail "node_modules exists: nothing in this consumer test may come from npm"
remappings="$(forge remappings)"
for expected in "@fhevm/forge/=lib/$ALIAS/src/" "encrypted-types/=lib/encrypted-types/" "@fhevm/solidity/=$solidity_dir/"; do
  grep -qxF "$expected" <<< "$remappings" || fail "forge remappings lacks $expected:"$'\n'"$remappings"
done
[[ "$(grep -c '^encrypted-types/=' <<< "$remappings")" -eq 1 ]] \
  || fail "more than one encrypted-types/ remapping: two copies would make two incompatible euint* types"

# --- the README's HelloWorld -----------------------------------------------------------------------------
# Each `<!-- consumer-test: <path> -->` marker in the installed README is followed by one fenced code
# block: that block is the file <path>. Exactly two are expected.
readme="lib/$ALIAS/README.md"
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

echo "==> forge build lib/$ALIAS/src (every shipped file)"
forge build "lib/$ALIAS/src" || fail "a file of lib/$ALIAS/src does not compile with the documented dependencies"

echo "==> OK: $repo @ $commit installs, runs the README quickstart, and compiles"
