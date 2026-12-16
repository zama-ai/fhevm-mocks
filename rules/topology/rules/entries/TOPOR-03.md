---
id: TOPOR-03
tag: GAP
group: Packages
short: Each installation root lists exactly its members by explicit path; the kind decides membership, a published name has one member, and a member lives in its root's folder.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - TOPOI-07
  - TOPOI-08
  - TOPOI-09
---

## Rule

Terms: TOPOD-03 workspace manifest, TOPOD-04 installation root, TOPOD-05 member, TOPOD-06, TOPOD-08 to TOPOD-13 package
kinds.

Scope: the `package.json` of every entry of the workspace manifest's `packages`, as
`./fhevm-npm-cli list-packages --root {param:root}` lists the entries, each with its kind.

**TOPOR-03.1** No `workspaces` entry, in any package, contains `*`, `?`, `[`, `]`, `{` or `}`. In an installation root,
replace it with the paths TOPOR-03.2 expects; in another package, delete the `workspaces` field.

**TOPOR-03.2** The `workspaces` array of each installation root equals, as a set, the keys of its members, each written
relative to the root without a leading `./`. Example: member `./hardhat/v2/plugin/pkg` of root `./hardhat/v2` is
`plugin/pkg`.

**TOPOR-03.3** The kind decides membership: `dev`, `shared-helper` and `internal-consumer` are members; `standalone`,
`non-package` and `workspace-root` are not; `published` may be either. A `standalone` entry listed in a root's
`workspaces` breaks TOPOR-03.3, not TOPOR-03.2.

**TOPOR-03.4** At most one `published` member has a given `name`, read from its `package.json`, across all installation
roots. Which generation's payload is the member: NR-25.

**TOPOR-03.5** A member lives in the folder of its installation root. A member of `.` does not live in the folder of
another installation root.

Never reorder `workspaces`: put a new member after every member it depends on.

To add a member: give its entry `member: true` (and `memberOf` when the root is not `.`), add its path to the root's
`workspaces`, then follow NR-67. To remove one, undo both in reverse order.

## Check

Script: `./fhevm-npm-cli check --rule TOPOR-03 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: TOPOR-03 holds. Exit 1: findings. Exit 2: not decided.

Agent: until that command exists, run `rules/topology/checks/TOPOR-03.check.sh {param:root}`, which prints the same
lines and exits the same way. Report each finding once, under its sub-rule ID.
