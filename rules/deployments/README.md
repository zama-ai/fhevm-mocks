# Deployments

Deployments are the archived on-chain records of deploys, upgrades, hotfixes, and aborted attempts under
`deployments/`.

## The model

- **Deployment stack** (DEPLD-01): `deployments/<chain>/<stack>/`, holding contiguous numbered events from `00-deploy`
  and any `aborted/` attempts (DEPLR-01).
- **Event record** (DEPLD-02): one finalized on-chain event folder, checked for completeness, identity, and chain
  dating (DEPLR-02) and linked in monotonic sequence by `manifest.previous` (DEPLR-03).
- **Aborted attempt** (DEPLD-03): an unfinished attempt under `aborted/`, outside the event sequence, checked for
  completeness and chain dating (DEPLR-02) and linked to the event it started from (DEPLR-03).
- **Legacy flat record & immutability** (DEPLD-04): landed records never change against the base ref; a legacy flat
  record may relocate once as a pure byte-for-byte move; never run a tool inside or hand-write a record (DEPLR-04).

## Look up

- `./fhevm-npm-cli check deployments -vv`: every checked stack, event record, and aborted attempt on disk.

## Verify

- DEPLR-04 needs `--base-ref <ref>` and full git history to compare against the merge base.
