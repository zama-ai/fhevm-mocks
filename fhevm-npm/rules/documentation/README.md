# Docs

Docs rules govern product documentation folders, tested code blocks, generated doc artifacts, prose standards, and the
pre-publish doc gate.

## The model

- **Docs folder and export map** (DOCSD-01, DOCSD-02): committed `docs/` next to a published `pkg/` with `skills/`,
  ignored by Prettier and ESLint; `SUMMARY.md` in seven ordered sections; `export-map.json` targeting `zama-ai/fhevm`
  (DOCSR-01).
- **Runnable install and quoted code**: installation pages run as written; quickstarts, tutorials, and guides quote
  tested files or PUBAPID-02 regions from listed sources executed by test lanes (DOCSR-02).
- **Generated doc artifacts**: versions, revert messages, product READMEs, and `@fhevm/forge` error pages come from
  code and config rather than hand copies (DOCSR-03).
- **Prose, isolation, and publish gate**: site-agnostic reference prose, owner writing standard, doc-site isolation,
  and pre-publish doc validation (DOCSR-04).

## How-tos

- **Sync generated doc versions** (DOCSH-01).
- **Sync `@fhevm/forge` error pages** (DOCSH-02).

## Verify

- `DOCSR-02` (`DOCSI-03`, `DOCSI-04`), `DOCSR-03.2`–`.3` (`DOCSI-06`, `DOCSI-07`), and `DOCSR-04.3`–`.4` (`DOCSI-08`,
  `DOCSI-09`) have no automated checks yet; `DOCSR-04.1` and `DOCSR-04.2` return task-scoped prompts.
