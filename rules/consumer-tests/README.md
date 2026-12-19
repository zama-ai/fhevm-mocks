# Consumer tests

Consumer tests prove published payloads by installing and resolving them physically and in isolation inside registered
consumers.

## The model

- **Registered consumer** (CONSD-01): declared in `npm-manifest.json#consumerTests` per exposed module format, with
  `test:consumer` on the payload's dev owner (CONSR-01).
- **Isolated consumer run** (CONSD-02): fresh directory outside the workspace, `--install-links`, physical non-symlink
  install, release sets together (CONSR-02).
- **Declaration probe** (CONSD-03): package-name resolution and `nodenext` declaration tracing in `test-consumer`,
  plus Hardhat v2's `node10` declaration trace (CONSR-03).
- **Shared-state concurrency**: consumer tests sharing external state run serially (CONSR-04).

## How-tos

- **Run isolated consumer tests** (CONSH-01).
- **Regenerate an isolated consumer lockfile** (CONSH-02).

## Look up

- `./fhevm-npm-cli test-consumer --list`: every registered consumer and the payloads it tests.

## Verify

- CONSR-02.1, CONSR-02.2, CONSR-03.1, and CONSR-03.2 are runtime invariants exercised by CONSH-01.
