---
id: TOPOI-20
tag: TODO
group: Code
title: No command lists the path fields
short: No command prints the path fields of the manifest schema with their path patterns, or the string fields that the TOPOR-02 check counts as not a path.
---

## Gap

The check of TOPOR-02 keeps two lists of its own: the path fields it probes, each with its path pattern, and the
string fields of the schema that are not paths. No command prints either. A reader learns the path fields only from
the schema, and a field that names a file or a folder but sits in the second list passes TOPOR-02.2, with no command
to show it for review.

## Fix

A test fails first, then a command prints each string field of the schema, one per line, with its path pattern or
`not a path`. TOPOD-16 and TOPOD-17 then name that command in their Test, and TOPOR-02 gets an Agent part: run it;
report each `not a path` field that names a file or a folder.

Affects TOPOD-16, TOPOD-17, TOPOR-02.2.
