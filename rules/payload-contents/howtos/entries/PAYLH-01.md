---
id: PAYLH-01
tag: DRAFT
group: Payload contents
title: Update a payload files whitelist
short: To add `files`, include `LICENSE` and `README.md`, or exclude a deliberately unpublished payload file with `!` (PAYLR-01.1, PAYLR-01.3).
fixes:
  - PAYLR-01.1
  - PAYLR-01.3
---

1. Open the payload's `package.json` named in the finding's `place`.
2. For PAYLR-01.1: if `files` is missing, add a `files` array listing what ships; for a stray file, delete it, select
   it in `files`, or exclude it with a `!<pattern>` entry in `files`.
3. For PAYLR-01.3: place `LICENSE` and `README.md` beside `package.json` and list both in `files`.
