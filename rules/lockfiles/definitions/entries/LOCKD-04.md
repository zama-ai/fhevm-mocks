---
id: LOCKD-04
tag: EVOLVING
group: Lockfiles
name: Supply-chain guard refusal
short: 'A package version that `npm-manifest.json#lockfiles.supplyChainGuard` refuses to install: on its malware list, or published more recently than `minAgeHours` unless `exclusionsEnvVar` lists the package.'
---

## Definition

The supply-chain guard configured in `npm-manifest.json#lockfiles.supplyChainGuard` (`tool`, `minAgeHours`,
`malwareListUrl`, `exclusionsEnvVar`, `checkCommand`) guards `npm ci` in CI workflows. A refusal is a package version,
as LOCKD-03 reads it from a downloaded node, that the guard refuses to install:

- one that `malwareListUrl` names; or
- one that registry.npmjs.org records as published less than `minAgeHours` ago, unless the comma-separated environment
  variable named by `exclusionsEnvVar` lists the package. The list exempts from the age only, never from the malware
  list.

## Test

Running `checkCommand` from `npm-manifest.json#lockfiles.supplyChainGuard` prints one line for each refusal, cause, and
lockfile among the LOCKD-01 committed lockfiles that it reads, with the exemption list of LOCKR-05.1.

## What can change

A new safe-chain version can change its default minimum age, or the format of the malware list; a workflow can set
another minimum age.
