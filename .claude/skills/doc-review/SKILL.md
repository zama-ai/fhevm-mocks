---
name: doc-review
description: 'Review the forge-fhevm-std reference (foundry/forge-fhevm-std/reference/<group>/<function>.json) against the sources and the compiled examples, before a publication on npmjs or after an API change. Use for /doc-review, or when asked to review, validate or sign off the forge-fhevm-std reference docs.'
---

# Review the forge-fhevm-std reference

The reference is one JSON file per function name in `foundry/forge-fhevm-std/reference/<group>/<function>.json`, and
one per struct or enum of the API in `reference/types/<Name>.json`. The functions of a library attached to a type, as
`LibEncryptedInput` is to `EncryptedInput`, have the group of the type: `reference/encryptedInput/<function>.json`.
It is the source of truth of the published API. Each file has two parts, both written by hand:

- `api` declares the API: every overload, with its visibility, its mutability, and its parameters and return
  values, each with a one-line `description`. In the source, each of these functions carries a
  `/// @custom:api <group>.<function>` tag, and `fhevm-npm sync forge-std-doc --check` holds the two equal.
  `sync` writes `api` only once, as the scaffold of a new tagged function.
- `doc`: `summary`, `description`, `callouts`, `examples`, `related`, `seeAlso`, and `reviewedApi`, the digest
  of the signature in `api` that the doc was last reviewed against. Descriptions are not in the digest.

The review answers one question for each function: does the `doc` tell the truth about the current `api`, in a
way a test author understands on the first read? The scripts check the structure. This review checks the meaning.

## 1. Run the scripts first

From the workspace root:

```sh
./fhevm-npm-cli sync forge-std-doc --check
```

It fails on an API function with no tag, an `api` that does not match the tagged functions of the sources, an
empty description or doc, a `related` id or an example region that does not resolve, and a doc not reviewed
against its current `api`. The last failure is
expected for the functions under review. Any other failure comes first: fix it, then review.

Then run the examples, which the pages quote:

```sh
cd foundry/forge-fhevm-std && FHEVM_SKIP_RPC_TESTS=true forge test --match-path 'test/examples/*/*'
```

## 2. Review each function

Scope: the functions the user names; otherwise every function whose `doc.reviewedApi` is missing or does not
match. Read the file, its `api`, and the source at `api.source`.

For each function, check:

1. **Summary**: one sentence, what the function does, true for every overload. It is the text of the link to the
   page, so it must stand alone.
2. **Description**: true against the source, not only the declaration: what is computed, against which stack,
   what the caller does with the result. Every overload form is explained when they differ. No claim the source
   does not support.
3. **Examples**: each region compiles and passes (step 1), shows the function in a realistic call, and the
   values it asserts are the ones the description promises. An overload family shows its main forms.
4. **Callouts**: each is a real trap, with what to do instead. `warning` for a mistake that fails, `note` for a
   limit, `danger` only for a loss of funds or secrets.
5. **Related**: each id is a function a reader of this page would reach for next, not every sibling.
6. **Site-agnostic**: plain Markdown only. No MDX, no JSX, no `:::` callout syntax, no site URL for a function
   of the reference: a link to another function is an id in `related`.
7. **Style**: apply the `technical-writing` skill. Use the real names (`encryptValues`, `FHE.fromExternal`), not
   descriptions of them.
   "Cleartext" names the result of a decryption only. A value given to encrypt is named by its type: "The
   `address` to encrypt.", not "The cleartext `address` to encrypt."
8. **Parameters and return values**: each `description` in `api.overloads` is one line, true for every overload
   that has the value, and says what the caller passes or gets, not only its type. The same name means the
   same thing in every overload of a function.
9. **Types**: the page of a struct or an enum says what it holds, which functions build it and which take it, and,
   for an opaque struct, how a test reads it: through the functions attached to it, never through its fields.

## 3. Report, then let the user accept

Report one block per function: `ok`, or each problem with the field, the text, and the fix. Apply the fixes to
`doc` only when the user asks.

Never run `--accept` on your own. It records that a human reviewed the doc against this `api`. When the user
approves a function, give the command:

```sh
./fhevm-npm-cli sync forge-std-doc --accept encrypt.encryptBool encrypt.encryptValues
```

Then run `sync forge-std-doc --check` again and show that it passes.
