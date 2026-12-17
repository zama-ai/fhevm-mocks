---
id: DISTD-14
tag: STABLE
group: Declaration
name: Origin
short: "Where the previous generation's folder is copied from: a repository, its owning branch, a pinned commit, and the files allowed to differ."
---

## Definition

The origin of the previous ND-02 live generation, `generations.<family>.previous.origin`, says that its folder
`previous.path` is a copy of the same folder of `repository` at `pin.commit`, reachable from `branch`, the release
branch that owns the generation. `pin.tag`, optional, names that commit. `differs` lists the files, relative to
`path`, that may differ from the pin or exist only here. `null`: no branch owns the generation, and nothing is
compared. NR-27 rules the copy.

## Test

`./fhevm-npm-cli check generation-parity` names `pin.commit` as what it compares with (planned, with NR-27).
