---
name: doc-review
description: 'Review the reference of a published product (one JSON file per API item) against its sources and its compiled examples, before a publication on npmjs or after an API change. Use for /doc-review, or when asked to review, validate or sign off reference docs.'
---

# Review a reference

A reference declares and documents the published API of a product, one JSON file per item: `api` declares the item,
with a description of each value, and `doc` documents it. The rules NR-94 to NR-96 say what it holds and how it is
written; they win over this skill. The paths and commands of each product are in
[../doc-write/PRODUCTS.md](../doc-write/PRODUCTS.md).

The scripts check the structure. This review checks the meaning: does each page tell the truth about the current API,
in a way a test author understands on the first read?

## 1. Run the scripts first

Run the product's check, then its examples. The check fails on an item with no marker, an `api` that does not match
the source, an empty description or doc, a `related` id or an example region that does not resolve, and a doc not
reviewed against its current `api`. The last failure is expected for the items under review. Any other failure comes
first: fix it, then review.

## 2. Review each item

Scope:

- the items the user names;
- before a publication ([NR-98](../../../rules/fhevm-npm/rules/entries/NR-98.md)): every item of the product, since
  the check passes then and no review is pending;
- otherwise, every item whose `doc.reviewedApi` is missing or does not match.

The digest in `doc.reviewedApi` covers the signature only: a value description, or any text of `doc`, edited after a
review is not flagged by the check, so a publication review reads every item.

Read the file, its `api`, and the source at `api.source`, then check:

1. **Truth**: every claim of `summary`, `description`, the callouts and the value descriptions matches the source:
   what is computed, against which stack, what reverts and with which error. No claim that the source does not support.
2. **Overloads**: the description explains every form when they differ, and the examples show the main forms.
3. **Examples**: each region passes (step 1), shows the item in a realistic call, and asserts the values that the
   description promises.
4. **Callouts**: each is a real trap, with what to do instead, and has the right kind.
5. **Related**: each id is an item a reader reaches for next.
6. **Conventions**: the text is plain Markdown, and a link to another item is its id (NR-94). It follows NR-96:
   callouts and outside links as entries, a summary that stands alone, one-line value descriptions, real names,
   "cleartext" for a value only when it is the result of a decryption, a type page that says what the type holds and
   which functions build and take it, opaque types described as such.
7. **Style**: apply every do and don't of NR-108, then the `technical-writing` skill.

## 3. Report, then let the user accept

Report one block per item: `ok`, or each problem with the field, the text, and the fix. Apply the fixes only when the
user asks.

Never record a review on your own. It records that a person reviewed the doc against this `api`. When the user says
that the docs are read and approved, give the product's accept command, with the ids, or run it when the user asks.
Then run the check again and show that it passes.
