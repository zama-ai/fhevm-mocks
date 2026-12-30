---
id: QAR-14a
tag: GAP
group: Before publishing
title: Every credential in a published file is traced and recorded
short: Before every publish, every string in the shipped files that looks like a credential is found by a scan, traced to its source, and either recorded as public on purpose with its origin, or removed; a real secret stops the release and is revoked at once.
check: script
checked-by: './fhevm-npm-cli check secrets'
evidence:
  - 'Gap, loose check: `check secrets` reads the files of the repository, not the packed artefacts (QAR-14b). It finds a private key only next to a word that names it, because a hash has the same form. The trace of a value to its source stays a review.'
---

A published version is permanent: a secret that ships once stays readable in that version forever. Some strings that
look like credentials are public on purpose: a default endpoint of a dependency, or the mnemonic that derives the
signers of a cleartext stack, which only signs for a stack with no real keys. The difference must be proved for each
string, not assumed, and recorded, so that the next reviewer does not trace it again.

QAR-14 asks that every shipped file is reviewed as public. This rule is the part of that review that concerns
credentials.

## What the rule asks

Before the publish, on the packed artefacts of the release candidate (QAR-03), and on the doc pages that the release
publishes:

1. **Scan.** Search every shipped file for credential shapes: a key or a token inside a URL (as `/v3/<key>` of Infura,
   `/v2/<key>` of Alchemy), a private key, a mnemonic, an API token, a password, a `.env` entry. Generated and vendored
   files are scanned too, because they ship.
2. **Trace.** Follow each hit to its source: the generator and its input, the vendored upstream, or the hand-written
   file. Name the owner of the credential.
3. **Classify.** Each hit is one of:
   - **public on purpose**: a public default of a dependency, or a test credential that is public by design, such as
     the signer-pool mnemonic of the cleartext stack. It stays, and is recorded;
   - **a constant that only looks like one**: a storage slot, a type hash, bytecode. It is recorded once as such;
   - **a secret**: anything else. It stops the release.
4. **Record.** The accepted credentials are listed in "Accepted exceptions" below, each with: the value or a prefix of
   it, where it ships, its origin, and why it is public. A hit that is not on the list fails the scan.

A secret that already shipped in a published version is revoked by its owner at once. Deleting it in the next version
does not remove it from the published one.

## Accepted exceptions

`accepted-secrets.config.json`, at the root of the repository, holds the accepted values: each one with the files that
may hold it, its origin, and the reason why it is public. No other list exists. Only the owner adds a value to it.

## Do

- **Do** scan the packed artefacts, not only the folders of the repository: build output and generated files ship too.
- **Do** record a credential that is public on purpose with its origin, so that the decision survives the reviewer.
- **Do** prefer no default credential over a shared one: a shared public key is rate-limited, and its owner can revoke
  it at any time, which breaks the default silently.

## Don't

- **Don't** accept a credential as public because it "looks like a test value": trace it to its source first.
- **Don't** put a team key, even a low-value one, in a default of a published file: it becomes public with the release.
- **Don't** add a value to the list of accepted credentials to make the scan pass without the owner's decision.
