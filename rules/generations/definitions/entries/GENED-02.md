---
id: GENED-02
tag: EVOLVING
group: Generations
name: Live generation
aliases: []
short: A generation of a family that `npm-manifest.json#generations` names, as `current` or as `previous.path`.
---

## Definition

A live generation is a generation of a GENED-01 generation family that `npm-manifest.json#generations` names:

- the current generation, which `current` names: the one that consumers use (GENER-02);
- the previous generation, which `previous.path` names: it is kept so that the upgrade from it to the current one is
  built and tested.

A package belongs to a generation when its folder is the generation folder or lies below it: the dev package, its
payload, and every other package below it. A generation folder that the manifest does not name is retired. The commands call the current generation `V(N)` and the
previous one `V(N-1)`.

Not "live on chain": whether a network runs a generation. That is per network: the workspace can name a current
generation that no network runs yet, and a generation that it retired can still run on a network that has not
upgraded.

## Test

`./fhevm-npm-cli check generations -vv` prints, for each family, its current and its previous generation.
