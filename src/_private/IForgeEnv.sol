// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

// Forge's own cheatcode address, `address(uint160(uint256(keccak256("hevm cheat code"))))`: forge places code
// there for the duration of a run, visible from EVERY contract — the test, a field initializer, a contract a
// factory created — and nothing anyone can deploy to on a real chain (no key, no CREATE preimage). Inlined
// rather than imported from forge-std, so a dApp compiled against `config/DebugZamaConfig.sol` pulls in no test
// library; the SDK's offline suite asserts it equals forge-std's `VM_ADDRESS`. This file imports nothing, for the
// same reason.
address constant FORGE_VM_ADDRESS = address(uint160(uint256(keccak256("hevm cheat code"))));

// The one cheatcode `config/DebugZamaConfig.sol` uses, declared here for the same reason the address is inlined.
interface IForgeEnv {
    function envOr(string calldata name, string calldata defaultValue) external view returns (string memory);
}
