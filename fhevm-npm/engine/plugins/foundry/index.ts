import { decideToolr02 } from '../../base/checks/tooling-rules.ts';
import type { RepoRulesPlugin } from '../contract.ts';

/** Built-in Foundry plugin: activated when `npm-manifest.json#foundry` is present. */
export const foundryPlugin: RepoRulesPlugin = {
  name: 'foundry',
  tier: 'builtin',
  enabled: (manifest) => manifest.foundry !== undefined,
  deciders: {
    'TOOLR-02': (input) => decideToolr02(input.workspaceRoot, input.manifest),
  },
};
