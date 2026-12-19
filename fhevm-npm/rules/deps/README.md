# Dependencies

Dependency rules govern member-to-member `file:` links, declared usage, forbidden and pinned dependencies, workspace
root pins, dependency groups, and alphabetical ordering.

## The model

- **Member and consumer links**: workspace members link members by relative directory `file:` links, never `file:*.tgz`;
  outside consumers link workspace payloads by directory `file:` links (DEPSR-01).
- **Declared usage and isolation**: private development packages declare every imported package and invoked script
  binary; non-walking tools list hoisted `node_modules`; published payloads never import `…-dev` packages (DEPSR-02).
- **Forbidden and manifest-pinned dependencies** (DEPSD-02): forbidden packages require exact package exceptions;
  manifest pins hold verbatim across manifests and lockfiles (DEPSR-03).
- **Root pins and placement** (DEPSD-01): private packages repeat root specs verbatim, dev packages use
  `devDependencies` only, published floors equal exact root pins, and non-packages declare no dependencies (DEPSR-04).
- **Dependency groups and ordering** (DEPSD-03): per-group dependencies stay in members, siblings in a group share
  identical ranges, and dependency sections are alphabetically ordered (DEPSR-05).

## How-tos

- **Sync pinned dependencies** (DEPSH-01).

## Verify

- `DEPSR-01`–`DEPSR-05` carry open check gaps (`DEPSI-01`–`DEPSI-10`).
- `DEPSR-01.3` is not fully decided offline (`DEPSI-02`); `DEPSR-02.2` has no automated check (`DEPSI-03`); `DEPSR-02.3`
  returns a task-scoped prompt (`DEPSI-04`).
