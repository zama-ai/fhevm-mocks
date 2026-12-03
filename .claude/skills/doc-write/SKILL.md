---
name: doc-write
description: 'Write or update the reference of a published product (one JSON file per API item, rendered by a doc site), from marking the API in the source to the accepted review and the commits. Use for /doc-write, or when asked to document a function, a type or a contract of a product, to start a reference, or to fix a reference after an API change.'
---

# Write a reference

A reference declares and documents the published API of a product, one JSON file per item. These rules govern it, and
win over this skill:

- **NR-94**: what a reference holds, and that a check holds it equal to the source;
- **NR-109**: every example is a region of a test that runs;
- **NR-96**: the conventions of the text;
- **NR-97**: the doc site, which nothing depends on;
- **NR-98**: the doc is validated before a publication;
- **NR-108**: the writing standard of the owner, the dos and don'ts of every doc text;
- **R-12**: the doc of each product is committed apart, after its code and tests;
- the rule of the product, which [PRODUCTS.md](PRODUCTS.md) names with its paths and commands.

Read the product's section of `PRODUCTS.md` first. A product whose section gives no commands has no reference yet:
stop, and say what its rule must decide first.

## 1. Mark the API in the source

1. Find the elements to document: the "Sources read" row of `PRODUCTS.md` says which files the check reads. For
   `@fhevm/forge`, every file of `pkg/src` outside a `_` folder is public, and every element of a public file is API
   (FR-44). A new public file, or a file moved out of `_private/`, adds to the published API: only the user decides
   it.
2. Run the check. It must fail on every element that carries no marker: that shows it reads the source.
3. Add the product's marker to every element, one per overload: each gets a page. A hook (FR-44) and an override carry no
   marker. A helper that is not API moves to `_private/`, and making an
   element private removes it from the published API, a breaking change: only the user decides it, and it goes in
   commits of its own (R-11).
4. A type that a marked function takes or returns is API too: mark it. A type that another package declares is listed
   in `FORGE_STD_EXTERNAL_TYPES` of `fhevm-npm/base/forge-std-api.ts` instead, and gets no page.

## 2. Scaffold

Run the product's scaffold command. It writes one file per new item: its `api` from the source, every text empty. It
never rewrites an existing file. It then exits with an error that lists the texts to write: that is expected.

## 3. Write the descriptions and the doc

Read the source of each item, not only its signature, then write, as NR-96 asks:

1. a one-line `description` for each parameter, return value, field and enum value;
2. `doc.summary`, one sentence that stands alone;
3. `doc.description`: what the item does, on which stack, and how the overloads differ;
4. `doc.callouts`, for the real traps only, each with what to do instead;
5. `doc.related`, the ids a reader reaches for next.

Apply NR-108, then the `technical-writing` skill. When the owner objects to a text, fix the text and propose the
objection as an entry of NR-108, for the owner to approve, as the rule asks. Claim nothing that the source does not show: read the code path, or prove the
claim with a test.

## 4. Write the examples

Write the examples as tests in the product's examples folder, with regions, as NR-109 asks, and name them in
`doc.examples`. Run them: each passes.

## 5. Check and preview

Run the product's check. The only failures left are the docs never reviewed. Render the doc site and read each page
as a reader would. Text that reads badly is fixed in the reference. A page that renders wrongly is fixed in the
site's generator, never with site syntax in the reference.

## 6. Review, then accept

Run the `doc-review` skill on the new or changed items, and fix what it finds. Then ask the user to read the pages.
Record the review with the product's accept command only when the user says the docs are read and approved: it
records that a person reviewed them. Run the check again: it passes.

## 7. Commit

Follow R-11 and R-12: the marked source first, in commits of published code only; then the examples, as tests; then
the tooling and rule changes, such as the list of sources read; then the reference, apart, one product at a time.

## When the API changes

The check fails on any difference between the source and the reference. Decide which side is right: removing an item,
or changing the name or the type of a parameter, breaks callers. Change the other side to match, update the doc to the
new signature, then review and accept again. Never change `api` only to make the check pass.
