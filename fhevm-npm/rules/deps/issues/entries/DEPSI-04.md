---
id: DEPSI-04
tag: TODO
group: Dependencies
title: No script scans published package sources for -dev package imports
severity: high
short: DEPSR-02.3 has no automated source scan; only Prettier and ESLint configs are scanned by TOOLR-04.3.
---

## Gap

No script scans source files under a TOPOD-06 published package for imports of `…-dev` packages. Until a script check
exists, a task-scoped prompt covers added or modified files under published packages.

Affects DEPSR-02.
