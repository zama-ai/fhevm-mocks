import type { NpmManifest, NpmManifestIssue } from '../manifest.ts';
import type { SubRuleId, Violation } from '../base/diagnostics.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type UpstreamReaders, decideUpstream } from '../base/bump-vendored.ts';
import { celFacts } from '../base/cel/facts.ts';
import { celFindings, readCelRules } from '../base/cel/rules.ts';
import { inspectDistributionGuards } from '../base/checks/distribution-guards.ts';
import { inspectNpmEqualsGit } from '../base/checks/npm-equals-git.ts';
import { inspectExists, inspectGit, inspectNpm, inspectSoldeer } from '../base/checks/destinations.ts';
import { inspectGitSync } from '../base/two-way.ts';
import { inspectInventory } from '../base/checks/inventory.ts';
import { inspectPathFormsInWorkspace } from '../base/checks/path-forms.ts';
import { REVIEWED_FILE, validateRepositoryRootUse } from '../base/checks/repository-root-use.ts';
import {
  type RuleDecision,
  decideVendoringDeclaration,
  vendoredOriginViolations,
} from '../base/checks/vendoring-rules.ts';
import { isJsonObject } from '../base/json.ts';
import type { Packer } from '../base/publish-pack.ts';
import { decideVersr01, decideVersr02, decideVersr03, decideVersr04 } from '../base/checks/versioning-rules.ts';
import {
  decideLockr01,
  decideLockr02,
  decideLockr03,
  decideLockr04,
  decideLockr05,
} from '../base/checks/lockfiles-rules.ts';
import {
  decidePkgfr01,
  decidePkgfr02,
  decidePkgfr03,
  decidePkgfr04,
  decidePkgfr05,
} from '../base/checks/package-json-rules.ts';
import { regLookup } from '../base/reg.ts';
import { errorMessage } from '../base/test-engine/utils.ts';
import { npmManifestIssues, parseNpmManifest } from '../manifest.ts';

// `check --rule <ID>`: the findings of one rule of any book, each under its sub-rule ID. It runs the validators that
// cover the rule (A1) and the CEL rules of its sub-rules, keeps the violations they tag with a sub-rule of the rule (A2), still runs them on the
// manifest as written when the loader rejects it (A3), and reports a loader rejection under the sub-rule that owns
// it (A4). Exit 0: the rule holds. Exit 1: findings. Exit 2: not decided, the reason on stderr.

export type CheckRuleInput = {
  readonly workspaceRoot: string;
  readonly ruleId: string;
  /** The rule books and their kinds; absent for those of the validator's repository. */
  readonly books?: RuleBooks | undefined;
  /** How VENDR-03 reads upstream and forge; absent for the real readers. */
  readonly upstream?: UpstreamReaders | undefined;
  /** VERSR-03 only (`--pack`): packs each npm-published package, so its tarball is judged instead of its render. */
  readonly pack?: Packer | undefined;
};

/** Where the rule books and the `reg-<kind>/KIND.json` files live. */
export type RuleBooks = {
  readonly rulesRoot: string;
  readonly kindsRoot: string;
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
  readonly upstream?: UpstreamReaders | undefined;
  readonly pack?: Packer | undefined;
};

type RouteIssueInput = {
  readonly issue: NpmManifestIssue;
  readonly manifest: Record<string, unknown>;
};

/** A rule of any book, as TOPOR-05, NR-42a, NR-110 or R-01: its head ends in R, the letter of the rules kind. */
const RULE_ID = /^[A-Z]*R-\d{2,3}[a-z]?$/;

/**
 * The validators of each rule that the CLI checks. Each tags the violations it emits with their sub-rule, and says
 * why a part of the rule is not decided.
 */
const RULE_CHECKS: Readonly<Record<string, (input: RuleChecksInput) => RuleDecision | Promise<RuleDecision>>> = {
  'TOPOR-01': (input: RuleChecksInput) => decided(inspectInventory(input.workspaceRoot, input.manifest).violations),
  'TOPOR-06': (input: RuleChecksInput) =>
    decided(
      validateRepositoryRootUse({
        workspaceRoot: input.workspaceRoot,
        reviewed: readFileSync(join(VALIDATOR_REPOSITORY, REVIEWED_FILE), 'utf8').split('\n').filter(Boolean),
      }),
    ),
  'VENDR-01': (input: RuleChecksInput) => decideVendoringDeclaration(input.workspaceRoot, input.manifest),
  'VENDR-02': (input: RuleChecksInput) => decided(vendoredOriginViolations(input.workspaceRoot, input.manifest)),
  'VENDR-03': (input: RuleChecksInput) => decideUpstream(input.workspaceRoot, input.manifest, input.upstream),
  // The schema's findings on its fields are the loader's rejections, routed by loaderIssueSubRule (A4); the loader and
  // the schema reject the same values (TOPOR-02.5).
  'DISTR-01': () => decided([]),
  'DISTR-06': (input: RuleChecksInput) => inspectDistributionGuards(input.workspaceRoot, input.manifest),
  'DISTR-07': (input: RuleChecksInput) => inspectNpmEqualsGit(input.workspaceRoot, input.manifest),
  // DISTR-08 to DISTR-11 read the destinations over the network, read-only; an unreachable one is not decided.
  'DISTR-08': (input: RuleChecksInput) => inspectExists(input.workspaceRoot, input.manifest),
  'DISTR-09': (input: RuleChecksInput) => inspectNpm(input.workspaceRoot, input.manifest),
  'DISTR-10': (input: RuleChecksInput) => inspectSoldeer(input.workspaceRoot, input.manifest),
  'DISTR-11': (input: RuleChecksInput) => inspectGit(input.workspaceRoot, input.manifest),
  'DISTR-12': (input: RuleChecksInput) => inspectGitSync(input.workspaceRoot, input.manifest),
  'VERSR-01': (input: RuleChecksInput) => decideVersr01(input.workspaceRoot, input.manifest),
  'VERSR-02': (input: RuleChecksInput) => decideVersr02(input.workspaceRoot, input.manifest),
  'VERSR-03': (input: RuleChecksInput) =>
    decideVersr03(input.workspaceRoot, input.manifest, input.pack === undefined ? {} : { packer: input.pack }),
  'VERSR-04': (input: RuleChecksInput) => decideVersr04(input.workspaceRoot, input.manifest),
  'LOCKR-01': (input: RuleChecksInput) => decideLockr01(input.workspaceRoot, input.manifest),
  'LOCKR-02': (input: RuleChecksInput) => decideLockr02(input.workspaceRoot),
  'LOCKR-03': (input: RuleChecksInput) => decideLockr03(input.workspaceRoot, input.manifest),
  'LOCKR-04': (input: RuleChecksInput) => decideLockr04(input.workspaceRoot, input.manifest),
  // LOCKR-05 reads the network, read-only: a malware list or a publish time it cannot read is not decided.
  'LOCKR-05': (input: RuleChecksInput) => decideLockr05(input.workspaceRoot),
  'PKGFR-01': (input: RuleChecksInput) => decidePkgfr01(input.workspaceRoot, input.manifest),
  'PKGFR-02': (input: RuleChecksInput) => decidePkgfr02(input.workspaceRoot, input.manifest),
  'PKGFR-03': (input: RuleChecksInput) => decidePkgfr03(input.workspaceRoot, input.manifest),
  'PKGFR-04': (input: RuleChecksInput) => decidePkgfr04(input.workspaceRoot, input.manifest),
  'PKGFR-05': (input: RuleChecksInput) => decidePkgfr05(input.workspaceRoot, input.manifest),
};

/** The findings of checks that decide all of their part of the rule. */
function decided(violations: readonly Violation[]): RuleDecision {
  return { violations, undecided: [] };
}

/** The repository of this validator, which holds the reviewed list of TOPOR-06.1, whatever the root it checks. */
const VALIDATOR_REPOSITORY = join(import.meta.dirname, '..', '..');

/** The rule books and their kinds, in the validator's repository: they say which IDs are rules. */
const BOOKS: RuleBooks = {
  rulesRoot: join(VALIDATOR_REPOSITORY, 'rules'),
  kindsRoot: join(VALIDATOR_REPOSITORY, '.claude', 'skills'),
};

/** The `issues` list of an entry's front matter, one `  - <ID>` line per issue. */
const ISSUES_FIELD = /^issues:\n((?: {2}- .+\n?)+)/m;

const PRIVATE_DEVELOPMENT_PRIVATE = /^(dev|shared-helper|internal-consumer) must set private: true$/;

/** The loader's rejections of a `vendored` element that break its declaration (VENDR-01.1), not a field's form. */
const VENDORED_DECLARATION_ISSUES: readonly RegExp[] = [
  /^only a pinned copy can take its content from a deployed tree$/,
  /^deployedFromOlder needs deployed$/,
  /^.+ is listed in two elements of deployedFromOlder$/,
  /^only a local \(in-repository\) copy can be renamed$/,
  /^must name a file listed in `files`$/,
  /^renames a file to its own name$/,
  /^two destination files name the same source file$/,
];

/**
 * Runs the checks of one rule and returns its findings, what stays undecided, and the exit code.
 */
export async function checkRule(input: CheckRuleInput): Promise<CheckRuleResult> {
  const { ruleId } = input;

  if (!RULE_ID.test(ruleId)) {
    return undecided(`'${ruleId}' is not the ID of a rule, such as TOPOR-05 or R-01`);
  }

  if (input.pack !== undefined && ruleId !== 'VERSR-03') {
    return undecided(`--pack applies to VERSR-03 only, not to ${ruleId}`);
  }

  const entry = regLookup({ ...(input.books ?? BOOKS), id: ruleId });
  if (!entry.found) return undecided(entry.reason);

  if (ruleId === 'TOPOR-02') return checkPathForms(input.workspaceRoot);

  let celRules: ReturnType<typeof readCelRules>;
  try {
    celRules = readCelRules(input.workspaceRoot).filter(
      (rule) => rule.id === ruleId || rule.id.startsWith(`${ruleId}.`),
    );
  } catch (error) {
    return undecided(`the CEL rules cannot be read, so ${ruleId} is not decided: ${errorMessage(error)}`);
  }
  const checks = RULE_CHECKS[ruleId] ?? (celRules.length > 0 ? () => decided([]) : undefined);
  if (checks === undefined) return undecided(noCheckReason(ruleId, entry.text));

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

  const where = issues.length === 0 ? '' : ' on the manifest as written, which the loader rejects';
  // A CEL rule that is not decided leaves the TypeScript checks to run: their findings still count (VERSI-11).
  let cel: readonly Violation[] = [];
  try {
    cel = celRules.length === 0 ? [] : celFindings(celRules, celFacts(input.workspaceRoot, manifest));
  } catch (error) {
    reasons.push(`the CEL rules of ${ruleId} could not run${where}: ${errorMessage(error)}`);
  }
  try {
    const decision = await checks({
      workspaceRoot: input.workspaceRoot,
      manifest,
      upstream: input.upstream,
      pack: input.pack,
    });
    reasons.push(...decision.undecided);
    const own = decision.violations.filter((violation) => violation.subRule?.startsWith(`${ruleId}.`) === true);
    // The CEL rules are the rule's own: a rule named by its ID has no sub-rule, and its finding goes under the ID.
    for (const violation of [...own, ...cel]) {
      const id = violation.subRule ?? ruleId;
      // A CEL finding's message starts with its ID, which the line already starts with.
      const message = violation.message.startsWith(`${id}: `)
        ? violation.message.slice(id.length + 2)
        : violation.message;
      findings.push(`${id} ${violation.packageKey}: ${message}`);
    }
  } catch (error) {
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
 * Why a rule that no validator and no CEL rule checks is not decided, with the issues its entry lists.
 */
function noCheckReason(ruleId: string, entryText: string): string {
  const issues = (ISSUES_FIELD.exec(entryText)?.[1] ?? '')
    .split('\n')
    .map((line: string) => line.replace(/^ {2}- /, '').trim())
    .filter(Boolean);
  const where = issues.length === 0 ? '' : `; its issues: ${issues.join(', ')}`;
  return `${ruleId} has no check that check --rule runs yet${where}`;
}

/**
 * TOPOR-02 reads the manifest, its schema and the loader itself, and judges the manifest even when it is not JSON or
 * does not load: it needs neither the loader's routing nor CEL. Its lines owned by another rule are left out (A2).
 */
function checkPathForms(workspaceRoot: string): CheckRuleResult {
  distr01Messages = undefined;
  try {
    const result = inspectPathFormsInWorkspace(workspaceRoot, VALIDATOR_REPOSITORY);
    const findings = [
      ...new Set(
        result.findings
          .filter((finding) => finding.id.startsWith('TOPOR-02.'))
          .filter((finding) => finding.id !== 'TOPOR-02.1' || !reportedUnderDistr01(workspaceRoot, finding))
          .map((finding) => `${finding.id} ${finding.where}: ${finding.message}`),
      ),
    ];
    return {
      findings,
      undecided: result.undecided,
      exitCode: findings.length > 0 ? 1 : result.undecided.length > 0 ? 2 : 0,
    };
  } catch (error) {
    return undecided(`the checks of TOPOR-02 could not run: ${errorMessage(error)}`);
  }
}

/**
 * Prints the findings of one rule on stdout and what stays undecided on stderr; returns the exit code.
 */
export async function checkRuleCommand(input: CheckRuleInput): Promise<number> {
  const result = await checkRule(input);

  for (const line of result.findings) console.log(line);
  for (const reason of result.undecided) console.error(`not decided: ${reason}`);

  return result.exitCode;
}

/**
 * The sub-rule, of Topology, Vendoring or Distribution, that owns a rejection of the loader, or undefined when none
 * does (A4).
 */
export function loaderIssueSubRule(input: RouteIssueInput): SubRuleId | undefined {
  const { path, message } = input.issue;

  if (path[0] === 'generations' && message.endsWith('is not a manifest package')) return 'TOPOR-01.4';
  if (path[0] === 'generations') {
    return path[2] === 'previous' && !NR_87_GENERATION_ISSUE.test(message) ? 'DISTR-01.7' : undefined;
  }
  if (path[0] !== 'packages' || path.length < 3) return undefined;

  const field = path[2];
  if (field === 'distribution') return distributionSubRule(path.slice(3), message);
  if (field === 'consumerTests' && message === CONSUMER_TESTS_WITHOUT_NPM) return 'DISTR-01.1';
  if (field === 'vendored') {
    return VENDORED_DECLARATION_ISSUES.some((pattern) => pattern.test(message)) ? 'VENDR-01.1' : undefined;
  }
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

/** The loader's checks of a family that NR-87 owns, on `current` and `previous` alike. */
const NR_87_GENERATION_ISSUE = /is not a dev package|does not live under|the previous generation must differ/;

/** The loader's rejection of `consumerTests` on an entry that npm does not distribute (DISTR-01.1, c4). */
const CONSUMER_TESTS_WITHOUT_NPM = 'consumer tests are registered only on npm-distributed packages';

/**
 * The sub-rule of DISTR-01 that owns a rejection of the loader at `distribution`, by its path below `distribution`.
 */
function distributionSubRule(path: readonly string[], message: string): SubRuleId {
  const [destination, field, leaf] = path;
  if (destination === undefined) return 'DISTR-01.1';
  if (destination === 'npm') return 'DISTR-01.2';
  if (destination === 'soldeer') return message === 'soldeer requires npm.release here' ? 'DISTR-01.1' : 'DISTR-01.6';
  if (destination !== 'git' || field === undefined) return 'DISTR-01.3';
  if (field === 'destinationOnly') return 'DISTR-01.5';
  if (field === 'history' && leaf === 'since') return 'DISTR-01.6';
  if (field === 'sync' && (leaf === 'base' || leaf === 'baseSource' || /\bbase/.test(message))) return 'DISTR-01.4';
  return 'DISTR-01.3';
}

/** The loader's messages that DISTR-01 owns, for the manifest `checkPathForms` judges; read once per run. */
let distr01Messages: ReadonlySet<string> | undefined;

/**
 * True for a schema finding that DISTR-01 reports, not TOPOR-02.1: at or below one of its fields, or on an entry the
 * loader rejects for one of its sub-rules.
 */
function reportedUnderDistr01(
  workspaceRoot: string,
  finding: { readonly where: string; readonly message: string },
): boolean {
  if (DISTR_01_FIELD.test(finding.where)) return true;
  distr01Messages ??= loaderMessagesOf(workspaceRoot, 'DISTR-01.');
  return [...distr01Messages].some((message) => finding.message.includes(`(loader: "${message}")`));
}

/** The messages of the loader's rejections of the workspace manifest routed to a sub-rule with this prefix. */
function loaderMessagesOf(workspaceRoot: string, prefix: string): ReadonlySet<string> {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(join(workspaceRoot, 'npm-manifest.json'), 'utf8')) as unknown;
  } catch {
    return new Set();
  }
  if (!isJsonObject(raw)) return new Set();
  return new Set(
    npmManifestIssues(raw)
      .filter((issue) => loaderIssueSubRule({ issue, manifest: raw })?.startsWith(prefix) === true)
      .map((issue) => issue.message),
  );
}

/** A path at or below a field of DISTR-01: `distribution`, `consumerTests`, or a family's `previous`. */
const DISTR_01_FIELD =
  /^(?:packages\[[^\]]+\]\.(?:distribution|consumerTests)|generations(?:\.[\w$]+|\[[^\]]+\])\.previous)(?=[.[]|$)/;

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
