// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

// NOT A COPY. Upstream generates this file at deployment (host-contracts/addresses/, not in git). These are the
// constants the copied contracts import. The test places the next-generation ProtocolConfig, ACL, FHEVMExecutor and
// InputVerifier at their address; `hcuLimitAdd`, `pauserSetAdd` and `confidentialBridgeAdd` name no contract:
// `verifyInput` reads none of them, and the ACL compares `confidentialBridgeAdd` to its caller only.
// The copied contracts import these names, as upstream spells them.
// forge-lint: disable-start(screaming-snake-case-const)
address constant protocolConfigAdd = 0x00000000000000000000000000000000c0Ff1C00;
address constant aclAdd = 0x00000000000000000000000000000000000AC100;
address constant fhevmExecutorAdd = 0x00000000000000000000000000000000000E8ec0;
address constant inputVerifierAdd = 0x0000000000000000000000000000000000017e10;
address constant hcuLimitAdd = 0x0000000000000000000000000000000000000ac1;
address constant pauserSetAdd = 0x000000000000000000000000000000000000fa05;
address constant confidentialBridgeAdd = 0x00000000000000000000000000000000000B7D6e;
// forge-lint: disable-end(screaming-snake-case-const)
