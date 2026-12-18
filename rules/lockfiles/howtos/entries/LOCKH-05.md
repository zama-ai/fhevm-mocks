---
id: LOCKH-05
tag: DRAFT
group: Lockfiles
title: Point a downloaded node at npmjs.com
short: When the resolved of a downloaded node names another host than registry.npmjs.org, rewrite its host by hand.
fixes:
  - LOCKR-02.2
---

1. In each `resolved` the finding names, replace everything before the package's own path
   (`<name>/-/<file>.tgz`) with `https://registry.npmjs.org/`. Leave `integrity` as it is: it stays valid.
   LOCKR-01.3 allows this hand edit in a consumer lockfile.
