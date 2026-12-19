---
id: LOCKD-03
tag: STABLE
group: Lockfiles
name: Downloaded node
short: 'A node of a committed lockfile whose `resolved` is an `http:` or `https:` URL; a link, a path, a `file:` or a `git+` node, or one with no `resolved`, is none; also defines the package and version of any node.'
---

## Definition

A downloaded node is an element of the `packages` map of a LOCKD-01 committed lockfile whose `resolved` starts with
`http://` or `https://`, case aside: npm downloads it from that URL. A node with `link: true`, with no `resolved`, or
whose `resolved` is a path, a `file:` URL or a `git+` URL, is none.

The package of any node of `packages`, downloaded or not, is its `name` field when it has one (an alias, such as
`node_modules/@fhevm/sdk-prev1` for `@fhevm/sdk`), else the part of its key after the last `node_modules/`; its
version is its `version`.

## Test

`./fhevm-npm-cli list-lockfiles --root <workspace root> --downloaded <lockfile>` prints one line for each: the node
key, `package@version`, and its `resolved`.

## Examples

- ✅ `node_modules/ajv` of `fhevm-npm/package-lock.json`, resolved to `https://registry.npmjs.org/ajv/-/ajv-….tgz`.
- ❌ `node_modules/@fhevm/host-contracts-cleartext` of a LOCKD-02 consumer lockfile, resolved to `file:…`.
- ❌ `node_modules/forge-std` of `foundry/forge-fhevm-std/test-consumer/esm/package-lock.json`: a `git+` URL.
