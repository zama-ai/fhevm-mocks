---
id: DOCSI-02
tag: TODO
group: Docs
title: Export map check validates outside table form only
severity: medium
short: The DOCSR-01.3 check does not verify `outside` paths against `zama-ai/fhevm` or check that `outside` URLs return HTTP 200.
---

## Gap

The DOCSR-01.3 check validates only the syntax of `outside` keys and URLs; a missing file on the `zama-ai/fhevm`
release branch or a 404 URL passes.

Affects DOCSR-01.
