// An ethers-`Interface`-shaped view of one FHEVM contract's custom errors, built on viem. It is what
// `revertedWithCustomErrorArgs` hands to chai's `revertedWithCustomError`, which reads exactly
// `getError(nameOrSelector)` and `decodeErrorResult(fragment, data)` — no ethers needed.

import type { Abi, Hex } from 'viem';
import type { FhevmErrorFragment, FhevmErrorInterface } from '../../types-p.js';
import type { FhevmContractWrapper } from '../contracts.js';
import { decodeErrorResult, toFunctionSelector } from 'viem';
import { formatAbiItem } from 'viem/utils';

type AbiItem = Abi[number];
type AbiError = Extract<AbiItem, { type: 'error' }>;
type Fragment = FhevmErrorFragment & { readonly item: AbiError };

export function createErrorInterface(wrapper: FhevmContractWrapper): FhevmErrorInterface {
  const fragments: Fragment[] = wrapper.abi
    .filter((item: AbiItem): item is AbiError => item.type === 'error')
    .map((item: AbiError) => ({
      item,
      name: item.name,
      inputs: item.inputs,
      selector: toFunctionSelector(formatAbiItem(item)),
    }));

  // eslint-disable-next-line fhevm-devex/no-null-type
  const getError = (key: string): Fragment | null =>
    fragments.find((f: Fragment) => f.name === key || f.selector.toLowerCase() === key.toLowerCase()) ?? null;

  return {
    getError,
    decodeErrorResult(fragment: FhevmErrorFragment, data: Hex) {
      const found = getError(fragment.selector);
      if (found === null) throw new Error(`Unknown custom error '${fragment.name}' for ${wrapper.name}.`);
      const { args } = decodeErrorResult({
        abi: [found.item],
        data,
      });
      const values = [...args];
      // chai's matcher walks the result the ethers way, through `toArray()`.
      return Object.assign(values, { toArray: () => [...values] });
    },
  };
}
