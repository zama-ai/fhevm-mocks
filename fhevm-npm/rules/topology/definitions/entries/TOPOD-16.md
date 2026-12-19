---
id: TOPOD-16
tag: STABLE
group: Workspace
name: Path field
short: A field of the workspace manifest whose value, or whose keys, name a file or a folder.
issues:
  - TOPOI-20
---

## Definition

A path field is a field of the TOPOD-03 workspace manifest whose value, or whose keys, name a file or a folder. Each
takes a TOPOD-17 path pattern (TOPOR-02.2).

## Test

No command prints which fields are path fields (TOPOI-20).

## Examples

- ✅ The keys of `packages`, `memberOf` and `publishedRelPath`.
- ❌ `vendored[].rewrites[].from` and `vendored[].rewrites[].to`: import strings, not path fields.
