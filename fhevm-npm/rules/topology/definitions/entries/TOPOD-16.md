---
id: TOPOD-16
tag: STABLE
group: Workspace
name: Path field
short: A field of the workspace manifest whose value, or whose keys, name a file or a folder.
---

## Definition

A path field is a field of the TOPOD-03 workspace manifest whose value, or whose keys, name a file or a folder. Each
takes a TOPOD-17 path pattern (TOPOR-02.2).

## Test

Run `./fhevm-npm-cli list-path-fields`: every line ending in a path pattern (`packageKey`, `prefixedRelativePath`,
`unprefixedRelativePath`, or `filename`) is a path field; every line ending in `not a path` is not.

## Examples

- ✅ The keys of `packages`, `memberOf` and `publishedRelPath`.
- ❌ `vendored[].rewrites[].from` and `vendored[].rewrites[].to`: import strings, not path fields.
