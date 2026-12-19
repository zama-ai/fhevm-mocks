import type { NpmManifest, NpmManifestIssue } from '../manifest.ts';
import type { SubRuleId, Violation } from '../base/diagnostics.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type UpstreamReaders, decideUpstream } from '../base/bump-vendored.ts';
import { celFacts } from '../base/cel/facts.ts';
import { celEvaluation, readCelRules } from '../base/cel/rules.ts';
import { inspectDistributionGuards } from '../base/checks/distribution-guards.ts';
import { inspectNpmEqualsGit } from '../base/checks/npm-equals-git.ts';
import { inspectExists, inspectGit, inspectNpm, inspectSoldeer } from '../base/checks/destinations.ts';
import { type GitSyncOptions, inspectGitSync } from '../base/two-way.ts';
import { inspectInventory } from '../base/checks/inventory.ts';
import { inspectPathFormsInWorkspace } from '../base/checks/path-forms.ts';
import { validateRepositoryRootUse } from '../base/checks/repository-root-use.ts';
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
  decideGener01,
  decideGener02,
  decideGener03,
  decideGener04,
  decideGener05,
} from '../base/checks/generations-rules.ts';
import type { DeploymentsGit } from '../base/checks/deployments.ts';
import { decideDeplr01, decideDeplr02, decideDeplr03, decideDeplr04 } from '../base/checks/deployments-rules.ts';
import { decidePaylr01, decidePaylr03, decidePaylr04 } from '../base/checks/payload-contents-rules.ts';
import { decideConsr01, decideConsr02, decideConsr03, decideConsr04 } from '../base/checks/consumer-tests-rules.ts';
import {
  decideToolr01,
  decideToolr02,
  decideToolr03,
  decideToolr04,
  decideToolr05,
  decideToolr06,
} from '../base/checks/tooling-rules.ts';
import {
  decideDepsr01,
  decideDepsr02,
  decideDepsr03,
  decideDepsr04,
  decideDepsr05,
} from '../base/checks/dependencies-rules.ts';
import { decidePubapir01, decidePubapir02 } from '../base/checks/public-api-rules.ts';
import { decideDocsr01, decideDocsr02, decideDocsr03, decideDocsr04 } from '../base/checks/docs-rules.ts';
import {
  type LiveChainsReaders,
  decideLiver01,
  decideLiver02,
  decideLiver03,
  decideLiver04,
  decideLiver05,
} from '../base/checks/live-chains-rules.ts';
import {
  decidePkgfr01,
  decidePkgfr02,
  decidePkgfr03,
  decidePkgfr04,
  decidePkgfr05,
} from '../base/checks/package-json-rules.ts';
import { type RegPrompt, regFixingHowtos, regLookup, regPrompts } from '../base/reg.ts';
import { isJsonBookRuleId, jsonBooksExamples, jsonBooksPhrase } from '../base/json-rule-books.ts';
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
  /** How DISTR-12 reads theirs and renders ours; absent for the real readers. */
  readonly gitSync?: Pick<GitSyncOptions, 'readers' | 'sources'> | undefined;
  /** How LIVER-01, LIVER-04 and LIVER-05 read the registry and RPCs; absent for the real readers. */
  readonly liveChains?: LiveChainsReaders | undefined;
  /** DEPLR-04 only (`--base <ref>`): base git ref for frozen-record comparison. */
  readonly base?: string | undefined;
  /** How DEPLR-04 reads git history; absent for realDeploymentsGit. */
  readonly deploymentsGit?: DeploymentsGit | undefined;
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

/** One finding, in parts: the line and the `--json` item are both built from them. */
type RuleFinding = {
  /** The sub-rule ID the finding's line starts with, or the rule ID for a finding of a CEL rule named by it. */
  readonly subRule: string;
  readonly place: string;
  readonly message: string;
  /** true when a person decides the finding, never an agent. */
  readonly personDecides?: true | undefined;
};

/** What `check --rule` decides on one rule, before it is printed as lines or as JSON. */
type RuleOutcome = {
  readonly findings: readonly RuleFinding[];
  readonly undecided: readonly string[];
  readonly exitCode: 0 | 1 | 2;
};

/** A rule's outcome with the prompts of its sub-rules that no script decides. */
type RuleOutcomeWithPrompts = RuleOutcome & { readonly prompts: readonly RegPrompt[] };

/** `check --rule <ID>` as a command: `--json` prints one `CheckResult` instead of lines. */
export type CheckRuleCommandInput = CheckRuleInput & {
  readonly json?: boolean | undefined;
};

/** The reply of `check --rule <ID> --json`, as `rules/PREAMBLE.md` specifies it. */
/** A rule ID of the reply, such as "TOPOR-01". */
export type ReplyRuleId = `${string}R-${string}`;

/** A how-to ID, such as "TOPOH-01". */
export type HowtoId = `${string}H-${string}`;

export type CheckResult = {
  /** The rule ID you passed. */
  readonly rule: ReplyRuleId;
  readonly result: 'holds' | 'broken' | 'undecided';
  /** One item per thing the check has to tell you. */
  readonly items: readonly CheckItem[];
};

export type CheckItem = {
  readonly action: 'fix' | 'report' | 'prompt' | 'stop';
  /** The sub-rule the item is about, such as "TOPOR-01.2", when it is about one. */
  readonly subRule?: SubRuleId | undefined;
  /** The file or place the item is about, when there is one. */
  readonly place?: string | undefined;
  /** What the check has to say. For "fix": what is wrong and how it may be fixed. */
  readonly text: string;
  /** Only on a "fix" item: the how-tos that may fix it, as alternatives. */
  readonly howtos?: readonly HowtoId[] | undefined;
  /** Only when `action` is "prompt". */
  readonly prompt?: CheckPrompt | undefined;
};

export type CheckPrompt = {
  /** The prompt itself, or the path of a file that holds it: exactly one of the two. */
  readonly text?: string | undefined;
  readonly file?: string | undefined;
  /** true: give the prompt to a fresh subagent. false: run it yourself. */
  readonly freshSubagent: boolean;
};

/** A `CheckResult` and the exit code that goes with it. */
export type CheckRuleReply = {
  readonly reply: CheckResult;
  readonly exitCode: 0 | 1 | 2;
};

/** An ID that names no rule: no reply at all, only the reason, for stderr. */
export type CheckRuleUsageError = {
  readonly usageError: string;
};

type RuleChecksInput = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly upstream?: UpstreamReaders | undefined;
  readonly pack?: Packer | undefined;
  readonly gitSync?: Pick<GitSyncOptions, 'readers' | 'sources'> | undefined;
  readonly liveChains?: LiveChainsReaders | undefined;
  readonly base?: string | undefined;
  readonly deploymentsGit?: DeploymentsGit | undefined;
};

type RouteIssueInput = {
  readonly issue: NpmManifestIssue;
  readonly manifest: Record<string, unknown>;
};

/** A sub-rule ID, such as TOPOR-01.2: its rule ID, then a dot and a number. */
const SUB_RULE_ID = /^([A-Z]*R-\d{2,3}[a-z]?)\.\d+$/;

const RESULT_OF_EXIT_CODE: Readonly<Record<0 | 1 | 2, CheckResult['result']>> = {
  0: 'holds',
  1: 'broken',
  2: 'undecided',
};

/** A rule of any book, as TOPOR-05, NR-42a, NR-110 or R-01: its head ends in R, the letter of the rules kind. */
const RULE_ID = /^[A-Z]*R-\d{2,3}[a-z]?$/;

/**
 * The validators of each rule that the CLI checks. Each tags the violations it emits with their sub-rule, and says
 * why a part of the rule is not decided.
 */
const RULE_CHECKS: Readonly<Record<string, (input: RuleChecksInput) => RuleDecision | Promise<RuleDecision>>> = {
  'TOPOR-01': (input: RuleChecksInput) => decided(inspectInventory(input.workspaceRoot, input.manifest).violations),
  'TOPOR-06': (input: RuleChecksInput) => decided(validateRepositoryRootUse({ workspaceRoot: input.workspaceRoot })),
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
  'DISTR-12': (input: RuleChecksInput) => inspectGitSync(input.workspaceRoot, input.manifest, input.gitSync ?? {}),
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
  'GENER-01': (input: RuleChecksInput) => decideGener01(input.workspaceRoot, input.manifest),
  'GENER-02': (input: RuleChecksInput) => decideGener02(input.workspaceRoot, input.manifest),
  // GENER-03 reads git history, read-only: a clone that lacks a commit, a tag or a branch the origin names is a finding.
  'GENER-03': (input: RuleChecksInput) => decideGener03(input.workspaceRoot, input.manifest),
  'GENER-04': (input: RuleChecksInput) => decideGener04(input.workspaceRoot, input.manifest),
  'GENER-05': () => decideGener05(),
  'LIVER-01': (input: RuleChecksInput) => decideLiver01(input.workspaceRoot, input.liveChains),
  'LIVER-02': (input: RuleChecksInput) => decideLiver02(input.workspaceRoot),
  'LIVER-03': (input: RuleChecksInput) => decideLiver03(input.workspaceRoot),
  'LIVER-04': (input: RuleChecksInput) => decideLiver04(input.workspaceRoot, input.liveChains),
  'LIVER-05': (input: RuleChecksInput) => decideLiver05(input.workspaceRoot, input.manifest, input.liveChains),
  'DEPLR-01': (input: RuleChecksInput) => decideDeplr01(input.workspaceRoot),
  'DEPLR-02': (input: RuleChecksInput) => decideDeplr02(input.workspaceRoot),
  'DEPLR-03': (input: RuleChecksInput) => decideDeplr03(input.workspaceRoot),
  'DEPLR-04': (input: RuleChecksInput) =>
    decideDeplr04(input.workspaceRoot, { base: input.base, git: input.deploymentsGit }),
  'PAYLR-01': (input: RuleChecksInput) => decidePaylr01(input.workspaceRoot, input.manifest),
  'PAYLR-03': (input: RuleChecksInput) => decidePaylr03(input.workspaceRoot, input.manifest),
  'PAYLR-04': (input: RuleChecksInput) => decidePaylr04(input.workspaceRoot, input.manifest),
  'CONSR-01': (input: RuleChecksInput) => decideConsr01(input.workspaceRoot, input.manifest),
  'CONSR-02': () => decideConsr02(),
  'CONSR-03': (input: RuleChecksInput) => decideConsr03(input.workspaceRoot),
  'CONSR-04': (input: RuleChecksInput) => decideConsr04(input.workspaceRoot, input.manifest),
  'TOOLR-01': (input: RuleChecksInput) => decideToolr01(input.workspaceRoot, input.manifest),
  'TOOLR-02': (input: RuleChecksInput) => decideToolr02(input.workspaceRoot, input.manifest),
  'TOOLR-03': (input: RuleChecksInput) => decideToolr03(input.workspaceRoot, input.manifest),
  'TOOLR-04': (input: RuleChecksInput) => decideToolr04(input.workspaceRoot, input.manifest),
  'TOOLR-05': (input: RuleChecksInput) => decideToolr05(input.workspaceRoot, input.manifest),
  'TOOLR-06': (input: RuleChecksInput) => decideToolr06(input.workspaceRoot, input.manifest),
  'DEPSR-01': () => decideDepsr01(),
  'DEPSR-02': (input: RuleChecksInput) => decideDepsr02(input.workspaceRoot, input.manifest),
  'DEPSR-03': (input: RuleChecksInput) => decideDepsr03(input.workspaceRoot, input.manifest),
  'DEPSR-04': (input: RuleChecksInput) => decideDepsr04(input.workspaceRoot, input.manifest),
  'DEPSR-05': (input: RuleChecksInput) => decideDepsr05(input.workspaceRoot, input.manifest),
  'PUBAPIR-01': (input: RuleChecksInput) => decidePubapir01(input.workspaceRoot),
  'PUBAPIR-02': (input: RuleChecksInput) => decidePubapir02(input.workspaceRoot),
  'DOCSR-01': (input: RuleChecksInput) => decideDocsr01(input.workspaceRoot, input.manifest),
  'DOCSR-02': () => decideDocsr02(),
  'DOCSR-03': (input: RuleChecksInput) => decideDocsr03(input.workspaceRoot),
  'DOCSR-04': () => decideDocsr04(),
};

/**
 * Whether `check --rule <ID> --json` decides the rule: its book is one `--json` covers, and a decider exists for it, a
 * validator or a CEL rule of the validator's repository.
 */
export function jsonDecidesRule(ruleId: string): boolean {
  if (!isJsonBookRuleId(ruleId)) return false;
  if (Object.hasOwn(RULE_CHECKS, ruleId)) return true;

  return readCelRules(VALIDATOR_REPOSITORY).some((rule) => rule.id === ruleId || rule.id.startsWith(`${ruleId}.`));
}

/** The findings of checks that decide all of their part of the rule. */
function decided(violations: readonly Violation[]): RuleDecision {
  return { violations, undecided: [] };
}

/** The repository of this validator, which holds the rule books, whatever the root it checks. */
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
 * Runs the checks of one rule and returns its finding lines, what stays undecided, and the exit code.
 */
export async function checkRule(input: CheckRuleInput): Promise<CheckRuleResult> {
  const outcome = await decideRule(input);

  return {
    findings: outcome.findings.map(findingLine),
    undecided: [
      ...outcome.undecided,
      ...outcome.prompts.map(
        (prompt: RegPrompt) => `${prompt.subRule} is not decided by a script: run the prompt ${prompt.file}`,
      ),
    ],
    exitCode: outcome.exitCode,
  };
}

/** A finding as one line: `<sub-rule ID> <place>: <message>`. */
function findingLine(finding: RuleFinding): string {
  return `${finding.subRule} ${finding.place}: ${finding.message}`;
}

/** The findings, each kept once: two findings with the same line are one. */
function uniqueFindings(findings: readonly RuleFinding[]): RuleFinding[] {
  return [...new Map(findings.map((finding: RuleFinding) => [findingLine(finding), finding])).values()];
}

/**
 * Runs the checks of one rule and returns its findings in parts, what stays undecided, and the exit code.
 */
/**
 * The checks of one rule, then the prompts of its sub-rules that no script decides: a prompt leaves the rule not
 * decided, unless a finding breaks it.
 */
async function decideRule(input: CheckRuleInput): Promise<RuleOutcomeWithPrompts> {
  const outcome = await decideChecks(input);
  if (!RULE_ID.test(input.ruleId)) return { ...outcome, prompts: [] };

  let prompts: RegPrompt[];
  try {
    prompts = regPrompts({ rulesRoot: (input.books ?? BOOKS).rulesRoot, ruleId: input.ruleId });
  } catch (error) {
    return {
      ...outcome,
      prompts: [],
      undecided: [...outcome.undecided, `the prompts of ${input.ruleId} cannot be read: ${errorMessage(error)}`],
      exitCode: outcome.exitCode === 1 ? 1 : 2,
    };
  }

  return { ...outcome, prompts, exitCode: outcome.exitCode === 0 && prompts.length > 0 ? 2 : outcome.exitCode };
}

async function decideChecks(input: CheckRuleInput): Promise<RuleOutcome> {
  const { ruleId } = input;

  if (!RULE_ID.test(ruleId)) {
    return undecided(`'${ruleId}' is not the ID of a rule, such as TOPOR-05 or R-01`);
  }

  if (input.pack !== undefined && ruleId !== 'VERSR-03') {
    return undecided(`--pack applies to VERSR-03 only, not to ${ruleId}`);
  }

  if (input.base !== undefined && ruleId !== 'DEPLR-04') {
    return undecided(`--base-ref applies to DEPLR-04 only, not to ${ruleId}`);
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
  const findings: RuleFinding[] = [];
  const reasons: string[] = [];

  for (const issue of issues) {
    const subRule = loaderIssueSubRule({
      issue,
      manifest: raw,
    });
    if (subRule?.startsWith(`${ruleId}.`) === true) {
      findings.push({
        subRule,
        place: './npm-manifest.json',
        message: `${manifestPath(issue.path)}: ${issue.message}`,
      });
    }
  }

  const where = issues.length === 0 ? '' : ' on the manifest as written, which the loader rejects';
  // A CEL rule that is not decided leaves sibling CEL rules and TypeScript checks to run: their findings still count (VERSI-11).
  let cel: readonly Violation[] = [];
  if (celRules.length > 0) {
    try {
      const evaluated = celEvaluation(celRules, celFacts(input.workspaceRoot, manifest));
      cel = evaluated.violations;
      for (const each of evaluated.undecided) {
        reasons.push(`the CEL rule ${each.id} could not run${where}: ${each.reason}`);
      }
    } catch (error) {
      reasons.push(`the CEL rules of ${ruleId} could not run${where}: ${errorMessage(error)}`);
    }
  }
  try {
    const decision = await checks({
      workspaceRoot: input.workspaceRoot,
      manifest,
      upstream: input.upstream,
      pack: input.pack,
      gitSync: input.gitSync,
      liveChains: input.liveChains,
      base: input.base,
      deploymentsGit: input.deploymentsGit,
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
      findings.push({
        subRule: id,
        place: violation.packageKey,
        message,
        ...(violation.personDecides === true ? { personDecides: true } : {}),
      });
    }
  } catch (error) {
    reasons.push(`the checks of ${ruleId} could not run${where}: ${errorMessage(error)}`);
  }

  const unique = uniqueFindings(findings);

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
function checkPathForms(workspaceRoot: string): RuleOutcome {
  distr01Messages = undefined;
  try {
    const result = inspectPathFormsInWorkspace(workspaceRoot, VALIDATOR_REPOSITORY);
    const findings = uniqueFindings(
      result.findings
        .filter((finding) => finding.id.startsWith('TOPOR-02.'))
        .filter((finding) => finding.id !== 'TOPOR-02.1' || !reportedUnderDistr01(workspaceRoot, finding))
        .map((finding): RuleFinding => ({ subRule: finding.id, place: finding.where, message: finding.message })),
    );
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
 * Prints the findings of one rule on stdout and what stays undecided on stderr, or with `--json` one `CheckResult` on
 * stdout; returns the exit code.
 */
/**
 * The reply of `check --rule <ID> --json`. An ID that names no rule is a usage error, with no reply. The reply covers
 * the books of JSON_RULE_BOOKS only, for now: a rule of another book gets one "stop" item. Each prompt of a sub-rule that no script decides is a "prompt" item. Each finding is a "fix" item,
 * or a "stop" item when a person decides it; each reason a part is not decided is a "report" item.
 */
export async function checkRuleReply(input: CheckRuleInput): Promise<CheckRuleReply | CheckRuleUsageError> {
  const { ruleId } = input;

  const parent = SUB_RULE_ID.exec(ruleId)?.[1];
  if (parent !== undefined) return { usageError: `'${ruleId}' is a sub-rule ID: pass its rule ID, ${parent}` };

  if (!isReplyRuleId(ruleId)) return { usageError: `'${ruleId}' is not the ID of a rule, such as TOPOR-01` };

  const entry = regLookup({ ...(input.books ?? BOOKS), id: ruleId });
  if (!entry.found) return { usageError: entry.reason };

  if (!isJsonBookRuleId(ruleId)) {
    return stopReply({
      rule: ruleId,
      text:
        `--json covers the rules of the ${jsonBooksPhrase()} books only, such as ${jsonBooksExamples()}; ` +
        `'${ruleId}' is not one of them`,
    });
  }

  const result = await decideRule(input);
  const fixing = regFixingHowtos(input.books ?? BOOKS);
  const items: CheckItem[] = [
    ...result.findings.map((finding: RuleFinding) => findingItem(finding, fixing)),
    ...result.undecided.map((reason: string): CheckItem => ({ action: 'report', text: reason })),
    ...result.prompts.map(promptItem),
  ];

  return {
    reply: {
      rule: ruleId,
      result: RESULT_OF_EXIT_CODE[result.exitCode],
      items,
    },
    exitCode: result.exitCode,
  };
}

/** A reply that stops the agent: one "stop" item, and the rule not decided. */
function stopReply(input: { readonly rule: ReplyRuleId; readonly text: string }): CheckRuleReply {
  return {
    reply: {
      rule: input.rule,
      result: 'undecided',
      items: [{ action: 'stop', text: input.text }],
    },
    exitCode: 2,
  };
}

/** True for a rule ID, such as TOPOR-01: never a sub-rule ID. */
function isReplyRuleId(id: string): id is ReplyRuleId {
  return RULE_ID.test(id);
}

/** True for a sub-rule ID, such as TOPOR-01.2: never a rule ID. */
function isSubRuleId(id: string): id is SubRuleId {
  return SUB_RULE_ID.test(id);
}

/**
 * A finding as a "fix" item: its sub-rule when it has one, its place, its message as the text, and the how-tos whose
 * `fixes` list its sub-rule, when there are any. A finding that a person decides is a "stop" item, with no how-to.
 */
function findingItem(finding: RuleFinding, fixing: ReadonlyMap<string, readonly string[]>): CheckItem {
  const subRule = isSubRuleId(finding.subRule) ? finding.subRule : undefined;
  if (finding.personDecides === true) {
    return { action: 'stop', subRule, place: finding.place, text: finding.message };
  }
  const howtos = subRule === undefined ? [] : (fixing.get(subRule) ?? []).filter(isHowtoId);

  return {
    action: 'fix',
    subRule,
    place: finding.place,
    text: finding.message,
    ...(howtos.length === 0 ? {} : { howtos }),
  };
}

/** A prompt of a sub-rule that no script decides, as a "prompt" item. */
function promptItem(prompt: RegPrompt): CheckItem {
  return {
    action: 'prompt',
    subRule: isSubRuleId(prompt.subRule) ? prompt.subRule : undefined,
    text: `no script decides ${prompt.subRule}: run the prompt`,
    prompt: { file: prompt.file, freshSubagent: prompt.freshSubagent },
  };
}

/** True for a how-to ID, such as TOPOH-01. */
function isHowtoId(id: string): id is HowtoId {
  return /^[A-Z]*H-\d+[a-z]?$/.test(id);
}

export async function checkRuleCommand(input: CheckRuleCommandInput): Promise<number> {
  if (input.json === true) {
    const outcome = await checkRuleReply(input);
    if ('usageError' in outcome) {
      console.error(`error: ${outcome.usageError}`);

      return 2;
    }

    console.log(JSON.stringify(outcome.reply, undefined, 2));

    return outcome.exitCode;
  }

  const result = await checkRule(input);

  for (const line of result.findings) console.log(line);
  for (const reason of result.undecided) console.error(`not decided: ${reason}`);

  return result.exitCode;
}

/**
 * The sub-rule, of Topology, Vendoring, Distribution or Generations, that owns a rejection of the loader, or undefined when none
 * does (A4).
 */
export function loaderIssueSubRule(input: RouteIssueInput): SubRuleId | undefined {
  const { path, message } = input.issue;

  if (path[0] === 'generations' && message.endsWith('is not a manifest package')) return 'TOPOR-01.4';
  if (path[0] === 'generations') {
    if (NR_87_GENERATION_ISSUE.test(message)) return 'GENER-01.2';
    return path[2] === 'previous' ? 'DISTR-01.7' : undefined;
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

/** The loader's checks of a family that GENER-01.2 states, on `current` and `previous` alike. */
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

function undecided(reason: string): RuleOutcome {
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
