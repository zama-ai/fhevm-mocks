---
id: DOCSD-02
tag: STABLE
group: Docs
name: Export map
short: The file `docs/export-map.json`, mapping product pages, PUBAPID-01 reference groups, and outside external-doc pages to their target paths and URLs.
---

`docs/export-map.json` at the root of a DOCSD-01 docs folder, declaring the external docs space folder (`target`, in
`npm-manifest.json#documentation.externalTarget`), the product subfolder (`root`), and the target path or URL mappings for
product pages, PUBAPID-01 reference groups, and pages owned outside this repository (`outside`).
