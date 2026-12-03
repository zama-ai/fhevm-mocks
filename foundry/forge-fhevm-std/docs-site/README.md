# forge-fhevm-std docs site

A local preview of the forge-fhevm-std doc, its pages and its reference, rendered with [Vocs](https://vocs.dev).

```sh
npm ci        # once
npm run dev   # render the pages, then serve them on http://localhost:5173
```

## Where the content comes from

This site renders; it holds no content of its own.

- `../reference/<group>/<function>.json`: the site-agnostic reference, one file per function name.
  It is the source of truth of the published API: its `api` part declares the API, its `doc` part documents it,
  both written by hand. `fhevm-npm sync forge-std-doc --check` holds it equal to the functions of the sources
  tagged `/// @custom:api <id>`.
- `../reference/groups.json`: the title of each group, in the order of the overview and the sidebar.
- `../test/examples/`: the compiled examples, which the offline suite runs; a page quotes their regions.
- `../docs/SUMMARY.md` and the pages it lists: the hand-written pages, in their sections and their order. The site
  never reads `../docs/skills/`.

`npm run generate` runs two scripts, and needs neither fhevm-npm nor forge:

- `scripts/generate-reference.mjs` turns each JSON file into one page in `src/pages/reference/api/`, and writes the
  overview and the sidebar of the API reference.
- `scripts/generate-pages.mjs` copies each page of `SUMMARY.md` to `src/pages/`, drops its hidden comments, turns
  its relative links into site URLs, and writes the sidebar of the pages from the headings of `SUMMARY.md`.

Everything they write is build output, ignored by git.

## Autonomous

This folder is not an npm workspace member and has its own lockfile. Nothing outside it depends on it. Two
ignore entries name it so the workspace tools skip it: `inventory.exclude` in `npm-manifest.json` and
`foundry/forge-fhevm-std/.prettierignore`. Both tolerate a missing folder, so deleting it breaks nothing; remove
the two entries with it.
