---
id: TOPOI-22
tag: TODO
group: Code
title: The repository-root check sees a root only by name
short: The TOPOR-06.1 check finds a use of the repository root only by names that no command prints, and a reviewer, not the check, judges that each use serves git alone.
---

## Gap

The check of TOPOR-06.1 reports each line of the code that names a repository root by a name it knows, or that passes
a pathspec to git in a file that names one, when `rules/topology/checks/TOPOR-06.reviewed.txt` does not list the line.
Whether a listed line serves git alone is the reviewer's call. A root passed to a parameter of another name is seen
only at the line that passes it, and a workspace path resolved from another base, such as the current directory, is not
seen. No command prints the names the check knows.

## Fix

A test fails first on a function that takes the repository root as a parameter of another name and resolves a manifest
path against it. Then the check follows the value into the function, and `./fhevm-npm-cli check --help` lists the
names it looks for.

Affects TOPOR-06.1.
