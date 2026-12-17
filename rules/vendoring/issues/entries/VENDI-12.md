---
id: VENDI-12
tag: TODO
group: Code
title: A repository the fetch cannot read
short: The schema takes any HTTPS repository; the fetch reads only github.com.
---

## Gap

The schema and the loader accept any HTTPS `repository`; the fetch reads only github.com
(`base/vendored-download.ts:216`). A pin on another host is never decided.

## Fix

A mutant manifest with another host fails first; then the commands exit 2 for it, not a finding. Whether the schema
also refuses another host is the owner's decision.

Affects VENDR-03.1, VENDR-03.2, VENDR-03.3.
