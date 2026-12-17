import type { NpmManifest, NpmManifestIssue } from '../manifest.ts';
import type { TopologySubRuleId, Violation } from '../base/diagnostics.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { celFacts } from '../base/cel/facts.ts';
import { celFindings, readCelRules } from '../base/cel/rules.ts';
import { validateWorkspaces } from '../base/checks/workspaces.ts';
import { inspectInventory } from '../base/checks/inventory.ts';
import { validatePackageNames } from '../base/checks/package-names.ts';
import { validateOwnership } from '../base/checks/ownership.ts';
import { validatePackageJson } from '../base/checks/package-json.ts';
import { validateScripts } from '../base/checks/scripts.ts';
import { validatePublishedForgeScripts } from '../base/checks/foundry.ts';
import { isJsonObject } from '../base/json.ts';
import { loadPackages } from '../base/npm.ts';
import { errorMessage } from '../base/test-engine/utils.ts';
import { npmManifestIssues, parseNpmManifest } from '../manifest.ts';

// `check --rule <ID>`: the findings of one topology rule, each under its sub-rule ID. It runs the validators that
// cover the rule (A1) and the CEL rules of its sub-rules, keeps the violations they tag with a sub-rule of the rule (A2), still runs them on the
// manifest as written when the loader rejects it (A3), and reports a loader rejection under the sub-rule that owns
// it (A4). Exit 0: the rule holds. Exit 1: findings. Exit 2: not decided, the reason on stderr.

export type CheckRuleInput = {
  readonly workspaceRoot: string;
  readonly ruleId: string;
};

export type CheckRuleResult = {
  /** One line per finding: `<sub-rule ID> <path>: <message>`. */
  readonly findings: readonly string[];
  /** Why the rule, or part of it, is not decided. */
  readonly undecided: readonly string[];
  readonly exitCode: 0 | 1 | 2;
};

type RuleChecksInput = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
};

type RouteIssueInput = {
  readonly issue: NpmManifestIssue;
  readonly manifest: Record<string, unknown>;
};

const RULE_ID = /^TOPOR-\d{2}$/;

/** The validators of each rule that the CLI checks. Each tags the violations it emits with their sub-rule. */
const RULE_CHECKS: Readonly<Record<string, (input: RuleChecksInput) => readonly Violation[]>> = {
  'TOPOR-01': (input: RuleChecksInput) => inspectInventory(input.workspaceRoot, input.manifest).violations,
  'TOPOR-03': (input: RuleChecksInput) => validateWorkspaces(loadPackages(input.workspaceRoot, input.manifest)),
  'TOPOR-04': (input: RuleChecksInput) => validatePackageNames(loadPackages(input.workspaceRoot, input.manifest)),
  'TOPOR-05': (input: RuleChecksInput) => {
    const packages = loadPackages(input.workspaceRoot, input.manifest);

    return [
      ...validateOwnership(packages),
      ...validatePackageJson(packages, input.manifest.packageJson),
      ...validateScripts(packages),
      ...validatePublishedForgeScripts(input),
    ];
  },
};

/** The rules that no CLI check covers yet, with the script that checks them meanwhile. */
const RULES_NOT_IN_THE_CLI: Readonly<Record<string, string>> = {
  'TOPOR-02': 'node --experimental-strip-types --no-warnings rules/topology/checks/TOPOR-02.check.mjs <root> .',
  'TOPOR-06': 'rules/topology/checks/TOPOR-06.check.sh <root>',
};

const PRIVATE_DEVELOPMENT_PRIVATE = /^(dev|shared-helper|internal-consumer) must set private: true$/;

/**
 * Runs the checks of one topology rule and returns its findings, what stays undecided, and the exit code.
 */
export function checkRule(input: CheckRuleInput): CheckRuleResult {
  const { ruleId } = input;

  if (!RULE_ID.test(ruleId)) {
    return undecided(`'${ruleId}' is not the ID of a topology rule, such as TOPOR-05`);
  }

  const script = RULES_NOT_IN_THE_CLI[ruleId];
  if (script !== undefined) return undecided(`no CLI check covers ${ruleId} yet: run ${script}`);

  let celRules: ReturnType<typeof readCelRules>;
  try {
    celRules = readCelRules(input.workspaceRoot).filter((rule) => rule.id.startsWith(`${ruleId}.`));
  } catch (error) {
    return undecided(`the CEL rules cannot be read, so ${ruleId} is not decided: ${errorMessage(error)}`);
  }
  const checks = RULE_CHECKS[ruleId] ?? (celRules.length > 0 ? () => [] : undefined);
  if (checks === undefined) return undecided(`${ruleId} is not a rule of rules/topology/rules/`);

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(join(input.workspaceRoot, 'npm-manifest.json'), 'utf8')) as unknown;
  } catch (error) {
    return undecided(`npm-manifest.json cannot be read as JSON, so ${ruleId} is not decided: ${errorMessage(error)}`);
  }
  if (!isJsonObject(raw)) return undecided(`npm-manifest.json is not a JSON object, so ${ruleId} is not decided`);

  const issues = npmManifestIssues(raw);
  const manifest = issues.length === 0 ? parseNpmManifest(raw) : (raw as unknown as NpmManifest);
  const findings: string[] = [];
  const reasons: string[] = [];

  for (const issue of issues) {
    const subRule = loaderIssueSubRule({
      issue,
      manifest: raw,
    });
    if (subRule?.startsWith(`${ruleId}.`) === true) {
      findings.push(`${subRule} ./npm-manifest.json: ${manifestPath(issue.path)}: ${issue.message}`);
    }
  }

  try {
    const cel = celRules.length === 0 ? [] : celFindings(celRules, celFacts(input.workspaceRoot, manifest));
    for (const violation of [...checks({ workspaceRoot: input.workspaceRoot, manifest }), ...cel]) {
      if (violation.subRule?.startsWith(`${ruleId}.`) !== true) continue;

      // A CEL finding's message starts with its sub-rule, which the line already starts with.
      const message = violation.message.startsWith(`${violation.subRule}: `)
        ? violation.message.slice(violation.subRule.length + 2)
        : violation.message;
      findings.push(`${violation.subRule} ${violation.packageKey}: ${message}`);
    }
  } catch (error) {
    const where = issues.length === 0 ? '' : ' on the manifest as written, which the loader rejects';
    reasons.push(`the checks of ${ruleId} could not run${where}: ${errorMessage(error)}`);
  }

  const unique = [...new Set(findings)];

  return {
    findings: unique,
    undecided: reasons,
    exitCode: unique.length > 0 ? 1 : reasons.length > 0 ? 2 : 0,
  };
}

/**
 * Prints the findings of one topology rule on stdout and what stays undecided on stderr; returns the exit code.
 */
export function checkRuleCommand(input: CheckRuleInput): number {
  const result = checkRule(input);

  for (const line of result.findings) console.log(line);
  for (const reason of result.undecided) console.error(`not decided: ${reason}`);

  return result.exitCode;
}

/**
 * The topology sub-rule that owns a rejection of the loader, or undefined when none does (A4).
 */
export function loaderIssueSubRule(input: RouteIssueInput): TopologySubRuleId | undefined {
  const { path, message } = input.issue;

  if (path[0] === 'generations' && message.endsWith('is not a manifest package')) return 'TOPOR-01.4';
  if (path[0] !== 'packages' || path.length < 3) return undefined;

  const field = path[2];
  if (field === 'member') return 'TOPOR-03.3';
  if (field === 'consumerTests' && message.endsWith('is not a manifest package')) return 'TOPOR-01.4';
  if (field === 'name' && message.endsWith('names must end in -dev')) return 'TOPOR-04.1';
  if (field === 'private' && PRIVATE_DEVELOPMENT_PRIVATE.test(message)) return 'TOPOR-04.2';

  if (field === 'publishedRelPath') {
    const ownsNoPayload = message === 'a dev package must identify its published payload';
    const notPkg = message === 'a dev package payload path must end in /pkg';
    return ownsNoPayload || notPkg ? 'TOPOR-05.1' : undefined;
  }

  if (field === 'memberOf') {
    if (message === 'a member must live inside its installation root') return 'TOPOR-03.5';
    if (!message.endsWith('is not a workspace-root entry')) return undefined;

    // A memberOf that names no key breaks TOPOR-01.4; one that names an entry of another kind, TOPOR-03.5.
    const packages = isJsonObject(input.manifest['packages']) ? input.manifest['packages'] : {};
    const entry = packages[path[1] ?? ''];
    const memberOf = isJsonObject(entry) ? entry['memberOf'] : undefined;
    return typeof memberOf === 'string' && Object.hasOwn(packages, memberOf) ? 'TOPOR-03.5' : 'TOPOR-01.4';
  }

  return undefined;
}

function undecided(reason: string): CheckRuleResult {
  return {
    findings: [],
    undecided: [reason],
    exitCode: 2,
  };
}

/**
 * A path in the manifest as JavaScript writes it: `packages["./common"].memberOf`.
 */
function manifestPath(path: readonly string[]): string {
  return path
    .map((segment: string) => (/^[A-Za-z_$][\w$]*$/.test(segment) ? `.${segment}` : `[${JSON.stringify(segment)}]`))
    .join('')
    .replace(/^\./, '');
}
