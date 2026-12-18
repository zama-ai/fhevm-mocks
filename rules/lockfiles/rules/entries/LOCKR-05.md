---
id: LOCKR-05
tag: HOLD
group: Lockfiles
short: No downloaded node of a committed lockfile is a safe-chain refusal, and the `Makefile` and the workflows give the same exemption list; run `make check-safechain` before pushing a lockfile change.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: LOCKD-01 committed lockfile, LOCKD-03 downloaded node, LOCKD-04 safe-chain refusal.

Scope: every LOCKD-01 committed lockfile under `{param:root}`, and the workflows of `{param:root}/.github/workflows/`
that set `SAFE_CHAIN_NPM_MINIMUM_PACKAGE_AGE_EXCLUSIONS`.

**LOCKR-05.1** No LOCKD-03 downloaded node of a committed lockfile is a LOCKD-04 safe-chain refusal, at the time of the
check, with the exemption list that LOCKR-05.2 keeps equal in the `Makefile` and the workflows.

**LOCKR-05.2** The default of `SAFE_CHAIN_NPM_MINIMUM_PACKAGE_AGE_EXCLUSIONS` in the `check-safechain` target of the
`Makefile` equals the value of every workflow that sets it.

**LOCKR-05.3** Whoever changes a committed lockfile runs `make check-safechain` before pushing the change.

**LOCKR-05.4** No LOCKR-05.1 finding is fixed with `npm install <package>@<older>`: it adds a direct dependency.

Not LOCKR-05: which workflow jobs install safe-chain, and its version.
