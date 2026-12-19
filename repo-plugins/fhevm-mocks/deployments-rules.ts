import type { SubRuleId, Violation } from '../../fhevm-npm/engine/base/diagnostics.ts';
import { errorMessage } from '../../fhevm-npm/engine/base/test-engine/utils.ts';
import {
  type DeploymentsGit,
  inspectDeploymentRecords,
  inspectFrozenRecords,
  realDeploymentsGit,
} from './deployments.ts';
import type { RuleDecision } from '../../fhevm-npm/engine/base/checks/vendoring-rules.ts';

/**
 * Classifies one violation of `inspectDeploymentRecords` into its `DEPLR-01`, `DEPLR-02`, or `DEPLR-03` sub-rule.
 */
function classifyConsistencyViolation(violation: Violation): SubRuleId {
  const { message } = violation;

  // DEPLR-01: folder layout and naming
  if (
    message.startsWith('the chain folder ') ||
    message.includes('is neither a stack folder nor ') ||
    message.startsWith('mixes a legacy flat record') ||
    message.includes('is not an event folder ')
  ) {
    return 'DEPLR-01.1';
  }
  if (
    message.startsWith('holds no event folder') ||
    message.includes('has sequence ') ||
    message.startsWith('the first event is ') ||
    message.includes('a stack has exactly one deploy')
  ) {
    return 'DEPLR-01.2';
  }
  if (message.includes('is not an attempt folder ') || message.includes('in an aborted attempt:')) {
    return 'DEPLR-01.3';
  }

  // DEPLR-03: stack history & previous links
  if (
    message.startsWith('an upgrade moves exactly one generation up:') ||
    message.startsWith('a hotfix stays in its generation with a higher patch:') ||
    message.startsWith('dated ') ||
    message.startsWith('its defining transaction (block ')
  ) {
    return 'DEPLR-03.1';
  }
  if (message.includes('previous') || message.startsWith('cannot check the link to ')) {
    return violation.packageKey.includes('/aborted/') ? 'DEPLR-03.3' : 'DEPLR-03.2';
  }

  // DEPLR-02: completeness/hygiene (.1), identity (.2), chain dating (.3)
  if (message.includes('event.json') || message.startsWith('the folder is dated ')) {
    return 'DEPLR-02.3';
  }
  if (
    message.includes(': deploymentId is ') ||
    message.includes(': admin ') ||
    message.includes(': chainId is ') ||
    message.includes(': version is ') ||
    message.includes(': packageVersion ')
  ) {
    return 'DEPLR-02.2';
  }

  return 'DEPLR-02.1';
}

function decideConsistencyFor(
  workspaceRoot: string,
  rulePrefix: 'DEPLR-01.' | 'DEPLR-02.' | 'DEPLR-03.',
): RuleDecision {
  const inspection = inspectDeploymentRecords(workspaceRoot);
  const violations: Violation[] = [];
  for (const v of inspection.violations) {
    const subRule = classifyConsistencyViolation(v);
    if (subRule.startsWith(rulePrefix)) {
      violations.push({ ...v, subRule });
    }
  }
  return { violations, undecided: [] };
}

export function decideDeplr01(workspaceRoot: string): RuleDecision {
  return decideConsistencyFor(workspaceRoot, 'DEPLR-01.');
}

export function decideDeplr02(workspaceRoot: string): RuleDecision {
  return decideConsistencyFor(workspaceRoot, 'DEPLR-02.');
}

export function decideDeplr03(workspaceRoot: string): RuleDecision {
  return decideConsistencyFor(workspaceRoot, 'DEPLR-03.');
}

export type DecideDeplr04Options = {
  readonly base?: string | undefined;
  readonly git?: DeploymentsGit | undefined;
};

/**
 * DEPLR-04: immutability of landed records (.1, personDecides -> stop) and pure-move relocation of legacy flat
 * records (.2), against a base ref. Without `--base`, .1 and .2 are undecided. DEPLR-04.3 is decided by its prompt.
 */
export function decideDeplr04(workspaceRoot: string, options: DecideDeplr04Options = {}): RuleDecision {
  if (options.base === undefined || options.base === '') {
    return {
      violations: [],
      undecided: ['DEPLR-04.1 and DEPLR-04.2 need --base-ref <ref> to compare against the merge base'],
    };
  }

  try {
    const inspection = inspectFrozenRecords(options.base, options.git ?? realDeploymentsGit(workspaceRoot));
    const violations: Violation[] = inspection.violations.map((v) => {
      const isRelocation =
        v.message.includes('legacy flat record') ||
        v.message.includes('flat record') ||
        v.message.includes('relocated record') ||
        v.message.includes('relocate the whole');
      if (isRelocation) return { ...v, subRule: 'DEPLR-04.2' };
      return { ...v, subRule: 'DEPLR-04.1', personDecides: true };
    });
    return { violations, undecided: [] };
  } catch (error) {
    return {
      violations: [],
      undecided: [errorMessage(error)],
    };
  }
}
