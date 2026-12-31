import type { GenerationPair, NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import type { DependencyDeclaration, DependencyMap, LoadedPackage } from '../npm.ts';
import { resolve } from 'node:path';
import { packageJsonPath } from './package-names.ts';
import { CLEARTEXT_CONFIG_FILE } from '../generate-cleartext-config.ts';
import { GENERATION_NAME_SOURCE } from '../generation-names.ts';
import { dependencyDeclarations, isExactVersion } from '../npm.ts';
import { defined } from '../defined.ts';

/**
 * Which generation of a family an inventory key belongs to, if any.
 *
 *   current   the <vN> dev package or anything below it (its payload, its consumers)
 *   previous  the <vN-1> dev package or anything below it
 *   other     under the family directory, but under neither live generation — a retired or unlisted one
 */
export type Generation = 'current' | 'previous' | 'other';

export type GenerationFamily = {
  readonly family: string;
  readonly current: string;
  readonly previous: string | undefined;
};

export function generationFamilies(manifest: NpmManifest): readonly GenerationFamily[] {
  return Object.entries(manifest.generations ?? {}).map(([family, pair]: [string, GenerationPair]) => ({
    family,
    current: pair.current,
    previous: pair.previous,
  }));
}

/**
 * The generation `key` belongs to within `family`, or undefined when it is not a family package at all.
 */
export function generationOf(family: GenerationFamily, key: string): Generation | undefined {
  if (_isAtOrBelow(key, family.current)) return 'current';
  if (family.previous !== undefined && _isAtOrBelow(key, family.previous)) return 'previous';
  if (key.startsWith(`./${family.family}/`)) return 'other';
  return undefined;
}

/**
 * The directory basenames of a family's live generations: `<vN>`, and `<vN-1>` when there is one.
 */
export function liveGenerationNames(family: GenerationFamily): readonly string[] {
  const basename = (key: string): string => key.slice(key.lastIndexOf('/') + 1);
  return family.previous === undefined
    ? [basename(family.current)]
    : [basename(family.current), basename(family.previous)];
}

/**
 * Rule NR-22: a dependency on a package of a generation family targets <vN>, with exactly one exception —
 * the <vN> dev package's own `devDependencies` entry on the <vN-1> DEV package, which is what <vN>'s
 * upgrade tests build against. That is the whole exception: not a package below <vN>, not a runtime
 * field, not a link to <vN-1>'s payload. Every other edge into the family (from a consumer to <vN-1>,
 * from anywhere to a retired generation) is a violation. A generation may always depend on itself.
 *
 * A `file:` spec is resolved by directory. A version spec is resolved by name; when the name is shared
 * across generations (the published payload has one name in every generation) the spec must be the exact
 * version of one of them, or the check cannot tell which generation is meant and says so.
 */
export function validateGenerationDependencies(
  manifest: NpmManifest,
  packages: readonly LoadedPackage[],
): readonly Violation[] {
  const violations: Violation[] = [];
  for (const family of generationFamilies(manifest)) {
    const familyPackages = packages.filter((pkg: LoadedPackage) => generationOf(family, pkg.key) !== undefined);
    if (familyPackages.length === 0) continue;
    for (const source of packages) {
      _validateSourceEdges({
        source,
        declarations: dependencyDeclarations(source.packageJson),
        familyPackages,
        family,
        prefix: '',
        violations,
      });
    }
  }
  return violations;
}

export type ValidateGenerationMirrorPatchParameters = {
  readonly manifest: NpmManifest;
  readonly packages: readonly LoadedPackage[];
  readonly templateKey: string;
  readonly injected: {
    readonly dependencies?: DependencyMap;
    readonly devDependencies?: DependencyMap;
  };
  readonly patchLabel: string;
};

/**
 * Rule NR-22, for a dependency that is not in any committed package.json: the spec a mirror patch
 * INJECTS into a rendered manifest. The patch's output is resolved as if it were declared by the
 * template package it targets, so a pin left on <vN-1> fails here rather than in the published mirror.
 */
export function validateGenerationMirrorPatch(params: ValidateGenerationMirrorPatchParameters): readonly Violation[] {
  const { manifest, packages, templateKey, injected, patchLabel } = params;

  const template = packages.find((pkg: LoadedPackage) => pkg.key === templateKey);
  if (template === undefined) {
    return [
      {
        rule: 'NR-22',
        packageKey: packageJsonPath(templateKey),
        message: `${patchLabel} targets '${templateKey}', which is not a manifest package`,
      },
    ];
  }
  const declarations: DependencyDeclaration[] = [
    ...Object.entries(injected.dependencies ?? {}).map(([name, spec]: [string, string]) => ({
      field: 'dependencies' as const,
      name,
      spec,
    })),
    ...Object.entries(injected.devDependencies ?? {}).map(([name, spec]: [string, string]) => ({
      field: 'devDependencies' as const,
      name,
      spec,
    })),
  ];
  const violations: Violation[] = [];
  for (const family of generationFamilies(manifest)) {
    const familyPackages = packages.filter((pkg: LoadedPackage) => generationOf(family, pkg.key) !== undefined);
    if (familyPackages.length === 0) continue;
    _validateSourceEdges({
      source: template,
      declarations,
      familyPackages,
      family,
      prefix: `${patchLabel}: `,
      violations,
    });
  }
  return violations;
}

/**
 * Rule NR-23, both directions: every `sync-vendored` destination under a generation family's directory
 * sits in a live generation, and every live generation is among the directories that receive each face.
 *
 * A path left under a retired generation is the entry a rotation forgets, and it makes `sync-vendored`
 * write into a generation nothing depends on. The converse is the more dangerous half: a generation
 * missing from an entry's `to` gets no copy written and no byte comparison run, so its committed copy
 * drifts from `common-vendored/src` silently — the very failure that file exists to prevent.
 *
 * One entry writes one face, so its family targets must all name the same path below their generation
 * directory; that is what lets a missing generation be reported as the exact destination to add.
 *
 * The exception is a face NAMED for a generation — `cleartext-config-<vN>.ts`, the complete TypeScript face
 * `generate cleartext-config` emits for `<vN>`, which lands in `<vN>`'s pkg/ts renamed to `cleartext-config.ts`.
 * Judged by its SOURCE name: such a file exists for one generation by construction, so demanding it of
 * every live generation would be wrong; what is demanded instead is the converse, that it lands in the
 * generation it is named for and nowhere else. `<vN>`'s face copied into `<vN-1>` would hand `<vN-1>` constants its
 * contracts have no field for.
 *
 * The vendored manifest keeps plain paths — this only reads them.
 */
export function validateGenerationVendoredDestinations(
  manifest: NpmManifest,
  destinations: ReadonlyArray<{
    readonly to: readonly string[];
    readonly files?: readonly string[];
    readonly renamed?: Readonly<Record<string, string>>;
  }>,
): readonly Violation[] {
  const violations: Violation[] = [];
  for (const family of generationFamilies(manifest)) {
    for (const destination of destinations) {
      const targets = destination.to.flatMap((to: string) => {
        const parsed = _parseFamilyDestination(family, to);
        return parsed === undefined ? [] : [parsed];
      });
      if (targets.length === 0) continue;

      for (const target of targets) {
        if (target.generation !== 'other') continue;
        violations.push({
          rule: 'NR-23',
          packageKey: './npm-manifest.json',
          message:
            `vendored destination '${target.to}' is under ${family.family} ` +
            `but not under ${_liveDescription(family)}; retarget it to a live generation`,
        });
      }

      // An entry whose family targets are ALL retired is already fully reported above: 'retarget it to a
      // live generation' says everything, and demanding each live generation of it too would triple the
      // noise for one stale line.
      if (!targets.some((target: FamilyDestination) => target.generation !== 'other')) continue;

      const faces = [...new Set(targets.map((target: FamilyDestination) => target.face))].sort();
      if (faces.length > 1) {
        violations.push({
          rule: 'NR-23',
          packageKey: './npm-manifest.json',
          message:
            `one set of vendored files lands in ${String(faces.length)} different faces of ` +
            `${family.family} (${faces.join(', ')}); split the entry so each one names a single face`,
        });
        continue;
      }

      const face = faces[0];
      if (face === undefined) continue;

      // Judged by SOURCE names: a renamed copy lands under a stable name, and the generation is in the source.
      const sources = (destination.files ?? []).map((file: string) => destination.renamed?.[file] ?? file);
      const scoped = _scopedGenerations(family, sources);
      const [named] = scoped.values();
      if (scoped.size > 1 || (named !== undefined && sources.length > named.length)) {
        violations.push({
          rule: 'NR-23',
          packageKey: './npm-manifest.json',
          message:
            `one vendored entry mixes faces named for a generation with others (${sources.join(', ')}); ` +
            `split it so a per-generation face travels alone`,
        });
        continue;
      }
      const [scopedTo, scopedFiles] = [...scoped.entries()][0] ?? [undefined, []];
      if (scopedTo !== undefined) {
        for (const target of targets) {
          if (target.generationKey === scopedTo) continue;
          violations.push({
            rule: 'NR-23',
            packageKey: './npm-manifest.json',
            message:
              `'${scopedFiles.join(', ')}' is named for ${scopedTo.slice(2)} but lands in '${target.to}'; ` +
              `a face named for a generation is copied into that generation alone`,
          });
        }
        if (!targets.some((target: FamilyDestination) => target.generationKey === scopedTo)) {
          violations.push({
            rule: 'NR-23',
            packageKey: './npm-manifest.json',
            message:
              `no vendored destination '${scopedTo.slice(2)}/${face}' for '${scopedFiles.join(', ')}', ` +
              `the face named for it; it receives no copy and no byte comparison`,
          });
        }
        continue;
      }

      for (const generationKey of _liveGenerationKeys(family)) {
        if (targets.some((target: FamilyDestination) => target.generationKey === generationKey)) continue;
        violations.push({
          rule: 'NR-23',
          packageKey: './npm-manifest.json',
          message:
            `no vendored destination '${generationKey.slice(2)}/${face}'; ` +
            `${_roleOf(family, generationKey)} receives no copy of that face and no byte comparison, ` +
            `so its committed copy would drift unnoticed`,
        });
      }
    }
  }
  return violations;
}

/** `<name>-<gen>.<ext>`: the extension has no dot, so `-v1.0.ts` reads as `v1.0`, never as `v1` + `.0.ts`. */
const SCOPED_FILE = new RegExp(`-(${GENERATION_NAME_SOURCE})\\.[^.]+$`);

/**
 * The generation each SOURCE file is named for, `<name>-<gen>.<ext>` → `./<family>/<gen>`, grouped: the
 * files that name none are not in the map. `cleartext-config-v14.ts` → `./host-contracts-cleartext/v14`, and
 * `cleartext-config-v1.0.ts` → `./host-contracts-cleartext/v1.0`.
 */
function _scopedGenerations(family: GenerationFamily, files: readonly string[]): Map<string, string[]> {
  const scoped = new Map<string, string[]>();
  for (const file of files) {
    const match = SCOPED_FILE.exec(file);
    if (match === null) continue;
    const key = `./${family.family}/${defined(match[1], 'generation')}`;
    scoped.set(key, [...(scoped.get(key) ?? []), file]);
  }
  return scoped;
}

/** A destination inside a family: which generation it lands in, and the face it writes below it. */
type FamilyDestination = {
  readonly to: string;
  readonly generation: Generation;
  readonly generationKey: string;
  readonly face: string;
};

function _parseFamilyDestination(family: GenerationFamily, to: string): FamilyDestination | undefined {
  const key = `./${to}`;
  const generation = generationOf(family, key);
  if (generation === undefined) return undefined;
  const prefix = `./${family.family}/`;
  const [directory, ...rest] = key.slice(prefix.length).split('/');
  if (directory === undefined || rest.length === 0) return undefined;
  return {
    to,
    generation,
    generationKey: `${prefix}${directory}`,
    face: rest.join('/'),
  };
}

/**
 * The live generations' keys, <vN> first.
 */
function _liveGenerationKeys(family: GenerationFamily): readonly string[] {
  return family.previous === undefined ? [family.current] : [family.current, family.previous];
}

function _roleOf(family: GenerationFamily, generationKey: string): string {
  return generationKey === family.current ? `V(N) '${family.current}'` : `V(N-1) '${generationKey}'`;
}

/**
 * Rule NR-24: `cleartext-config.json#appliesTo.generations` names exactly the live generations of the
 * family its faces are written into — <vN> and <vN-1>, by directory basename. A retired generation left
 * in the list makes the generator write into a directory that no longer exists; a live one missing from
 * it gets no face at all, and `check-cleartext-config` cannot notice a face it was never told to expect.
 *
 * Both directions are keyed on the central file rather than on the generation, because that file is the
 * one to edit: a key naming the generation directory reads as a complete path but is not the path of
 * anything a fix would touch.
 */
export function validateGenerationCleartextConfig(
  manifest: NpmManifest,
  family: string,
  generations: readonly string[],
): readonly Violation[] {
  const target = generationFamilies(manifest).find((candidate: GenerationFamily) => candidate.family === family);
  if (target === undefined) return [];
  const live = liveGenerationNames(target);
  const violations: Violation[] = [];
  for (const gen of generations) {
    if (live.includes(gen)) continue;
    violations.push({
      rule: 'NR-24',
      packageKey: `./${CLEARTEXT_CONFIG_FILE}`,
      message: `appliesTo.generations lists '${gen}', which is not a live generation of ${family} (${live.join(', ')})`,
    });
  }
  for (const gen of live) {
    if (generations.includes(gen)) continue;
    violations.push({
      rule: 'NR-24',
      packageKey: `./${CLEARTEXT_CONFIG_FILE}`,
      message: `appliesTo.generations omits live generation '${gen}' of ${family}; ./${family}/${gen} would receive no generated face`,
    });
  }
  return violations;
}

/**
 * Rule NR-25: of a family's two live generations, <vN>'s published payload is a workspace member and
 * <vN-1>'s is not. Both generations publish one npm name, so at most one of them may be listed in an
 * installation root, and it must be the one every consumer resolves. This is the flag a rotation forgets:
 * leave it behind and the retired payload keeps claiming the shared name, which `check workspaces` reports
 * as a name assigned to two members plus a member missing from `workspaces` — two consequences, neither
 * naming the field that is actually wrong. Each generation's payload is the one its dev package declares
 * through `publishedRelPath`; that the declaration exists at all is the manifest schema's business.
 */
export function validateGenerationMemberFlags(manifest: NpmManifest): readonly Violation[] {
  const violations: Violation[] = [];
  for (const family of generationFamilies(manifest)) {
    _validatePayloadMembership({
      manifest,
      family,
      generationKey: family.current,
      expected: true,
      violations,
    });
    if (family.previous !== undefined) {
      _validatePayloadMembership({
        manifest,
        family,
        generationKey: family.previous,
        expected: false,
        violations,
      });
    }
  }
  return violations;
}

type ValidatePayloadMembershipParameters = {
  readonly manifest: NpmManifest;
  readonly family: GenerationFamily;
  readonly generationKey: string;
  readonly expected: boolean;
  readonly violations: Violation[];
};

function _validatePayloadMembership(params: ValidatePayloadMembershipParameters): void {
  const { manifest, family, generationKey, expected, violations } = params;

  const payloadKey = manifest.packages[generationKey]?.publishedRelPath;
  if (payloadKey === undefined) return;
  const payload = manifest.packages[payloadKey];
  if (payload === undefined) {
    violations.push({
      rule: 'NR-25',
      packageKey: packageJsonPath(generationKey),
      message: `declares payload '${payloadKey}', which is not a manifest package`,
    });
    return;
  }
  if (payload.member === expected) return;

  const role = expected ? `V(N) '${family.current}'` : `V(N-1) '${family.previous ?? ''}'`;
  const because = expected
    ? `it is the directory the shared published name resolves to, so it must be listed in an installation root`
    : `it shares its published name with V(N)'s payload, and listing both would make that name ambiguous`;
  violations.push({
    rule: 'NR-25',
    packageKey: packageJsonPath(payloadKey),
    message:
      `the published payload of ${role} of ${family.family} must set 'member': ${String(expected)}, not ` +
      `${String(payload.member)}: ${because}`,
  });
}

/**
 * Rule NR-26: <vN> declares `test:upgrade` and <vN-1> does not.
 *
 * A generation can prove most of itself alone; the upgrade FROM the older generation it can only prove
 * against a real <vN-1> stack, so that suite lives behind its own verb and the Makefile asks it of <vN>
 * only. The rule holds both ends of that arrangement. Missing on <vN>: a new generation was wired up
 * without the one suite that exercises the migration consumers will actually run. Still present on
 * <vN-1>: the rotation left behind a verb whose previous generation is gone — nothing invokes it, so
 * nothing fails, and it sits there looking like coverage. npm cannot report that one: a missing script
 * breaks the run that asks for it, while a script nobody asks for is indistinguishable from a passing
 * suite. Only a rule that knows which generation is <vN-1> can say it.
 *
 * A family with no <vN-1> is exempt: there is no older stack to upgrade from, so the verb would have
 * nothing to run.
 */
export function validateGenerationUpgradeSuite(
  manifest: NpmManifest,
  packages: readonly LoadedPackage[],
): readonly Violation[] {
  const violations: Violation[] = [];
  for (const family of generationFamilies(manifest)) {
    if (family.previous === undefined) continue;
    const current = packages.find((pkg: LoadedPackage) => pkg.key === family.current);
    const previous = packages.find((pkg: LoadedPackage) => pkg.key === family.previous);
    if (current !== undefined && !_hasUpgradeSuite(current)) {
      violations.push({
        rule: 'NR-26',
        packageKey: packageJsonPath(current.key),
        message:
          `V(N) of ${family.family} must define a non-empty 'test:upgrade' script: it is the suite that ` +
          `upgrades a live V(N-1) '${family.previous}' stack, and only V(N) has a V(N-1) to run it against`,
      });
    }
    if (previous !== undefined && _hasUpgradeSuite(previous)) {
      violations.push({
        rule: 'NR-26',
        packageKey: packageJsonPath(previous.key),
        message:
          `V(N-1) of ${family.family} must not define 'test:upgrade': the generation it upgraded from is ` +
          `retired, so nothing invokes the verb and nothing fails — remove it with the suite it ran`,
      });
    }
  }
  return violations;
}

function _hasUpgradeSuite(pkg: LoadedPackage): boolean {
  return (pkg.packageJson.scripts?.['test:upgrade'] ?? '').trim() !== '';
}

type ValidateSourceEdgesParameters = {
  readonly source: LoadedPackage;
  readonly declarations: readonly DependencyDeclaration[];
  readonly familyPackages: readonly LoadedPackage[];
  readonly family: GenerationFamily;
  readonly prefix: string;
  readonly violations: Violation[];
};

function _validateSourceEdges(params: ValidateSourceEdgesParameters): void {
  const { source, declarations, familyPackages, family, prefix, violations } = params;

  for (const declaration of declarations) {
    const target = _resolveTarget({
      source,
      declaration,
      familyPackages,
      family,
      prefix,
      violations,
    });
    if (target === undefined) continue;
    _checkEdge({
      source,
      declaration,
      target,
      family,
      prefix,
      violations,
    });
  }
}

type CheckEdgeParameters = {
  readonly source: LoadedPackage;
  readonly declaration: DependencyDeclaration;
  readonly target: LoadedPackage;
  readonly family: GenerationFamily;
  readonly prefix: string;
  readonly violations: Violation[];
};

function _checkEdge(params: CheckEdgeParameters): void {
  const { source, declaration, target, family, prefix, violations } = params;

  const targetGeneration = generationOf(family, target.key);
  if (targetGeneration === undefined) return;
  // A generation may always depend on itself, live or retired.
  if (generationOf(family, source.key) !== undefined && _sameGenerationDirectory(family, source, target)) return;
  if (targetGeneration === 'current') return;

  const reason =
    targetGeneration === 'previous'
      ? _upgradeTestEdgeViolation({
          source,
          declaration,
          target,
          family,
        })
      : `${target.key} is a generation of ${family.family} that is neither V(N) nor V(N-1); ` +
        `only V(N) '${family.current}' may be depended on from outside its own generation`;
  if (reason === undefined) return;
  violations.push({
    rule: 'NR-22',
    packageKey: packageJsonPath(source.key),
    message: `${prefix}package '${declaration.name}' in '${declaration.field}' ${reason}`,
  });
}

type UpgradeTestEdgeViolationParameters = {
  readonly source: LoadedPackage;
  readonly declaration: DependencyDeclaration;
  readonly target: LoadedPackage;
  readonly family: GenerationFamily;
};

/**
 * The single edge that may cross from <vN> into <vN-1>: the <vN> dev package's own `devDependencies`
 * entry on the <vN-1> DEV package, which is what its upgrade tests build against. Anything else — a
 * package below <vN> rather than <vN> itself, a runtime field, or a link to <vN-1>'s payload instead of
 * its dev root — would put <vN-1> on a shipping path, and <vN-1> exists only to be tested against.
 * Returns undefined when the edge is that one, or the reason it is not.
 */
function _upgradeTestEdgeViolation(params: UpgradeTestEdgeViolationParameters): string | undefined {
  const { source, declaration, target, family } = params;

  const previous = family.previous ?? '';
  const intro = `targets ${target.key}, V(N-1) '${previous}' of ${family.family}`;
  if (source.key !== family.current) {
    return (
      `${intro}; only the V(N) dev package '${family.current}' itself may depend on V(N-1), ` +
      `and only for its upgrade tests`
    );
  }
  if (target.key !== family.previous) {
    return `${intro}; V(N) may depend on the V(N-1) dev package '${previous}' only, not on a package below it`;
  }
  if (declaration.field !== 'devDependencies') {
    return (
      `${intro} from '${declaration.field}'; V(N-1) exists only to be tested against, ` +
      `so V(N) may depend on it from 'devDependencies' only`
    );
  }
  return undefined;
}

type ResolveTargetParameters = {
  readonly source: LoadedPackage;
  readonly declaration: DependencyDeclaration;
  readonly familyPackages: readonly LoadedPackage[];
  readonly family: GenerationFamily;
  readonly prefix: string;
  readonly violations: Violation[];
};

function _resolveTarget(params: ResolveTargetParameters): LoadedPackage | undefined {
  const { source, declaration, familyPackages, family, prefix, violations } = params;

  if (declaration.spec.startsWith('file:')) {
    // Unresolvable links and tarballs are NR-15's and NR-16's business; here only a link INTO the family matters.
    if (declaration.spec.endsWith('.tgz')) return undefined;
    const linked = resolve(source.directory, declaration.spec.slice('file:'.length));
    return familyPackages.find((candidate: LoadedPackage) => resolve(candidate.directory) === linked);
  }

  const candidates = familyPackages.filter(
    (candidate: LoadedPackage) => candidate.packageJson.name === declaration.name,
  );
  if (candidates.length === 0) return undefined;
  if (candidates.length === 1) return candidates[0];

  // One published name, several generations: only an exact version singles one out.
  const exact = isExactVersion(declaration.spec)
    ? candidates.filter((candidate: LoadedPackage) => candidate.packageJson.version === declaration.spec)
    : [];
  if (exact.length === 1) return exact[0];

  // A range over a shared name cannot say which generation is meant; report rather than guess.
  violations.push({
    rule: 'NR-22',
    packageKey: packageJsonPath(source.key),
    message:
      `${prefix}package '${declaration.name}' in '${declaration.field}' is "${declaration.spec}", a name shared by ` +
      `${candidates.length} generations of ${family.family} (${candidates.map((pkg: LoadedPackage) => pkg.key).join(', ')}); ` +
      `use a file: path to V(N) '${family.current}'`,
  });
  return undefined;
}

function _liveDescription(family: GenerationFamily): string {
  return family.previous === undefined
    ? `V(N) '${family.current}'`
    : `V(N) '${family.current}' or V(N-1) '${family.previous}'`;
}

function _isAtOrBelow(key: string, generationKey: string): boolean {
  return key === generationKey || key.startsWith(`${generationKey}/`);
}

/**
 * Two 'other' packages share a generation when their first path segment below the family directory agrees.
 */
function _sameGenerationDirectory(family: GenerationFamily, left: LoadedPackage, right: LoadedPackage): boolean {
  const prefix = `./${family.family}/`;
  const segment = (key: string): string => key.slice(prefix.length).split('/')[0] ?? '';
  return segment(left.key) === segment(right.key);
}
