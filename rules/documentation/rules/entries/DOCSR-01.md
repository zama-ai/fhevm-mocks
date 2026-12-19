---
id: DOCSR-01
tag: GAP
group: Docs
short: Docs folders sit next to a published `pkg/` and stay ignored by Prettier/ESLint, `SUMMARY.md` lists every page in seven ordered sections, and `export-map.json` maps every page and reference group.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DOCSI-01
  - DOCSI-02
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-06 published package, PUBAPID-01 API reference, DOCSD-01 docs folder,
DOCSD-02 export map.

Scope: every directory named `docs` under `{param:root}` (excluding build and dependency directories ignored by the
check).

**DOCSR-01.1** Every `docs/` directory in scope is a DOCSD-01 docs folder at the root of a package holding a TOPOD-06
published `pkg/`, contains a `skills/` directory, is committed (not gitignored), and is ignored by both Prettier and
ESLint.

**DOCSR-01.2** When a DOCSD-01 docs folder contains `.md` pages outside `skills/`, `docs/SUMMARY.md` exists and lists
every page (except `SUMMARY.md`) exactly once under `## <Section>` headings chosen from `Introduction`, `Tutorial`,
`Guides`, `Concepts`, `Reference`, `Troubleshooting`, `Migration`, in that order (empty sections omitted), with no
missing files or links into `skills/`. Each page stays in one documentation mode matching its section (tutorial, guide,
concept, reference, troubleshooting, or migration).

**DOCSR-01.3** When a DOCSD-01 docs folder contains `.md` pages outside `skills/`, its DOCSD-02 `docs/export-map.json`
is valid JSON mapping every page (except `SUMMARY.md`) and every PUBAPID-01 reference group to a unique relative `.md`
target under the export map's `root` subfolder, with `outside` entries of the form `<space>/<file>.md` pointing to live
URLs under `npm-manifest.json#documentation.externalBaseUrl`.
