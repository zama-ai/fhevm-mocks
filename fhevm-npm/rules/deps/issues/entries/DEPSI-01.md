---
id: DEPSI-01
tag: TODO
group: Dependencies
title: DEPSR-01.1 does not catch an npm alias naming a workspace member
short: 'DEPSR-01.1 (`DEPSR-01.1.cel`) checks declared dependency keys only, letting `"alias": "npm:<member>@..."` pass.'
---

## Gap

A member declaring `"<alias>": "npm:<member-name>@^..."` bypasses the member-name key check in `DEPSR-01.1.cel` and
fetches a workspace member from the registry instead of linking it by `file:`.

Affects DEPSR-01.
