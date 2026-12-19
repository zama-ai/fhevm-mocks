---
id: PAYLD-01
tag: STABLE
group: Payload contents
name: Payload whitelist
aliases: []
short: The `files` array of an npm-distributed payload's `package.json`, listing what ships and any `!` patterns for deliberately unpublished files.
---

## Definition

The payload whitelist is the `files` array in the `package.json` of a DISTD-04 npm-distributed payload. Entries
without `!` select files to ship; entries starting with `!` declare repository-visible files (tracked by git, or
untracked and not gitignored) deliberately kept out of the tarball.

## Test

`./fhevm-npm-cli check published-files -vv` lists each npm-distributed payload whose whitelist it inspects.
