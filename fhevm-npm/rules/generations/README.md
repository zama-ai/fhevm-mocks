# Generations

A generation family keeps two generations of one package side by side: the current one, which every consumer uses,
and the previous one, kept to build and test the upgrade from it. Read this page before you change a package of a
family, its dependencies or copies, the pin of the previous generation, or `cleartext-config.json`. Each ID below is
one entry: `./fhevm-npm-cli reg <ID>` prints it.

## The model

- **Generation family** (GENED-01): one dev package for each generation, all publishing one npm name.
- **Live generations** (GENED-02): the current and the previous generation that `npm-manifest.json#generations` names;
  every other generation folder is retired. Every list of generations names exactly these two (GENER-01).
- **Use**: consumers depend on the current generation; the previous one serves only the upgrade tests of the current
  one (GENER-02).
- **The previous generation is a copy**: it equals the commit its origin pins, except the files `differs` lists; a
  change to what it publishes is made on its release branch (GENER-03).
- **Cleartext faces** (GENED-03): the files `generate cleartext-config` writes from `cleartext-config.json`, the
  only source of their values; never edited by hand (GENER-04).
- **Rotation** (GENED-04): the change that makes a new generation current. An agent makes one only when the user
  asks; a check command writes the workspace only through an option (GENER-05).

## How-tos

- **Change a cleartext value** (GENEH-01): when a value of `cleartext-config.json` or its list of generations changes,
  or a face was edited by hand.

## Look up

- `./fhevm-npm-cli check generations -vv`: each family, with its current and previous generation.
- `./fhevm-npm-cli check cleartext-config -vv`: each cleartext face.
- `./fhevm-npm-cli reg --list GENE`: the IDs of the definitions, rules and how-tos.

## Verify

- `./fhevm-npm-cli check --rule GENER-<NN> --root . --json` for each rule. GENER-03 reads the git history: a clone
  that lacks the pinned commit or branch is reported as undecided.
