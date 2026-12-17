---
id: DISTD-14
tag: STABLE
group: Declaration
name: Previous-generation origin
short: "Where the previous generation's folder is copied from: a repository, its owning branch, a pinned commit, and the files allowed to differ."
---

## Definition

The previous-generation origin of the previous ND-02 live generation, `generations.<family>.previous.origin`, says
that its folder `previous.path` is a copy of the same folder of `repository` at `pin.commit`, reachable from `branch`,
the release branch that owns the generation. `pin` has the shape of the VENDD-03 pin: `commit` decides, and `tag`,
optional, names that commit. `differs` lists the files, relative to
`path`, that may differ from the pin or exist only here. `null`: no branch owns the generation, and nothing is
compared. NR-27 rules the copy.

## Test

`./fhevm-npm-cli check generation-parity` names `pin.commit` as what it compares with (planned, with NR-27).
