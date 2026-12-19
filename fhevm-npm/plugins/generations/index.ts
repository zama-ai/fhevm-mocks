import { decideGener01, decideGener02, decideGener03, decideGener05 } from '../../base/checks/generations-rules.ts';
import type { RepoRulesPlugin } from '../contract.ts';

/** Built-in Generations plugin: generic multi-generation family management (no repo-specific config faces). */
export const generationsPlugin: RepoRulesPlugin = {
  name: 'generations',
  tier: 'builtin',
  enabled: (manifest) => manifest.generations !== undefined,
  books: [{ prefix: 'GENE', name: 'generations' }],
  deciders: {
    'GENER-01': (input) => decideGener01(input.workspaceRoot, input.manifest),
    'GENER-02': () => decideGener02(),
    'GENER-03': (input) => decideGener03(input.workspaceRoot, input.manifest),
    'GENER-05': () => decideGener05(),
  },
};
