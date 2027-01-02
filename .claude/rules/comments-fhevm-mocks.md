---
paths:
  - '**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,sol,yml,yaml,sh,bash,zsh,mk,toml,py}'
  - '**/{Makefile,makefile,GNUmakefile,Dockerfile}'
---

# Comments: what is specific to this repository

Read [comments.md](comments.md) first: it holds the general rules. This file adds to it, and wins if the two disagree.

## Names of the tags

The default names, in every language: `@see-code`, `@no-code`, `@until-tool`.

## Names

A comment may name a protocol contract, such as `HCULimit.sol`, only when the fact comes from that contract. Check the fact in the contract first, and give no path.

## Faraway comments

The links are on trial. `make lint-style` checks them, but write `@see-code` or `@no-code` only when the user asks for it. Else, give the full reason in words.

- **The form and what to do when a link fails:** [FARAWAY-COMMENTS.md](../../guardrails/FARAWAY-COMMENTS.md).
- **In the path of a link, write `<vN>` for the current generation,** as in `host-contracts-cleartext/<vN>/pkg/...`: its number changes at each rotation.

## Product comments

A published package is a `pkg/` folder.

**Exception: the public Solidity files of `@fhevm/forge`**, which are the files of `foundry/forge-fhevm-std/pkg/src/` outside the folders whose name starts with `_`. There, a tool reads the comments to generate the documentation, so they are markers:

- Above each public element, write only its tag, `/// @custom:api <group>.<name>`, and `/// @custom:deprecated <id>` if it is deprecated. No other NatSpec in the file.
- Write the text for the users in `foundry/forge-fhevm-std/reference/<group>/<name>.json`.
- An agent comment is a plain `//` comment.
- Check with `./fhevm-npm-cli sync forge-std-doc --check`.

## Markers

In addition to the common ones:

- **Generated pages:** `<!-- generated: ... -->`, `<!-- begin: ... -->`, `<!-- end: ... -->`.
- **Doc tools and doc tests:** `/// @custom:api types.SignedDecryptionPermit`, `/// @custom:deprecated <id>`, `<!-- source: ... -->`, `<!-- consumer-test: ... -->` and its variants.
- **Comments that wait for a tool:** `make lint-style` refuses a wrong `@until-tool`, in every language that these rules cover. In Solidity, write `@until-tool` in a `//` comment. A `///` comment refuses an unknown tag, and the file does not compile.
- **Forge and contract tools:** `/// forge-config: ...`, `@custom:storage-location`, `@custom:oz-...`.
- **Lines to delete together:** `hh-v2-constants`, for the end of Hardhat 2.

## Files that nobody edits

Do not change the comments of these files. To correct one, go to its source:

- **Generated:** a file with an `AUTO-GENERATED` or `DO NOT EDIT` header. Change its generator or its data.
- **Copied from another repository or from `common-vendored/`:** the [inventory of the packages](../../npm-manifest.json) lists them.
- **Frozen:** the previous generation, `host-contracts-cleartext/<vN-1>/`, and `hardhat/v2/`, which is discontinued.
