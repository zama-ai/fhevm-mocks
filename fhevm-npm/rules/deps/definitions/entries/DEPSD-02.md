---
id: DEPSD-02
tag: STABLE
group: Dependencies
name: Manifest pin
short: 'An entry in `npm-manifest.json#dependencies.pinned`, fixing one verbatim spec (exact, `^`/`~` range, or `npm:` alias) across manifests and lockfiles.'
---

A `<name>: <spec>` entry in `npm-manifest.json#dependencies.pinned` for an external dependency consumed across the
workspace. `<spec>` is an exact version `X.Y.Z`, a single-floor range (`^X.Y.Z` or `~X.Y.Z`), or an npm alias
(`npm:<target>@[~^]X.Y.Z`); its pinned version is `X.Y.Z` (the version after stripping any `npm:<target>@` prefix and
leading `^` or `~`).
