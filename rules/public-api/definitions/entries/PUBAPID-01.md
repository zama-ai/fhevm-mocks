---
id: PUBAPID-01
tag: STABLE
group: Public API
name: API reference
short: JSON files under `<package>/reference/` (one per public API item) plus `groups.json`.
---

The `<package>/reference/` folder declaring a published SDK product's promised API: one JSON file per item (a function
with all overloads, a type, a custom error, or a constant) holding its machine-extracted signature (`api`), prose docs
(`doc`), and review digest (`doc.reviewedApi`), plus `groups.json` mapping each group ID to its reader-facing title in
display order.
