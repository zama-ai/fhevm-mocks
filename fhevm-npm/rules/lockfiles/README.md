# Lockfiles

Lockfiles are the committed `package-lock.json` files of the workspace and the `node_modules` trees installed from
them. Read this page before you add, delete, edit, or regenerate a `package-lock.json`, run `npm install`, or change
an install target in the `Makefile`. Each ID below is one entry: `./fhevm-npm-cli reg <ID>` prints it.

## The model

- **Committed lockfile** (LOCKD-01): a `package-lock.json` under the workspace root that git tracks or would track
  (never `soldeer.lock` or `Cargo.lock`). Among manifest entries, exactly installation roots, `standalone` entries, and
  non-member registered consumers hold one (LOCKR-01).
- **Consumer lockfile** (LOCKD-02): the `package-lock.json` of a non-member registered consumer. `npm install` never
  writes it (LOCKR-01.3); every workspace published package in it resolves by `file:` to its declared folder, never to
  a registry (LOCKR-03).
- **Downloaded node** (LOCKD-03): a lockfile node whose `resolved` is an `http:` or `https:` URL. Every committed
  lockfile is valid JSON with a `packages` map, has no `"extraneous": true` node, and resolves every downloaded node
  from `https://registry.npmjs.org/` (LOCKR-02).
- **Installed tree** (LOCKR-04): after an install, `node_modules` holds every node of its committed lockfile that fits
  this platform, and every `Makefile` install target checks it.
- **Safe-chain refusal** (LOCKD-04): a package version on Aikido's malware list or younger than the minimum age
  (unless exempted). No downloaded node is a refusal, and the `Makefile` and workflows share one exemption list
  (LOCKR-05).

## How-tos

- **Create a missing lockfile** (LOCKH-01): when an installation root, standalone project, or registered consumer has
  no committed lockfile.
- **Delete an unwanted lockfile** (LOCKH-02): when an entry that needs no lockfile has one in its folder.
- **Restore and regenerate a consumer lockfile** (LOCKH-03): when `npm install` or a hand edit wrote a consumer
  lockfile.
- **Rebuild a broken or extraneous lockfile** (LOCKH-04): when a committed lockfile holds an extraneous node or is not
  valid JSON with a `packages` object.
- **Fix a non-npmjs registry host** (LOCKH-05): when a downloaded node's `resolved` names a host other than
  `registry.npmjs.org`.
- **Rebuild a consumer lockfile with a wrong payload path** (LOCKH-06): when a consumer lockfile resolves a published
  package to the wrong folder.
- **Reinstall missing platform nodes** (LOCKH-07): when a node that fits this platform has no `package.json` on disk.
- **Handle a safe-chain refusal** (LOCKH-09): when safe-chain refuses a locked version (report malware; relock a
  too-young version or wait).

## Look up

The data changes: read it from the CLI, never from memory.

- `./fhevm-npm-cli list-lockfiles`: every committed lockfile, its holder, its holder's kind, and `consumer` for a
  consumer lockfile.
- `./fhevm-npm-cli list-lockfiles --downloaded <lockfile>`: each downloaded node of `<lockfile>` (`key`,
  `package@version`, `resolved`).
- `./fhevm-npm-cli path-status <path>`: whether a lockfile is editable (`exit 1` on a consumer lockfile; note
  LOCKI-02).
- `./fhevm-npm-cli reg --list LOCK`: the IDs of the definitions, rules, and how-tos; `reg --list LOCKI`: the issues.
- `./fhevm-npm-cli reg <ID>`: one entry.

## Where to work

- Never run `npm install` to write a consumer lockfile (LOCKR-01.3); use the regeneration command in LOCKH-03.
- Never run `npm install <package>@<older>` to work around a safe-chain refusal: it adds a direct dependency
  (LOCKH-09).

## Verify

- `./fhevm-npm-cli check --rule LOCKR-<NN> --root . --json` for each rule.
- LOCKR-01 to LOCKR-04 run offline. LOCKR-05 reads the network (registry publish times and Aikido's malware list);
  without network access it exits 2 (`undecided`).
- LOCKR-01, LOCKR-02, LOCKR-03, and LOCKR-04 have open detection holes listed in their `issues` (including LOCKI-04,
  LOCKI-08 to LOCKI-14, LOCKI-16, and LOCKI-21); LOCKR-01.3, LOCKR-05.3, and LOCKR-05.4 emit `"prompt"` items.
