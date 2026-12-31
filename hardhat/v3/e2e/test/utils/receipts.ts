/**
 * The receipt, or an error when it is `null`: `tx.wait()` is typed `| null` for the zero-confirmation case,
 * which these tests never ask for.
 */
// eslint-disable-next-line fhevm-devex/no-null-type -- the type of ethers
export function requireReceipt<T>(receipt: T | null): T {
  // Generic on purpose: naming ethers' receipt type would make `ethers` a direct dependency of the suite.
  if (receipt === null) {
    throw new Error('Expected a transaction receipt');
  }
  return receipt;
}
