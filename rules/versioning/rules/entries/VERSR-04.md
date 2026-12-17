---
id: VERSR-04
tag: HOLD
group: Versioning
short: A central version is never below the highest release of its package on the same `X.Y` line.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: VERSD-01 central version, VERSD-04 release.

Scope: each published package with a central version, as `./fhevm-npm-cli version list --root {param:root}` lists
them, except the packages of a previous generation (`generations.<family>.previous.path`); and the releases whose
tag `HEAD` reaches.

**VERSR-04.1** A central version is never below the highest release of its package whose `X.Y` is the central
version's, in SemVer precedence. Equal is allowed.

To fix a finding: raise the central version to at least that release in `versions.json`, then run
`./fhevm-npm-cli version apply`. It refuses to apply a central version below a release (planned); `--allow-downgrade`
does not lift that refusal.

## Check

Script: `./fhevm-npm-cli check --rule VERSR-04 --root {param:root}` (planned), run where the tags are fetched. Each
line is one finding, under the sub-rule ID it starts with. Exit 0: VERSR-04 holds, said per package with no release
on its line. Exit 1: findings. Exit 2: not decided, when the clone is shallow or holds no `v*` tag. Level: TypeScript
(git).

Until it exists: `rules/versioning/checks/VERSR-04.sh {param:root}`, run from the validator's repository. It decides VERSR-04.1 from the tags reachable from `HEAD`.

Agent:

> In `{param:root}`: if `git rev-parse --is-shallow-repository` prints `true` or `git tag -l 'v*'` prints nothing,
> report "VERSR-04 not decided" and stop. For each key `./fhevm-npm-cli version list --root {param:root}` prints
> outside a `previous.path` folder, with `central` `X.Y.…`: for each tag of `git tag --merged HEAD -l 'vX.Y.*'` with
> no `-`, read the `version` of `git show <tag>:$(git rev-parse --show-prefix)<key without ./>/package.json`; the tag
> is a release when it equals the tag without `v`. Report the key when its `central` is below the highest release,
> a prerelease counting below its own release (`X.Y.Z-0` < `X.Y.Z`), with both. Nothing found: "VERSR-04 holds".
