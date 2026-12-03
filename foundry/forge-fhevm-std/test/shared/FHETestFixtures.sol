// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

/**
 * @notice The `FHETest` contracts the fork suites read on live chains: where each one is, and the account
 *         its values were set for.
 *
 * @dev THE ONE PLACE these addresses are written for the tests. Each `FHETest` is test/fheTest/FHETest.sol
 *      (`FHETestv2`), deployed and seeded by test/fheTest/deploy.sh, which prints the address and the
 *      account at the end of a run. After a redeployment, change the address and the block here, and the
 *      record in test/fheTest/README.md.
 *
 * @dev `SENDER` IS PART OF THE FIXTURE. `initFheTest` mints the handles of the account that calls it, so a
 *      suite that reads them must name that account: another address finds no handle.
 *
 * @dev A SUITE MUST FORK AT OR AFTER `*_SEEDED_AT`. Before that block the contract does not exist, or holds
 *      nothing for `SENDER`. A block that the inventory pins (`"block"` in ALL_TESTS.json) is checked
 *      against these by hand.
 */
library FHETestFixtures {
    /// @dev The account that deployed and seeded every `FHETest` below.
    address internal constant SENDER = 0x37AC010c1c566696326813b840319B58Bb5840E4;

    /// @dev Sepolia (chain 11155111), testnet stack.
    address internal constant SEPOLIA = 0x6Bc47f6A33c0E04235f79e1Fc9A3cCD6e7Bbb5fc;
    uint256 internal constant SEPOLIA_SEEDED_AT = 11_772_023;

    /// @dev Ethereum mainnet (chain 1), mainnet stack.
    address internal constant MAINNET = 0x8F0E615b49b260FC746A3a1ee265BF5F5E594a38;
    uint256 internal constant MAINNET_SEEDED_AT = 26_551_504;

    /// @dev BNB Smart Chain (chain 56), mainnet stack. The same address as on BNB Smart Chain testnet: the
    ///      same account created both contracts at the same nonce.
    address internal constant BNB_SMART_CHAIN = 0x7553CB9124f974Ee475E5cE45482F90d5B6076BC;
    uint256 internal constant BNB_SMART_CHAIN_SEEDED_AT = 137_237_520;

    /// @dev BNB Smart Chain testnet (chain 97), testnet stack.
    address internal constant BNB_SMART_CHAIN_TESTNET = 0x7553CB9124f974Ee475E5cE45482F90d5B6076BC;
    uint256 internal constant BNB_SMART_CHAIN_TESTNET_SEEDED_AT = 144_852_509;
}
