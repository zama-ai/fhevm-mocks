---
id: LOCKD-02
tag: STABLE
group: Lockfiles
name: Consumer lockfile
short: The `package-lock.json` of a registered consumer that is no member; a registered consumer is a manifest entry that some `consumerTests` lists, whatever its kind.
---

## Definition

A registered consumer is an entry of the TOPOD-03 workspace manifest that some entry's
`npm-manifest.json#packages.<key>.consumerTests.cjs` or `.esm` lists, whatever its kind: one line of
`./fhevm-npm-cli test-consumer --list`.

A consumer lockfile is the LOCKD-01 committed lockfile `package-lock.json` of a registered consumer that is no TOPOD-05
member. `test-consumer` installs from it with `npm ci`; who may write it: LOCKR-01.3.

## Test

`./fhevm-npm-cli list-lockfiles --root <workspace root>` prints `consumer` at the end of its line.

## Examples

- ✅ `hardhat/v3/plugin/test-consumer/esm/package-lock.json`.
- ❌ `./hardhat/v3/fhevm-hardhat-template/pkg`: a registered consumer, but a member; `test-consumer --list` prints
  `lock: fresh (workspace member)`, and it holds no lockfile (LOCKR-01.2).
- ❌ `./hardhat/v3/e2e`: a TOPOD-10 internal consumer that no `consumerTests` lists.
