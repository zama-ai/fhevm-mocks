---
id: VENDI-16
tag: TODO
group: Code
title: A copy that no vendored element declares is invisible
severity: high
short: A file copied by hand into a package, with no `vendored` element, passes every vendoring check.
---

## Gap

Every vendoring check starts from the `vendored` elements of `npm-manifest.json`: `list-vendored`, `path-status`,
`sync vendored`, `check vendored-origin` and `check --rule VENDR-01` to `VENDR-03` see only the copies declared there.
A file copied by hand from a source of the workspace into another package is `editable` to `path-status`, drifts from
its source unseen, and breaks VENDR-01.4 ("only the workspace manifest declares a copy") without a finding.

## Fix

A test that copies a file of a local copy's source into another package, with no `vendored` element, fails first;
then a check compares the files of the workspace with the files of the VENDD-02 local copies' source and reports a
file with the same content outside a declared copy.

Affects VENDR-01.4.
