import type { Chain } from './inventory.ts';
import type { ResolvedTest } from './selection.ts';

/**
 * One line per test: its selection state, its ID, and its chains.
 */
export function selectionLines(resolved: readonly ResolvedTest[]): readonly string[] {
  const stateWidth = Math.max(0, ...resolved.map((entry: ResolvedTest) => entry.state.length));
  const idWidth = Math.max(0, ...resolved.map((entry: ResolvedTest) => entry.id.length));

  return resolved.map((entry: ResolvedTest) => {
    const chains = entry.test.chains.map(_describeChain).join(', ');

    const line = `${entry.state.padEnd(stateWidth)}  ${entry.id.padEnd(idWidth)}  ${chains === '' ? 'no chain' : chains}`;

    return entry.state === 'unavailable' ? `${line}  not set: ${(entry.missingVariables ?? []).join(', ')}` : line;
  });
}

function _describeChain(chain: Chain): string {
  return [`${chain.chainid}/${chain.fhevm}/${chain.runtime}`, ..._chainDetails(chain)].join(' ');
}

function _chainDetails(chain: Chain): readonly string[] {
  switch (chain.runtime) {
    case 'anvil':
    case 'hardhat-node':
      return [`startedBy=${chain.startedBy}`, `fresh=${String(chain.fresh)}`];
    case 'remote':
      return [`wallet=${String(chain.wallet)}`];
    case 'forge-fork':
      return chain.block === undefined ? [] : [`block=${String(chain.block)}`];
    case 'forge':
    case 'hardhat':
      return [];
  }
}
