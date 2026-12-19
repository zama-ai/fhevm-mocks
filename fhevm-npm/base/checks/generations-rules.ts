// The checks of the Generations book (rules/generations/) that `check --rule` runs: GENER-01 to GENER-05. Each calls
// the existing checks of the generation pair, which tag their findings with the old rules, and gives every finding the
// GENER sub-rule that states it; the old tag stays. A finding that no sub-rule states throws: the rule is then not decided, never
// silently held.

import { checkCleartextConfig } from '../../commands/check-cleartext-config.ts';
import { checkJsonSchemas } from '../../commands/check-json-schemas.ts';
import type { NpmManifest } from '../../manifest.ts';
import type { SubRuleId, Violation } from '../diagnostics.ts';
import { loadPackages } from '../npm.ts';
import { type GitRunner, inspectGenerationParity } from './generation-parity.ts';
import { validateGenerationDependencies, validateGenerationVendoredDestinations } from './generations.ts';
import { localVendoredManifest } from './vendored.ts';
import type { RuleDecision } from './vendoring-rules.ts';

const MANIFEST = './npm-manifest.json';

/** A schema error of a family in `generations`: `/generations/<family>: <message>`. */
const FAMILY_SCHEMA_ERROR =
  /^\/generations\/[^/]+: (missing required property '(current|previous)'|unknown property '[^']+')$/;

/** Which sub-rule states a finding, by the words of its message. */
type Route = readonly (readonly [RegExp, SubRuleId])[];

const GENER_01_ROUTES: Route = [
  [/^appliesTo\.generations /, 'GENER-01.3'],
  [/retarget it to a live generation$/, 'GENER-01.4'],
  [/^one set of vendored files lands in \d+ different faces/, 'GENER-01.5'],
  [/receives no copy of that face and no byte comparison/, 'GENER-01.5'],
  [/^one vendored entry mixes faces named for a generation/, 'GENER-01.6'],
  [/ is named for .+ but lands in /, 'GENER-01.6'],
  [/, the face named for it; /, 'GENER-01.6'],
];

const GENER_02_ROUTES: Route = [
  [/ that is neither V\(N\) nor V\(N-1\); /, 'GENER-02.1'],
  [/; only the V\(N\) dev package '.+' itself may depend on V\(N-1\)/, 'GENER-02.1'],
  [/; V\(N\) may depend on the V\(N-1\) dev package '.+' only, not on a package below it$/, 'GENER-02.2'],
  [
    /; V\(N-1\) exists only to be tested against, so V\(N\) may depend on it from 'devDependencies' only$/,
    'GENER-02.2',
  ],
  [/, a name shared by \d+ generations of /, 'GENER-02.3'],
  [/ must set 'member': /, 'GENER-02.4'],
  [/^declares payload '.+', which is not a manifest package$/, 'GENER-02.4'],
  [/ 'test:upgrade'/, 'GENER-02.5'],
];

/** A family with no previous generation: a person names one (GENEI-15). */
const MISSING_PREVIOUS = /: missing required property 'previous'$/;

/** A pinned commit, tag or branch that the clone lacks: the clone is short of history, not the repository wrong. */
const CLONE_LACKS =
  /^(pin\.commit .+ is not in this clone|pin\.tag .+ does not resolve in this clone|branch .+ resolves neither as )/;

const GENER_03_ROUTES: Route = [
  [/, and is not listed in differs: /, 'GENER-03.1'],
  [/, which equals the pin: remove it$/, 'GENER-03.2'],
  [/^pin\.commit .+ is not in this clone/, 'GENER-03.3'],
  [/^pin\.tag /, 'GENER-03.3'],
  [/^branch .+ resolves neither as /, 'GENER-03.3'],
  [/^pin\.commit .+ is not reachable from /, 'GENER-03.3'],
];

/** Each finding under the sub-rule its message names; a finding no route names is a bug of this book, so it throws. */
function routed(violations: readonly Violation[], routes: Route): Violation[] {
  return violations.map((violation) => {
    const subRule = routes.find(([pattern]) => pattern.test(violation.message))?.[1];
    if (subRule === undefined) {
      throw new Error(`a finding of ${violation.rule} that no Generations sub-rule states: ${violation.message}`);
    }
    return { ...violation, subRule };
  });
}

/**
 * GENER-01: the schema decides .1; the loader .2 (routed by check --rule); `check generations` .3 to .6.
 */
export function decideGener01(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const schema = checkJsonSchemas({ workspaceRoot, manifest }).violations.filter(
    (violation) => violation.packageKey === MANIFEST,
  );
  const unapplied = schema.filter((violation) => violation.rule !== 'NR-74');
  const undecided =
    unapplied.length === 0
      ? []
      : [
          `the schema of npm-manifest.json could not be applied, so GENER-01.1 is not decided: ${unapplied
            .map((violation) => violation.message)
            .join('; ')}`,
        ];
  const fromSchema: Violation[] = schema
    .filter((violation) => FAMILY_SCHEMA_ERROR.test(violation.message))
    .map((violation) => ({
      ...violation,
      subRule: 'GENER-01.1' as const,
      // Naming a previous generation is part of a rotation, which only the user asks for (GENER-05.1).
      ...(MISSING_PREVIOUS.test(violation.message) ? { personDecides: true as const } : {}),
    }));

  return {
    violations: [
      ...fromSchema,
      // GENER-01.3 is decided by GENER-01.3.cel.
      ...routed(
        validateGenerationVendoredDestinations(manifest, localVendoredManifest(manifest).destinations),
        GENER_01_ROUTES,
      ),
    ],
    undecided,
  };
}

/** GENER-02: `check generations` decides .1 to .3; GENER-02.4 and .5 are CEL; nothing decides .6 (GENEI-06) or .7 (GENEI-10). */
export function decideGener02(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const packages = loadPackages(workspaceRoot, manifest);
  return {
    violations: routed(validateGenerationDependencies(manifest, packages), GENER_02_ROUTES),
    undecided: [
      'GENER-02.6 and GENER-02.7 are not decided: no check reads the Makefile or the `test` scripts (GENEI-06, GENEI-10)',
    ],
  };
}

/**
 * GENER-03: `check generation-parity`, which reads git history, decides .1 to .3; nothing decides .4 (GENEI-13).
 * A generation with no pin is compared with nothing.
 */
export function decideGener03(workspaceRoot: string, manifest: NpmManifest, git?: GitRunner): RuleDecision {
  const inspection = inspectGenerationParity(workspaceRoot, manifest, git);
  return {
    violations: routed(
      inspection.violations.filter((violation) => !CLONE_LACKS.test(violation.message)),
      GENER_03_ROUTES,
    ),
    undecided: [
      ...inspection.violations
        .filter((violation) => CLONE_LACKS.test(violation.message))
        .map((violation) => `GENER-03.3: ${violation.message}`),
      ...inspection.notes.map((note) => `GENER-03 is not decided for ${note}`),
      'GENER-03.4 is not decided: no check reads why a file is listed in `differs` (GENEI-13)',
    ],
  };
}

/** GENER-04: `check cleartext-config` decides .1, rendering every face and comparing it; nothing decides .2 (GENEI-14). */
export function decideGener04(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  return {
    violations: checkCleartextConfig({ workspaceRoot, manifest }).violations.map((violation) => ({
      ...violation,
      subRule: 'GENER-04.1' as const,
    })),
    undecided: ['GENER-04.2 is not decided: no check reads the files outside the cleartext faces (GENEI-14)'],
  };
}

/** GENER-05: no check reads it. */
export function decideGener05(): RuleDecision {
  return {
    violations: [],
    undecided: ['GENER-05 is not decided: no check reads a rotation or a write by a check (GENEI-08, GENEI-09)'],
  };
}
