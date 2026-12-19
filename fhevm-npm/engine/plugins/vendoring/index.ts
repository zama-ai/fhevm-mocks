import { decideUpstream } from '../../base/bump-vendored.ts';
import {
  decideVendoringDeclaration,
  missingDigestUndecided,
  vendoredOriginViolations,
} from '../../base/checks/vendoring-rules.ts';
import type { RepoRulesPlugin } from '../contract.ts';

/** Built-in Vendoring plugin: manages local and pinned vendored copies (VEND). */
export const vendoringPlugin: RepoRulesPlugin = {
  name: 'vendoring',
  tier: 'builtin',
  books: [{ prefix: 'VEND', name: 'vendoring' }],
  deciders: {
    'VENDR-01': (input) => decideVendoringDeclaration(input.workspaceRoot, input.manifest),
    'VENDR-02': (input) => ({
      violations: vendoredOriginViolations(input.workspaceRoot, input.manifest),
      undecided: missingDigestUndecided(input.manifest, 'VENDR-02.2'),
    }),
    'VENDR-03': (input) => {
      const decision = decideUpstream(input.workspaceRoot, input.manifest, input.upstream);
      const missing = missingDigestUndecided(input.manifest, 'VENDR-03.3');
      return missing.length === 0
        ? decision
        : { violations: decision.violations, undecided: [...decision.undecided, ...missing] };
    },
  },
};
