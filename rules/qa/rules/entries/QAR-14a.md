---
id: QAR-14a
tag: GAP
group: Before publishing
title: Every credential in a published file is traced and recorded
short: Before every publish, every string in the shipped files that looks like a credential is found by a scan, traced to its source, and either recorded as public on purpose with its origin, or removed; a real secret stops the release and is revoked at once.
check: missing
evidence:
  - 'Gap, no check: no scan reads the shipped files for credential shapes, so a new credential, or a change of a listed one, ships unnoticed.'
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

Each value below is public on purpose. Only the owner adds a value to this list.

| Value                                                                  | Where it ships                                                                                                                                                                                                                                                                                             | Origin                                                                                                         | Why it is public                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test test test test test test test future home engine virtual motion` | `FHEVM_MNEMONIC`, and the `CLEARTEXT_COPROCESSORS_MNEMONIC`, `CLEARTEXT_KMS_NODES_MNEMONIC`, `CLEARTEXT_KMS_NODES_TX_SENDER_MNEMONIC` that equal it, of `LibFhevmCleartextConfig.sol` (`@fhevm/forge` under `pkg/src/_host/shared/`, `@fhevm/host-contracts-cleartext`), the cleartext-constants doc pages | `cleartext-config.json`                                                                                        | The signer-pool mnemonic of the cleartext stack: it derives the coprocessor signers, the KMS node signers, and the KMS transaction senders of a stack that holds no real keys, so a test can sign as they do. It is not the deploy mnemonic. |
| `https://sepolia.infura.io/v3/b9794ad1ddf84dfb8c34d6bb5dca2001`        | default `rpcUrl` of the `testnet` / `sepolia` entry of `StdFhevmChains.sol` (`@fhevm/forge`), the chain table of `docs/reference/chains-and-rpc.md`                                                                                                                                                        | forge-std `StdChains.sol` (its default for Sepolia), through the generated `internal/fhevm-chain-aliases.json` | A public default of a dependency: users get the same URL with plain forge-std. The key belongs to forge-std, not to Zama, and its owner can revoke or rate-limit it.                                                                         |

## Do

- **Do** scan the packed artefacts, not only the folders of the repository: build output and generated files ship too.
- **Do** record a credential that is public on purpose with its origin, so that the decision survives the reviewer.
- **Do** prefer no default credential over a shared one: a shared public key is rate-limited, and its owner can revoke
  it at any time, which breaks the default silently.

## Don't

- **Don't** accept a credential as public because it "looks like a test value": trace it to its source first.
- **Don't** put a team key, even a low-value one, in a default of a published file: it becomes public with the release.
- **Don't** add a value to the list of accepted credentials to make the scan pass without the owner's decision.
