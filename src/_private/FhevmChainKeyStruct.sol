// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

// One entry of the chain table of `StdFhevmChains`: its group and its alias. The table keeps every key it was
// given, in insertion order, so that the table can be walked: a mapping cannot be.
struct FhevmChainKey {
    string fhevmGroup;
    string chainAlias;
}
