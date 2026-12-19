# Payload contents

Payload contents govern what an npm-distributed payload ships, its public `exports`, its packaging linters, and its
shipped tarball.

## The model

- **Payload whitelist** (PAYLD-01): `files`, license, and `README.md` of every published payload (PAYLR-01).
- **Public surface** (`exports`): required and minimal on npm-distributed payloads; forbidden on internal consumers
  and Git-only packages (PAYLR-02).
- **Packaging linter gate** (PAYLD-02): `check:publint` wired under `check`, and `pack:tarball` kept out of `compile`
  (PAYLR-03).
- **Shipped tarball** (PAYLD-03): tarball contents, registry/audit gates, and `publish pack` / `publish order`
  discipline (PAYLR-04).

## How-tos

- **Update a payload `files` whitelist** (PAYLH-01).
- **Pack a payload tarball** (PAYLH-02).

## Look up

- `./fhevm-npm-cli check published-files -vv`: inspected npm-distributed payloads and their whitelists.
- `./fhevm-npm-cli publish render <payload>`: rendered `package.json` and packed file list for `<payload>` (manifest
  key `./…`).
- `./fhevm-npm-cli publish order`: topological publish order for npm-distributed payloads.

## Verify

- PAYLR-04 needs built tarballs for `.1` (`PAYLH-02`) and network access for `.2`.
