---
id: VENDH-05
tag: DRAFT
group: Copies
title: Move deployed
short: When the contracts deployed on mainnet changed, move `deployed` to the commit that holds them.
fixes:
  - VENDR-03.2
---

1. Edit `deployed.commit`, and `deployed.folders` and `deployedFromOlder` as VENDD-05 defines them.
2. Run `./fhevm-npm-cli bump vendored <package> --tag <its source.tag>`, or `--commit <its source.commit>` when it
   has no tag, with `<package>` as in VENDH-03.
