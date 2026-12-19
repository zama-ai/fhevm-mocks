---
id: CONSI-03
tag: TODO
group: Code
title: test-consumer does not install a full release set together
severity: high
short: '`test-consumer` installs only directly and transitively linked dependencies, not every package in a release set.'
---

## Gap

`test-consumer` follows a consumer's direct and transitive runtime `file:` links, taking no release-set input, so
siblings released together that do not directly link one another are not proved in a single combined install.

## Fix

A test fails first when a release set has a payload omitted from combined consumer verification. Then wire release-set
verification into `test-consumer` or `publish rehearse`.

Affects CONSR-02.3.
