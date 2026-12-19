---
id: VENDD-04
tag: STABLE
group: Vendoring
name: Folder digest
aliases:
  - content digest
short: The `sha256-` hash of every file of a folder, path and content; a pinned copy records one (VENDR-01.3) and implies one.
---

## Definition

The folder digest of a folder is `sha256-` followed by the base64 SHA-256 of all its files in sorted path order: for
each, its path from the folder, a NUL byte, and the SHA-256 of its content read with CRLF as LF. A folder with no file,
or with a symbolic link, has none.

The recorded digest of a VENDD-03 pinned copy is its `source.digest`. Its implied digest is the folder digest of its
expected content.

## Test

`./fhevm-npm-cli list-vendored --pins` says whether each pinned copy on disk has its recorded digest: `digest
matches`, `differs` or `missing`. `./fhevm-npm-cli -vv sync vendored --check` prints the folder digest of each pinned
copy on disk; `./fhevm-npm-cli sync vendored --digest` downloads each pinned tree and prints its implied digest.
