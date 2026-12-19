---
id: CONSH-01
tag: DRAFT
group: Consumer tests
title: Run isolated consumer tests
short: To build linked dependencies and run isolated consumer tests in CI mode (CONSR-02.1, CONSR-02.2, CONSR-03.1, CONSR-03.2).
---

1. Run `./fhevm-npm-cli test-consumer <selector> --build-linked-dependencies --run --ci`, where `<selector>` (from
   `./fhevm-npm-cli test-consumer --list`) is a registered consumer key, npm-distributed payload key, dev owner key,
   or `--all`.
