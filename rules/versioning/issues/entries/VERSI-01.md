---
id: VERSI-01
tag: TODO
group: Code
title: A leading zero in a prerelease identifier passes
short: The schema of versions.json and semver.ts accept 1.0.0-01.
---

## Gap

The pattern of `fhevm-npm/schemas/versions.schema.json` (`packages.additionalProperties.pattern`) and `CANONICAL`
(`fhevm-npm/base/semver.ts:14`) take `[0-9A-Za-z-]+` as a prerelease identifier, so `1.0.0-01` passes `version check`.
This is I-91 of the shared issues book.

## Fix

A test with `1.0.0-01` fails first. Then the schema pattern rejects a leading zero in a numeric identifier, its
`$comment` citing VERSR-01.1; `CANONICAL` takes the same shape; `loadVersions` validates the file with Ajv and refuses
it for every reader (exit 2); `check --rule VERSR-01` reports the pattern error under VERSR-01.1 (exit 1).

Affects VERSR-01.1.
