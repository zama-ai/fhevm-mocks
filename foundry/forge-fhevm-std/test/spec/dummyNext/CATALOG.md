# Catalog of blind test cases: scenario S-N-DUM (Dummy H + 1)

Source: the dummy-next plan, kept outside this repository (table D-N, requirements R-N-*, scenarios, X-N-*, edge
cases, gaps), the spec files it links, the API and wrapper API specs, the keys of `public-manifest.json`, and the
test conventions. Written blind (`R-N-BLIND`): no code of forge-fhevm-std, no build-only section, no dummy folder.

The tests target `test/spec/dummyNext/` (conventions.md section 1). Files written next to this catalog:

| File | Contents |
| --- | --- |
| `DummyNextBase.sol` | Shared helper: manifest reading, R-N-ZERO-DEFAULT / R-N-CONFIG skip, R-N-ENTRY, R-N-NODE-READONLY guards, R-N-PREFLIGHT, the checks shared by B_F and B_N, external wrappers for try/catch |
| `DummyNextGuards.t.sol` | C-G-01 … C-G-12 |
| `DummyNextBeforeD.t.sol` | C-B-01 |
| `DummyNextAtF.t.sol` | C-F-01 … C-F-11 |
| `DummyNextAtN.t.sol` | C-N-01 … C-N-11 |
| `DummyNextPreFork.t.sol` | C-P-01 … C-P-07 |
| `DummyNextObservations.t.sol` | C-O-01 … C-O-06 |

## How every test runs

1. `R-N-ZERO-DEFAULT`: read `FHEVM_DUMMY_NEXT_MANIFEST_JSON` with `vm.envOr`; `vm.skip(true)` when unset or empty.
2. `R-N-CONFIG`: `vm.skip(true)` when `public.scenario.tag` is not in the list the test names. Lists:
   - any scenario (12 tags): rows D-N-BEFORE-D and D-N-AT-F, which come before D-N-LISTED, and the guards;
   - defined scenarios (7): rows at B_N (a `listed` scenario falls under D-N-LISTED there);
   - defined without S-N-NEW-REVERT (6): B_N tests that call `addScalarEuint32` with their own scalar (G-09);
   - `partial-bump` (S-N-DUM, S-N-REAL-BUMP): D-N-PARTIAL;
   - S-N-DUM only: C-G-02.
3. Package rule (conventions.md section 4): skip under `FHEVM_SKIP_RPC_TESTS=true`.
4. `R-N-ENTRY` in memory: `setFhevmChain(public.entry.chainAlias, data)` (every field, `kmsGeneration` explicit,
   each value checked knownToF true, `R-N-NO-LEAK`), `entry = getFhevmChain(fhevmGroup, chainAlias)`; then
   `fhevm.setAnvilMirror(false)` (`R-N-NODE-READONLY`). The wrap is no longer a setting: the engine takes the
   newer-stack path by itself on a newer stack (`R-N-ENTRY`, gap 13).
   Done before the first fork of any kind: see G-04.
5. `R-N-PREFLIGHT` at each block the test uses, on the raw fork `vm.createSelectFork(entry.rpcUrl, b)`: chain id; for
   b ≥ D, code at `entry.acl` and `getVersion()` of every host contract (F-HOST-SET-014 list: ACL, FHEVMExecutor,
   HCULimit, InputVerifier, KMSVerifier, ProtocolConfig, PauserSet, KMSGeneration when non-zero) equal to
   `public.versions.<C>.B_F` on [D, U − 1] and `.B_N` on [U, ∞). Every failure is a named assertion. That raw fork is
   kept as `unprep(φ)` (`X-N-MAPPING`).
6. The row: `fhevm.createSelectFork(entry, b)` (wrapped fork `φ`), then the calls of the row.

Fork blocks: only blocks named in `public.blocks` (D0, D, S_F, U_minus_1, U, S_N, B_F, B_N) or ≤ D0, checked by a
guard (`R-N-NODE-READONLY`). Values for S-N-DUM in the manifest: D0 = 0, D = 27, S_F = 29, B_F = U − 1 = 34,
U = 35, B_N = S_N = 37 (read at run time, never hard-coded).

## Catalog

Kinds: **test**; **observation test** (asserts only the checks it lists, logs the outcome); **not testable**
(through the public API and the hooks of gap 13). "POSTPONED" in a test name or comment: the row's Tests column says
Postponed; the test exists and runs, and a failure is read against the theory (E-N-DETECTION).

### Requirements on the tests

| ID | Plan row or rule tag | Situation | Expected result | Kind |
| --- | --- | --- | --- | --- |
| C-G-01 | R-N-ZERO-DEFAULT, X-N-PUBLIC | Variable unset or empty: first step of every test. Variable set: read the JSON | Unset/empty: every test skips. Set: the keys X-N-PUBLIC lists exist (formatVersion, scenario, chainId, entry, owner, deployer, blocks, upgrade, versions, implementations, hostSet, dApp, seedF, seedN) | test (`test_manifestFromEnvironmentHoldsEveryFieldOfXnPublic`) |
| C-G-02 | R-N-CONFIG; Scenarios table; T-N-SCENARIO; D-N-LISTED / D-N-PARTIAL choice | Tag is S-N-DUM (skip otherwise) | `scenario.status` is `defined`; `properties` holds `adds-operator` and `partial-bump` | test (`test_sNDumIsADefinedPartialBumpThatAddsAnOperator`) |
| C-G-03 | R-N-NO-LEAK | Every value handed to forge-fhevm-std: the 13 entry fields, the dApp address | Each has `knownToF: true`. Enforced at run time by `_strF/_uintF/_addrF` in every test; fork blocks are the only knownToF-false values passed (allowed) | test (`test_everyValueHandedToForgeFhevmStdIsKnownToF`), plus by construction in every test |
| C-G-04 | R-N-ENTRY, T-FF-ENTRY | `setFhevmChain` then `getFhevmChain(group, alias)` | Read-back entry equals `public.entry` field by field, `kmsGeneration` included; its chain id is `public.chainId` | test (`test_entryReadBackEqualsPublicEntry`) |
| C-G-05 | R-N-NODE-READONLY, E-N-MIRROR | After `setAnvilMirror(false)`, before any fork | `anvilMirror()` false; `isForked()` false | test (`test_anvilMirrorIsOffBeforeAnyFork`) |
| C-G-06 | R-N-NODE-READONLY | Fork-block guard on D0 + 1 (between D0 and D, when D > D0 + 1), D0, D | D0 + 1 rejected; D0 and D accepted | test (`test_forkBlockGuardRejectsBlocksNotNamedInPublicBlocks`) |
| C-G-07 | R-N-PREFLIGHT, E-N-NODE-LOST | Raw fork at D0 | Chain id equals `public.chainId` (b < D: nothing more); a lost node fails with a named message | test (`test_preflightPassesAtD0`) |
| C-G-08 | R-N-PREFLIGHT | Raw fork at D | Chain id; ACL code; every host version = F values | test (`test_preflightPassesAtD`) |
| C-G-09 | R-N-PREFLIGHT | Raw fork at S_F | Same, F values | test (`test_preflightPassesAtSF`) |
| C-G-10 | R-N-PREFLIGHT | Raw forks at U − 1 and B_F | Same, F values | test (`test_preflightPassesAtUMinus1AndBF`) |
| C-G-11 | R-N-PREFLIGHT | Raw fork at U | Same, N values (executor `v0.7.0` for S-N-DUM, others unchanged; read from the manifest) | test (`test_preflightPassesAtU`) |
| C-G-12 | R-N-PREFLIGHT | Raw forks at S_N and B_N | Same, N values | test (`test_preflightPassesAtSNAndBN`) |

### Table D-N rows that apply to S-N-DUM

| ID | Plan row or rule tag | Situation | Expected result | Kind |
| --- | --- | --- | --- | --- |
| C-B-01 | D-N-BEFORE-D (Postponed until Q-N-STANDIN); R-FF-ENTRY-MATCH, R-FF-REFUSE-BY-NAME; FT-FORGE-MISMATCH (must have) | b = D0; `fhevm.createSelectFork(entry, D0)` | Refused: revert with non-empty revert data (row `mismatch`; WRAPPER-API "Refusals"); precondition: executor has no code at D0 (T-N-BLOCKS) | test (`test_postponedForkAtD0IsRefusedWithNonEmptyRevertData`) |
| C-F-01 | D-N-AT-F (Postponed until Q-N-STANDIN); row `wrap`, R-FF-WRAP; FT-FORGE-FORK-SAME (must have) | B_F; `fhevm.createSelectFork(entry, B_F)` | Not refused; `isForked`, `activeFork` = returned id, `hasProtocol`, `protocol()` = entry's ACL/executor/KMSVerifier; `IS_WRAPPER()` at the executor; `useCleartextVerifier()` false (gap 5 SDK path) | test (`test_postponedForkAtBFIsPreparedAsWrap`) |
| C-F-02 | D-N-AT-F; gap 5 which proxies (R-WRAP-WHICH), fresh contracts (R-WRAP-NEW-CONTRACTS); FT-FORGE-OWN-CODE (must have) | B_F; raw readings, then wrapped fork | At executor and HCULimit: `IS_WRAPPER()` true; slot address w ≠ deployed implementation; w has code on φ and none on the raw fork; w not persistent | test (`test_postponedAtBFOnlyExecutorAndHcuLimitAreWrapped`) |
| C-F-03 | D-N-AT-F; R-FF-WRAP, gap 5 delegation | B_F; raw readings, then wrapped fork | Code hash of every host contract and deployed implementation = raw fork's; implementation slot of every other proxy unchanged; `IMPLEMENTATION()` at the two wrapped proxies = deployed implementation | test (`test_postponedAtBFNoHostCodeIsReplaced`) |
| C-F-04 | D-N-AT-F; gap 5 footprint, static call | B_F; both forks | `owner()`, `getPauserSetAddress()` of the ACL, `getHCULimitAddress()` of the executor, `getVersion()` of every host contract equal | test (`test_postponedAtBFHostReadingsEqualTheRawFork`) |
| C-F-05 | D-N-AT-F; R-FF-OUTCOMES item 1, X-N-MAPPING | B_F; fresh account calls `setClearEuint32(7, false)` on the raw fork, then on φ | Same success; same (emitter, topic0) list of host-contract and dApp logs (G-06); `plaintextOf` of the stored handle = 7 | test (`test_postponedAtBFSetClearHasTheRawForkOutcome`) |
| C-F-06 | D-N-AT-F; gap 5 self-test, HCU readings, recording; R-FF-OUTCOMES item 3 | B_F; right after preparation, then `setClearEuint32(7, false)` | `lastHCU()` = (0, 0) after preparation; `lastHCU().transaction > 0` right after the call (G-12); `hasPlaintext(r)`, `plaintextOf(r) == 7`, `getHCU(r) > 0` | test (`test_postponedAtBFResultIsRecordedWithHcu`) |
| C-F-07 | D-N-AT-F; gap 13 input recipe; R-FF-OUTCOMES items 2, 3; R-FF-SIGNERS; FT-FORGE-OWN-PROOFS | B_F; c stores 7, then `encryptUint32(5, dApp, c)` and `addEuint32(input, proof, 5, false)` as c | Accepted; `plaintextOf(getEuint32Of(c)) == 12` | test (`test_postponedAtBFEncryptedInputAddsToStoredValue`) |
| C-F-08 | D-N-AT-F; gap 5 SDK path (R-WRAP-PRODUCTION-PATH); R-FF-OUTCOMES item 3 | B_F; c stores 11 publicly; `decryptPublic`, `decrypt(h, dApp, cKey)`, and `decrypt` with a key the ACL does not allow | Both return 11; the third reverts with non-empty revert data; `useCleartextVerifier()` false | test (`test_postponedAtBFDecryptionReturnsRecordedCleartext`) |
| C-F-09 | D-N-AT-F; R-FF-UNKNOWN, R-FF-REFUSE-BY-NAME; X-N-MAPPING (FHETest account → seedF); gap 5 HCU | B_F; seedF's stored euint32 (made at S_F) | `hasPlaintext` false; `getHCU == 0`; `decryptPublic` and `addScalarEuint32(5)` as seedF revert with non-empty revert data | test (`test_postponedAtBFSeedFValueIsRefusedAsUnknown`) |
| C-F-10 | D-N-AT-F; gap 5 life of the fork | B_F; value recorded, `vm.selectFork` raw and back; second wrapped fork and `fhevm.selectFork` back | Wrapped slot, `IS_WRAPPER`, recorded cleartext and `getHCU` kept after both round trips | test (`test_postponedAtBFStateIsKeptAcrossSelectForkRoundTrips`) |
| C-F-11 | D-N-AT-F; gap 5 snapshots | B_F; refusing policy; record 7, `fhevm.snapshotState()`, record 11, `fhevm.revertToState` | 11's handle: `hasPlaintext` false, `getHCU == 0`; 7's handle still recorded | test (`test_postponedAtBFRevertToStateForgetsLaterResults`) |
| C-N-01 | D-N-PARTIAL (Postponed until Q-N-LIFT); R-FF-READ "newer than F", row `wrap`; FT-FORGE-FORK-NEXT (must have) | B_N; `fhevm.createSelectFork(entry, B_N)` | Not refused; as C-F-01 at B_N. Expected to fail on today's code (listed case under table FF) | test (`test_postponedPartialBumpForkAtBNIsPreparedAsWrap`) |
| C-N-02 | D-N-PREPARED (Postponed until Q-N-LIFT); relies on PauserSet (gap 8) | Same call; shadowed by D-N-PARTIAL for S-N-DUM (same expectation) | Same as C-N-01 | test (`test_postponedForkAtBNIsPreparedAsWrap`) |
| C-N-03 | D-N-HOST-SET (Postponed until Q-N-LIFT, Q-N-HOST-SET; UNDEFINED until Q-N-HOST-SET accepts X-N-HOST-SET) | B_N; as C-F-02 | As C-F-02 | test (`test_postponedAtBNOnlyExecutorAndHcuLimitAreWrapped`) |
| C-N-04 | D-N-HOST-SET; R-FF-WRAP, gap 5 delegation | B_N; as C-F-03 (the deployed implementation is N's executor) | As C-F-03 | test (`test_postponedAtBNNoHostCodeIsReplaced`) |
| C-N-05 | D-N-HOST-SET; gap 5 footprint, static call | B_N; as C-F-04 | As C-F-04 (executor still reports N's version on φ) | test (`test_postponedAtBNHostReadingsEqualTheRawFork`) |
| C-N-06 | D-N-RULES (Postponed until Q-N-LIFT); R-FF-OUTCOMES item 1 (events of contracts the scenario changed: the executor) | B_N; as C-F-05 | As C-F-05 | test (`test_postponedAtBNSetClearHasTheRawForkOutcome`) |
| C-N-07 | D-N-RULES; gap 5 self-test, HCU, recording | B_N; as C-F-06 | As C-F-06 | test (`test_postponedAtBNResultIsRecordedWithHcu`) |
| C-N-08 | D-N-RULES; gap 13 input recipe; R-FF-SIGNERS | B_N; as C-F-07 | As C-F-07 | test (`test_postponedAtBNEncryptedInputAddsToStoredValue`) |
| C-N-09 | D-N-RULES; gap 5 SDK path | B_N; as C-F-08 | As C-F-08 | test (`test_postponedAtBNDecryptionReturnsRecordedCleartext`) |
| C-N-10 | D-N-RULES; gap 5 life of the fork | B_N; as C-F-10 | As C-F-10 | test (`test_postponedAtBNStateIsKeptAcrossSelectForkRoundTrips`) |
| C-N-11 | D-N-RULES; gap 5 snapshots | B_N; as C-F-11 | As C-F-11 | test (`test_postponedAtBNRevertToStateForgetsLaterResults`) |
| C-P-01 | D-N-PRE-FORK (Postponed until Q-N-LIFT); R-FF-UNKNOWN, gap 10; FT-FORGE-REFUSE-BY-NAME (must have) | B_N; seedF's value, no declaration | `hasPlaintext` false; `getHCU == 0`; `decryptPublic` and `addScalarEuint32(5)` refused, non-empty revert data | test (`test_postponedSeedFValueIsRefusedBeforeAnyDeclaration`) |
| C-P-02 | D-N-PRE-FORK; E-N-S-NEXT | B_N; seedN's value (the `dumEuint32` result made at S_N) | Same as C-P-01 | test (`test_postponedSeedNDumResultIsRefusedBeforeAnyDeclaration`) |
| C-P-03 | D-N-PRE-FORK; gap 10 | B_N; `forkUnknown(hF, 1000)`, then `addScalarEuint32(5)` as seedF | `hasPlaintext(hF)`, `plaintextOf(hF) == 1000`, result cleartext 1005 | test (`test_postponedDeclaredSeedFValueGivesTheMeaningOfTheDeclaredCleartext`) |
| C-P-04 | D-N-PRE-FORK; gap 10; E-N-S-NEXT (a library call on a next-generation result is in scope) | B_N; same on seedN's value | Same | test (`test_postponedDeclaredSeedNDumResultGivesTheMeaningOfTheDeclaredCleartext`) |
| C-P-05 | D-N-PRE-FORK; gap 10 type default | B_N; `forkUnknownDefaultEuint32(2000)`, `addScalarEuint32(5)` as seedF and as seedN | Both results have cleartext 2005 | test (`test_postponedTypeDefaultGivesTheMeaningOfTheDefault`) |
| C-P-06 | D-N-PRE-FORK; gap 10 deterministic policy | B_N; `forkUnknownDeterministic()`, same calls | `hasPlaintext(r)` true for both results | test (`test_postponedDeterministicPolicyRecordsResults`) |
| C-P-07 | D-N-PRE-FORK; R-FF-OUTCOMES item 1 (an ACL call reaching no wrapped proxy) | B_N; `isAllowed(h, dApp)` on hF and hN, raw fork then φ | Same success flag and return data on both forks (G-08) | test (`test_postponedAclIsAllowedOnPreForkHandlesKeepsTheRawOutcome`) |
| C-O-01 | D-N-S-NEXT (UNDEFINED; observation after Q-N-LIFT); next-generation call | Raw fork at B_N: `dumEuint32(3, 4, dumSelector)`; then the same on φ | Checks: R-N-PREFLIGHT at B_N (executor version = `public.versions`); on the raw fork the call succeeds and the executor emits `FheDum` (topic0 from the manifest). Logs on φ: success or revert data, `hasPlaintext(result)`, `getHCU(result)`, outcome of `addEuint32` on the result | observation test (`test_observationNextGenerationCallOnTheWrappedFork`) |
| C-O-02 | D-N-ROLL (OPEN; observation after Q-N-LIFT); gap 3 | φ at B_F, value recorded, `fhevm.rollFork(U)` | Checks: R-N-PREFLIGHT at B_F and U. Logs: roll outcome, wrapper after roll, the value recorded before, a new call after | observation test (`test_observationRollWrappedForkFromBFToU`) |
| C-O-03 | D-N-ROLL | Same with `fhevm.rollFork(B_N)` | Checks: R-N-PREFLIGHT at B_F and B_N. Logs as C-O-02 | observation test (`test_observationRollWrappedForkFromBFToBN`) |
| C-O-04 | D-N-TWO-FORKS (UNDEFINED; observation after Q-N-LIFT); gap 4 | φ_F at B_F records 7; φ_N at B_N reads it and records 11; back on φ_F reads 11's handle | Checks: R-N-PREFLIGHT at B_F and B_N. Logs `tryPlaintextOf` across forks | observation test (`test_observationValueRecordedOnOneForkReadOnTheOther`) |
| C-O-05 | Gap 5 scope, OPEN parts (`lastHCU()` in a later call; `resetHCU()`), within D-N-AT-F | B_F; two calls, `lastHCU()`, `resetHCU()`, `lastHCU()`, `getHCU(r)` | Checks: R-N-PREFLIGHT at B_F. Logs the readings | observation test (`test_observationHcuOpenPartsAtBF`) |
| C-O-06 | Gap 5 scope, OPEN parts, within D-N-RULES | Same at B_N | Checks: R-N-PREFLIGHT at B_N. Logs | observation test (`test_observationHcuOpenPartsAtBN`) |

### Rows of table D-N that do not apply to S-N-DUM

| Row | Why |
| --- | --- |
| D-N-LISTED | S-N-DUM has status `defined` (checked by C-G-02) |
| D-N-SIGNERS | Applies to S-N-SIGNER-API only (status `listed`) |
| D-N-NEW-REVERT | Applies to S-N-NEW-REVERT only |
| D-N-OTHER | The only blocks it would take (between D0 and D) are forbidden by R-N-NODE-READONLY (C-NT-08) |

### Not testable through the public API

| ID | Plan row or rule tag | Why |
| --- | --- | --- |
| C-NT-01 | R-N-NODE-READONLY "check, around a test run" | The node's block number and the code and implementation slot at the latest block need a read of the node outside a fork; forking the latest block is forbidden by the same rule, and no public API reads the node otherwise. Needs the runner |
| C-NT-02 | R-N-ZERO-DEFAULT "every suite gives the verdict it gives today" | A property of a whole run without the variable; a test sees only its own skip (C-G-01) |
| C-NT-03 | R-N-BLIND, R-N-ISOLATION, R-N-NO-INSTALL, R-N-TOOLCHAIN, R-N-NO-INFORM-F, R-N-SIM-INFO, R-N-SIM-REALISM | Requirements on the build and the process, not on forge-fhevm-std |
| C-NT-04 | R-FF-SIGNERS "a real proof of the protocol is then refused" | No proof or signature of the protocol exists for the stand-in (no gateway, Q-N-GATEWAY-FIELDS) |
| C-NT-05 | Gap 5 recording, random result | The dApp of X-N-DAPP has no random operation |
| C-NT-06 | Gap 5 self-test: no ACL permission or HCU count left; self-test refusal | The plan says no black-box test; X-N-MAPPING excludes the refusal (Postponed) |
| C-NT-07 | R-FF-WRAP ConfidentialBridge example; `getConfidentialBridgeAddress` part of the footprint | Excluded by X-N-MAPPING (mainnet only, F-MAINNET-ACL) |
| C-NT-08 | D-N-OTHER at a block between D0 and D | Forbidden fork block (R-N-NODE-READONLY) |
| C-NT-09 | Ĥ read by R-FF-READ | No observable of forge-fhevm-std tells which generation it read (text above table D-N, Q-N-SDK-BLOCKS); tests check outcomes only |
| C-NT-10 | Gap 5 fresh contracts, for recording contracts other than the wrapper | Their addresses are not observable; only the slot's wrapper is checked (C-F-02, C-N-03) |
| C-NT-11 | Gap 5 life of the fork: "forge-fhevm-std calls no `upgradeToAndCall` through a wrapper" | Not observable as such; only the wrapped slot staying unchanged across round trips is checked (C-F-10, C-N-10) |
| C-NT-12 | R-FF-TABLE / open point 9 (a host contract changed before the first call) | Nothing is defined; no row to test |
| C-NT-13 | E-N-MID-UPGRADE, E-N-PROTOCOL-BREAK, S-N-SILENT | Not built; UNDEFINED or no promise |

## Counts

| Kind | Count |
| --- | --- |
| test | 42 (C-G-01 … C-G-12, C-B-01, C-F-01 … C-F-11, C-N-01 … C-N-11, C-P-01 … C-P-07) |
| observation test | 6 (C-O-01 … C-O-06) |
| not testable through the public API | 13 (C-NT-01 … C-NT-13) |

Of the 42 tests, 30 are of rows marked Postponed (C-B-01, C-F-*, C-N-*, C-P-*); their names start with
`test_postponed`.

## Spec gaps

| ID | What is missing | Test it blocks or weakens |
| --- | --- | --- |
| G-01 | D-N-AT-F checks "the checks whose tests are written today (not Postponed)": a blind author cannot know which tests exist. The checks of gap 5 and of R-FF-WRAP/OUTCOMES/SIGNERS/UNKNOWN were used | Scope of C-F-01 … C-F-11, C-O-05 |
| G-02 | "Refused by name" (R-FF-REFUSE-BY-NAME: reason and remedy) has no promised text; WRAPPER-API only promises non-empty revert data | Only non-empty revert data is asserted in C-B-01, C-F-08, C-F-09, C-N-09, C-P-01, C-P-02 |
| G-03 | No observable of the row table FF applied (row `wrap` vs. another non-refusing row) | C-F-01, C-N-01, C-N-02 infer row `wrap` from `IS_WRAPPER()` and `protocol()` |
| G-04 | Order: R-N-PREFLIGHT says "before anything else" and X-N-MAPPING "read raw values first, then turn wrapping on", while API spec says every SDK entry refuses on fork drift after `vm.createSelectFork` (only `fhevm.createSelectFork/createFork/selectFork` are exempt). Whether `setAnvilMirror`, `setForkWrapper` and `setFhevmChain`/`getFhevmChain` count as SDK entries is not said; R-N-PREFLIGHT also needs `entry.acl`, so R-N-ENTRY must come first. The tests do R-N-ENTRY and both setters in memory, before the raw fork | Literal order of X-N-MAPPING in every test |
| G-05 | R-N-NO-LEAK vs D-N-S-NEXT: the `fheDum` selector (`knownToF: false`) reaches the wrapped executor through the dApp call that D-N-S-NEXT prescribes; whether that is "passing a value to forge-fhevm-std" is not said | C-O-01 (written as the row says) |
| G-06 | R-FF-OUTCOMES item 1 compares events "handles excepted", and gap 5 excludes events that depend on the wrapped slots or swapped signers; the spec gives no event ABI of the host contracts, so handle fields cannot be separated from clear fields | C-F-05, C-N-06 compare (emitter, topic0) only, not event data |
| G-07 | The addresses of the wrapper's recording contracts are not observable | Gap 5 fresh contracts checked for the slot's wrapper only (C-F-02, C-N-03) |
| G-08 | The ACL's `isAllowed` (named in D-N-PRE-FORK) has no signature in the spec (WRAPPER-API lists no such function) | C-P-07 uses `isAllowed(bytes32,address)` and compares raw outcomes; if the signature is wrong, both forks fail alike and the test passes vacuously |
| G-09 | X-N-PUBLIC says the reverting scalar of S-N-NEW-REVERT is in the manifest but names no key | B_N tests with `addScalarEuint32` (C-P-01 … C-P-06) exclude S-N-NEW-REVERT; no effect on S-N-DUM |
| G-10 | Under a type default or the deterministic policy, whether `hasPlaintext(h)` or `plaintextOf(h)` of the unknown handle itself answers is not said (only results computed from h) | C-P-05, C-P-06 assert on results only |
| G-11 | Whether a value declared with `forkUnknown` makes `decryptPublic(h)` succeed is not said | No assertion on decryption after a declaration (C-P-03, C-P-04) |
| G-12 | "`lastHCU().transaction > 0` right after that call" vs the OPEN "`lastHCU()` read in a later call than the one that set it": in a forge test (one transaction) the boundary between the two is not defined | C-F-06, C-N-07 assert the reading immediately after the call; later readings are only observed (C-O-05, C-O-06) |
| G-13 | X-N-PUBLIC lists key names as normative, but several keys the tests need are not listed (`blocks.U_minus_1`, `blocks.B_F`, `scenarioParameters.dumSelector`, `scenario.addedEvents[0].topic0`, `scenario.status`, `versions.<C>.B_F/B_N`); the tests use the keys of the given manifest | Every test, if the key names change |
| G-14 | Q-N-GROUP: whether an alias absent from `foundry.toml` (`dummy_next`) works with `setFhevmChain`/`getFhevmChain` is unverified; option (a) (testnet entry with a KMSGeneration on chain 900015) contradicts R-TOPO-CANONICAL-ONLY's example | Every test; C-G-04 shows it first |
| G-15 | D-N-PREPARED relies on PauserSet, never bumped, not stopping R-FF-READ; whether F's tables hold PauserSet's version is unverified (gap 8) | C-N-01, C-N-02 (asserted as the plan's expectation) |
| G-16 | `entry.rpcUrl` is a local node URL; conventions.md forbids forking `localhost` and hard-coding ports unless the caller provides a runner. The URL comes from the manifest (never hard-coded) | Every test needs the runner of DUMMY-NEXT procedure step 7 |
| G-17 | D-N-ROLL and D-N-TWO-FORKS list no check of their own beyond R-N-PREFLIGHT; what the observation should log is not listed | C-O-02 … C-O-04 log a chosen set |
| G-18 | D-N-AT-F is "any" scenario, including `listed` ones whose manifest shape is unknown | C-B-01, C-F-* name all 12 tags; a listed scenario's manifest may lack keys they read |
