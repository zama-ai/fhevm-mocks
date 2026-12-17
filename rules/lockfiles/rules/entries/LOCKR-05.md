---
id: LOCKR-05
tag: GAP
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

Not LOCKR-05: which workflow jobs install safe-chain, and its version.

To fix LOCKR-05.1: a version on the malware list, move off it now. A version too young: wait until the time the
finding gives. In an installation root's lockfile you may instead delete the node's entry and run
`npm install --package-lock-only --before=<cutoff>` in the root, `<cutoff>` the time 48 hours ago: npm locks that node
again at the newest version its range admits before the cutoff and moves nothing else; when no such version exists, it
fails with `ETARGET`, and you wait. Never `npm install <package>@<older>`: it adds a direct dependency. A consumer
lockfile has no such fix: wait. `make update-dependencies` never lowers a version already locked: it fixes no
LOCKR-05.1 finding.

## Check

Script: `./fhevm-npm-cli check --rule LOCKR-05 --root {param:root}`. Each line is one finding, under the sub-rule ID it
starts with. Exit 0: LOCKR-05 holds. Exit 1: findings. Exit 2: not decided: a version with no publish time, a node
downloaded from another host than npmjs.com, a malware list it cannot read, or git unable to list the committed
lockfiles. It decides .1 with the `Makefile` default exemption list, and .2, which
`./fhevm-npm-cli check safechain-exclusions --root {param:root}` also prints. It reads the network and the clock, so no
`make check` or CI target runs it: run it by hand. No tool can decide .3. Level: TypeScript (the network).

Agent:

> LOCKR-05.3: in a change to a committed lockfile, ask whether `make check-safechain` ran on it before the push;
> report "not decided" when no one can say.
