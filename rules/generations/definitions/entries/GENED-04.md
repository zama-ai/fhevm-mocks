---
id: GENED-04
tag: EVOLVING
group: Generations
name: Rotation
aliases: []
short: The change that makes a new generation of a family current and the current one previous.
---

## Definition

A rotation of a GENED-01 generation family adds the folder of a new generation, makes it `current` in the
`generations` entry of the family, and makes the old current generation `previous`, with its own origin. It is
complete when the checks of GENER-01 to GENER-04 give no fix item for the new GENED-02 live generations. A rotation
starts with the work on the next generation, not with its deployment on a network.

## Test

No command lists a rotation. `./fhevm-npm-cli check generations -vv` prints the live generations before and after
one.
