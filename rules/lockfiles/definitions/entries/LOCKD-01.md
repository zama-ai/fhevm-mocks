---
id: LOCKD-01
tag: STABLE
group: Lockfiles
name: Committed lockfile
short: A `package-lock.json` under the workspace root that git tracks, or would track; never a `soldeer.lock` or a `Cargo.lock`.
---

## Definition

A committed lockfile is a file named `package-lock.json` under the TOPOD-01 workspace root
that git tracks, or would track because git does not ignore it: "committed" does not require a commit. Its holder is
the folder that holds it: npm installs from it when `npm install` or `npm ci` runs in that folder and the folder is no
TOPOD-05 member. A lockfile of another tool, such as `soldeer.lock` or `Cargo.lock`, is none, though `path-status`
calls it a lockfile.

## Test

`./fhevm-npm-cli list-lockfiles --root <workspace root>` prints one line for each: the file, the folder that holds
it, the kind of its manifest entry (`no entry` when no key names the folder), and `consumer` for a LOCKD-02 consumer
lockfile.

## Examples

- ✅ `hardhat/v3/package-lock.json`: the lockfile of a TOPOD-04 installation root.
- ✅ `fhevm-npm/package-lock.json` and `foundry/forge-fhevm-std/docs-site/package-lock.json`: no key of the workspace
  manifest names their folder, and they are committed lockfiles all the same.
- ❌ `hardhat/v2/e2e/soldeer.lock`: Soldeer's.
- ❌ `old-package-lock.json`: its name only ends in `package-lock.json`.
- ❌ A `package-lock.json` inside a `node_modules` folder: git ignores it.
