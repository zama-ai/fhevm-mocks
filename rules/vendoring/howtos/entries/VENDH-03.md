---
id: VENDH-03
tag: DRAFT
group: Copies
title: Move a pin
short: When a pinned copy must follow new upstream code, move its pin, with every copy of its generation pinned from the same repository.
fixes:
  - VENDR-01.5
  - VENDR-02.2
---

1. Run `./fhevm-npm-cli list-vendored --pinned`. The `writer` of the copy names `<package>`: the folder of the
   current generation that holds it. A copy of a previous generation is frozen (VENDR-02.4): stop and report.
2. Run `./fhevm-npm-cli bump vendored <package> --tag <tag> --check`, or `--commit <sha>`. It writes nothing and
   prints what would move. Add `--repository <url>` when the copies under `<package>` name more than one repository.
3. Run the same command without `--check`. It moves every pinned copy under `<package>` from that repository, so the
   copies of VENDR-01.5 move together.
4. On a copy with `deployed` (VENDD-05), a deployed file that the new pin changes gets a VENDR-03.2 finding: follow
   VENDH-04 or VENDH-05.
5. Follow the checklist for a pin move in the `README.md` of the generation folder.
