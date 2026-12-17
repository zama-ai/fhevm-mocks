// The deciders of the Vendoring book (rules/vendoring/) for `check --rule`: each returns the findings of the checks
// that decide a VENDR rule, each under its sub-rule, and why a part is not decided. `check --rule` keeps the findings
// of the rule it was asked for.
//
// VENDR-01 still reads four checks whose findings carry an older ID: the schema (`check json-schemas`), the CEL rule
// NR-42c and the scripts check (NR-42). The step 1 of X-VENDR-01-DEPRECATED gives them their sub-rule at the source;
// until then, the routes below do.
import type { NpmManifest } from '../../manifest.ts';
import { checkJsonSchemas } from '../../commands/check-json-schemas.ts';
import { celFacts } from '../cel/facts.ts';
import { celFindings, readCelRules } from '../cel/rules.ts';
import type { SubRuleId, Violation } from '../diagnostics.ts';
import { loadPackages } from '../npm.ts';
import { validateScripts } from './scripts.ts';
import { localVendoredManifest, validateVendoredPackages, vendoredPackageKeys } from './vendored.ts';

/** The findings of the checks behind one rule, and why a part of it is not decided. */
export type RuleDecision = {
  readonly violations: readonly Violation[];
  readonly undecided: readonly string[];
};

const MANIFEST = './npm-manifest.json';

/** The CEL rule that decides VENDR-01.5, under the ID of the rule it was written for. */
const SAME_PIN_CEL_RULE = 'NR-42c';

/** A schema error of one `vendored` element, or of its `source`: `/packages/<key>/vendored/<i>[/source]: <message>`. */
const VENDORED_SCHEMA_ERROR = /^\/packages\/[^/]+\/vendored\/\d+(\/source)?: (.*)$/;

/** The schema errors of an element that state VENDR-01.1: its two `if`/`then` blocks and its `dependentRequired`. */
const DECLARATION_ERRORS: readonly RegExp[] = [
  /^missing required property 'files'$/,
  /^must NOT be valid$/,
  /^must match "then" schema$/,
  /^must have property deployed when property deployedFromOlder is present$/,
];

/**
 * The findings of `check vendored-origin` over every package that declares a copy: VENDR-02, and parts of VENDR-01.1
 * and VENDR-01.4. A package reached by two selectors, as a dev key and its payload, is graded once.
 */
export function vendoredOriginViolations(workspaceRoot: string, manifest: NpmManifest): readonly Violation[] {
  const seen = new Set<string>();

  return vendoredPackageKeys(workspaceRoot, manifest)
    .flatMap((selector) => validateVendoredPackages(workspaceRoot, manifest, selector))
    .filter((result) => (seen.has(result.packageKey) ? false : (seen.add(result.packageKey), true)))
    .flatMap((result) => result.violations);
}

/**
 * VENDR-01 but its CEL rules, which `check --rule` runs itself: the schema (.1, .3), `check vendored-origin` (.1, .4),
 * the local sources (.2), the CEL rule NR-42c (.5) and the scripts check (.6).
 */
export function decideVendoringDeclaration(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const schema = schemaDecision(workspaceRoot, manifest);
  const samePin = samePinDecision(workspaceRoot, manifest);

  return {
    violations: [
      ...schema.violations,
      ...vendoredOriginViolations(workspaceRoot, manifest),
      ...oneLocalSource(manifest),
      ...samePin.violations,
      ...originScriptViolations(workspaceRoot, manifest),
    ],
    undecided: [...schema.undecided, ...samePin.undecided],
  };
}

/** The errors of the schema of npm-manifest.json that state VENDR-01.1 or VENDR-01.3. */
function schemaDecision(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const own = checkJsonSchemas({ workspaceRoot, manifest }).violations.filter(
    (violation) => violation.packageKey === MANIFEST,
  );
  const unapplied = own.filter((violation) => violation.rule !== 'NR-74');
  if (unapplied.length > 0) {
    return {
      violations: [],
      undecided: [
        `the schema of npm-manifest.json could not be applied, so VENDR-01.1 and VENDR-01.3 are not decided: ${unapplied
          .map((violation) => violation.message)
          .join('; ')}`,
      ],
    };
  }

  const violations = own.flatMap((violation): Violation[] => {
    const match = VENDORED_SCHEMA_ERROR.exec(violation.message);
    if (match === null) return [];
    const [, onSource, message] = match;
    const subRule: SubRuleId | undefined =
      onSource !== undefined
        ? message === "missing required property 'digest'"
          ? 'VENDR-01.3'
          : undefined
        : DECLARATION_ERRORS.some((pattern) => pattern.test(message ?? ''))
          ? 'VENDR-01.1'
          : undefined;
    return subRule === undefined ? [] : [{ ...violation, subRule }];
  });

  return { violations, undecided: [] };
}

/** VENDR-01.2: every local copy names one `source`. */
function oneLocalSource(manifest: NpmManifest): readonly Violation[] {
  const { sources } = localVendoredManifest(manifest);
  if (sources.length <= 1) return [];

  return [
    {
      rule: 'vendored-sync',
      subRule: 'VENDR-01.2',
      packageKey: MANIFEST,
      message: `the local copies name ${String(sources.length)} sources, not one: ${sources.join(', ')}`,
    },
  ];
}

/** VENDR-01.5, decided by the CEL rule NR-42c: missing, it is not decided. */
function samePinDecision(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const rule = readCelRules(workspaceRoot).find((each) => each.id === SAME_PIN_CEL_RULE);
  if (rule === undefined) {
    return {
      violations: [],
      undecided: [`the CEL rule ${SAME_PIN_CEL_RULE}, which decides VENDR-01.5, is missing`],
    };
  }

  const violations = celFindings([rule], celFacts(workspaceRoot, manifest)).map((violation) => ({
    ...violation,
    subRule: 'VENDR-01.5' as const,
    message: violation.message.replace(`${SAME_PIN_CEL_RULE}: `, ''),
  }));

  return { violations, undecided: [] };
}

/** VENDR-01.6: the findings of the scripts check that an owner of a copy lacks `check:vendored-origin`. */
function originScriptViolations(workspaceRoot: string, manifest: NpmManifest): readonly Violation[] {
  return validateScripts(loadPackages(workspaceRoot, manifest))
    .filter((violation) => violation.rule === 'NR-42')
    .map((violation) => ({ ...violation, subRule: 'VENDR-01.6' as const }));
}
