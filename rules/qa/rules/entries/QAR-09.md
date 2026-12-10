---
id: QAR-09
tag: VIOLATED
group: Before publishing
title: Every check that CI skips runs before the publish
short: Before every publish, every check of the repository runs on the release candidate, including the checks that pull-request CI and the publish workflow leave out because they are slow or need the network or credentials.
check: missing
evidence:
  - '`Makefile:843` says the publish does not run `check-forge-std-doc`, although NR-98 asks it to. Fix: run it, and every other skipped check, before the publish.'
---

Some checks stay out of the pull-request CI on purpose: they need the network, a private repository, a token, or
several minutes. They still guard the release: links that only an online run reaches, addresses that only a registry
knows, vendored copies that only upstream can confirm. A release that skips them ships what they would have caught.

## What the rule asks

- The repository keeps the list of the checks that CI does not run, with what each one needs.
- Before the publish, each of them runs on the release candidate, and its output is kept with the release: the online
  link check, the supply-chain check of the lockfiles, the vendored-content audit, the proof of every rule's check, the
  upstream address check, and the documentation checks.
- A check that cannot run, for want of a credential or a tool, stops the release until it can. A check that exits
  without running, because a tool is missing, counts as not run.

## Do

- **Do** run them on the same commit as the rest of the release (QAR-03).
- **Do** add each new check that CI cannot run to the list in the same change that adds the check.

## Don't

- **Don't** read a green run of pull-request CI as proof that these checks pass: they were not in it.
