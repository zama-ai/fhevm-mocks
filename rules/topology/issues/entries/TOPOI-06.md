---
id: TOPOI-06
tag: TODO
group: Code
title: Conditions missing from the schema
short: The manifest schema lacks conditions of TOPOR-02.5.
---

## Gap

The schema lacks at least: `distribution` off `published`, `consumerTests` off npm, the `mirror` channel and block, the
module type of consumer tests, `deployed` on a local copy, `deployedFromOlder` without `deployed`, `renamed` on a pinned
copy, and `memberOf` on a non-member.

## Fix

Add a test for each condition that fails first, then add the condition to the schema.

Affects TOPOR-02.5.
