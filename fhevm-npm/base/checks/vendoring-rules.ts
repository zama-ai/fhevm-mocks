// The deciders of the Vendoring book (rules/vendoring/) for `check --rule`: each returns the findings of the checks
// that decide a VENDR rule, each under its sub-rule, and why a part is not decided. `check --rule` keeps the findings
// of the rule it was asked for.
//
// VENDR-01 reads the schema (`check json-schemas`), whose errors carry NR-74 and are routed below, the CEL rule
// VENDR-01.5 and the scripts check, whose findings carry their sub-rule.
import type { NpmManifest, NpmManifestEntry } from '../../manifest.ts';
import { checkJsonSchemas } from '../../commands/check-json-schemas.ts';
import { celFacts } from '../cel/facts.ts';
import { celFindings, readCelRules } from '../cel/rules.ts';
import type { SubRuleId, Violation } from '../diagnostics.ts';
import { loadPackages } from '../npm.ts';
import { validateScripts } from './scripts.ts';
import { shipperOf } from '../list-vendored.ts';
import { localVendoredManifest, validateVendoredPackages, vendoredPackageKeys } from './vendored.ts';

/** The findings of the checks behind one rule, and why a part of it is not decided. */
export type RuleDecision = {
  readonly violations: readonly Violation[];
  readonly undecided: readonly string[];
};

const MANIFEST = './npm-manifest.json';

type VendoredElement = NonNullable<NpmManifestEntry['vendored']>[number];

/** The CEL rule that decides VENDR-01.5. */
const SAME_PIN_CEL_RULE = 'VENDR-01.5';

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
 * the local sources (.2), the CEL rule VENDR-01.5 (.5) and the scripts check (.6).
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
      ...vendoredReasonViolations(manifest),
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

/** VENDR-01.5, decided by its CEL rule: missing, it is not decided. */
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
    message: violation.message.replace(`${SAME_PIN_CEL_RULE}: `, ''),
  }));

  return { violations, undecided: [] };
}

/** VENDR-01.6: the findings of the scripts check that an owner of a copy lacks `check:vendored-origin`. */
function originScriptViolations(workspaceRoot: string, manifest: NpmManifest): readonly Violation[] {
  return validateScripts(loadPackages(workspaceRoot, manifest)).filter(
    (violation) => violation.subRule === 'VENDR-01.6',
  );
}

/** The TOPOD-13 private development packages: the kinds of a package that never leaves the workspace. */
const PRIVATE_DEVELOPMENT_KINDS: ReadonlySet<string> = new Set(['dev', 'shared-helper', 'internal-consumer']);

/**
 * VENDR-01.7: each copy whose VENDD-01 reason no longer holds. `dev-package` holds while the copy is local, its
 * entry is published and the package that ships `source` is a private development package; `source-commit` holds
 * while the copy is pinned. No script decides `no-package`.
 */
export function vendoredReasonViolations(manifest: NpmManifest): readonly Violation[] {
  return Object.entries(manifest.packages).flatMap(([key, entry]) =>
    (entry.vendored ?? []).flatMap((element, index): Violation[] => {
      const broken: string | undefined = brokenReason({ manifest, key, element });
      if (broken === undefined) return [];

      return [
        {
          rule: 'VENDR-01',
          subRule: 'VENDR-01.7',
          packageKey: MANIFEST,
          message: `packages["${key}"].vendored[${String(index)}].reason: ${broken}`,
        },
      ];
    }),
  );
}

/** Why the reason of one copy no longer holds, or undefined when it holds or no script decides it. */
function brokenReason({
  manifest,
  key,
  element,
}: {
  readonly manifest: NpmManifest;
  readonly key: string;
  readonly element: VendoredElement;
}): string | undefined {
  const { reason, source } = element;

  if (reason === 'source-commit') {
    return typeof source === 'string'
      ? `source-commit, but ${source} makes it a local copy, which no commit pins: give it the reason VENDD-01 lists for it`
      : undefined;
  }

  if (reason !== 'dev-package') return undefined;

  if (typeof source !== 'string') {
    return 'dev-package, but it is a pinned copy, which no package of the workspace ships: give it the reason VENDD-01 lists for it';
  }

  const kind: string | undefined = manifest.packages[key]?.kind;
  if (kind !== 'published') {
    return `dev-package, but ${key} is kind ${kind ?? 'none'}, not published, so it can depend on the package that ships ${source}: delete the copy and depend on that package instead`;
  }

  const shipper: string | undefined = shipperOf(manifest, source);
  if (shipper === undefined) {
    return `dev-package, but no package of npm-manifest.json ships ${source}: give the copy the reason that holds, or delete it and depend on the package that ships ${source}`;
  }

  const shipperEntry = manifest.packages[shipper];
  if (PRIVATE_DEVELOPMENT_KINDS.has(shipperEntry?.kind ?? '')) return undefined;

  const name: string = shipperEntry?.name ?? shipper;
  return `dev-package, but ${shipper} (${name}) is kind ${shipperEntry?.kind ?? 'none'}, no longer a private development package: delete the copy and depend on ${name} instead`;
}
