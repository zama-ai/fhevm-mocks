// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

// The version of the user decryption permit that `StdFhevmDecrypt` signs, and the only one it reads back.
uint8 constant PERMIT_VERSION_V1 = 1;

// The longest validity of a user decryption permit, in days: the KMS refuses a longer one.
uint256 constant MAX_USER_DECRYPT_DURATION_DAYS = 365;
