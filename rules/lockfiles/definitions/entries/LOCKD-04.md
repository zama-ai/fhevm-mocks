---
id: LOCKD-04
tag: EVOLVING
group: Lockfiles
name: safe-chain refusal
short: "A package version that safe-chain refuses to install: on Aikido's malware list, or published less than 48 hours ago unless `SAFE_CHAIN_NPM_MINIMUM_PACKAGE_AGE_EXCLUSIONS` lists the package."
---

## Definition

safe-chain is Aikido's guard on npm, which the workflows install before `npm ci`. A safe-chain refusal is a package
version, as LOCKD-03 reads it from a downloaded node, that safe-chain refuses to install:

- one that Aikido's malware list (`https://malware-list.aikido.dev/malware_predictions.json`) names; or
- one that registry.npmjs.org records as published less than 48 hours ago, safe-chain's minimum package age, unless
  the environment variable `SAFE_CHAIN_NPM_MINIMUM_PACKAGE_AGE_EXCLUSIONS`, a comma-separated list of package names,
  lists the package. The list exempts from the age only, never from the malware list.

The workflows give safe-chain no other minimum age.

## Test

`./fhevm-npm-cli check safechain` (`make check-safechain`) prints one line for each refusal, cause and lockfile among
the LOCKD-01 committed lockfiles that it reads, with the exemption list of LOCKR-05.1.

## What can change

A new safe-chain version can change its default minimum age, or the format of the malware list; a workflow can set
another minimum age.
