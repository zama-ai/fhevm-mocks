---
id: PAYLI-04
tag: TODO
group: Code
title: Release workflow lists publish order by hand
severity: critical
short: '`.github/workflows/sdk-cleartext-publish-release.yml` hardcodes job publish order instead of verifying it against `publish order`.'
---

## Gap

The release workflow writes one job per payload in a hand-maintained dependency order; no offline check verifies that
the workflow job graph matches `./fhevm-npm-cli publish order`.

## Fix

A test fails first when the workflow job dependencies disagree with `publish order`. Then check the release workflow
against `publish order` in `fhevm-npm/base/checks/payload-contents-rules.ts`.

Affects PAYLR-04.3.
