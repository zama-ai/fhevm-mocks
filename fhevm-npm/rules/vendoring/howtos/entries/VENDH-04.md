---
id: VENDH-04
tag: DRAFT
group: Copies
title: Keep a deployed file at its older tag
short: When a pin move changes a deployed file that the deployed tree still holds at an older tag, record that tag for the file.
fixes:
  - VENDR-03.2
---

1. Add the file the VENDR-03.2 finding names to the `deployedFromOlder` element of the tag it was deployed from, as
   VENDD-05 defines it, with that tag's `commit`. Add the element when the tag has none.
2. Run `./fhevm-npm-cli bump vendored <package> --tag <its source.tag>`, or `--commit <its source.commit>` when it
   has no tag, with `<package>` as in VENDH-03.
