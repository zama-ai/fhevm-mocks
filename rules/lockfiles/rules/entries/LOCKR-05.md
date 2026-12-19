---
id: LOCKR-05
tag: HOLD
group: Lockfiles
short: No downloaded node of a committed lockfile is a LOCKD-04 supply-chain guard refusal, and the `Makefile` and workflows give the same exemption list; run the configured guard check before pushing a lockfile change.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: LOCKD-01 committed lockfile, LOCKD-03 downloaded node, LOCKD-04 supply-chain guard refusal.

Scope: every LOCKD-01 committed lockfile under `{param:root}`, and the workflows of `{param:root}/.github/workflows/`
that set `npm-manifest.json#lockfiles.supplyChainGuard.exclusionsEnvVar`.

**LOCKR-05.1** No LOCKD-03 downloaded node of a committed lockfile is a LOCKD-04 supply-chain guard refusal, at the time
of the check, with the exemption list that LOCKR-05.2 keeps equal in the `Makefile` and the workflows.

**LOCKR-05.2** The default of `exclusionsEnvVar` in the `Makefile` target for `checkCommand` equals the value of every
workflow that sets it.

**LOCKR-05.3** Whoever changes a committed lockfile runs `checkCommand` from `npm-manifest.json#lockfiles.supplyChainGuard`
before pushing the change.

**LOCKR-05.4** No LOCKR-05.1 finding is fixed with `npm install <package>@<older>`: it adds a direct dependency.

Not LOCKR-05: which workflow jobs install the supply-chain guard, and its version.
