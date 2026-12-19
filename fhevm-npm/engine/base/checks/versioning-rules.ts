// The checks of the Versioning book (rules/versioning/) that `check --rule` runs: VERSR-01 to VERSR-04. Each returns
// its findings, each with its sub-rule, and what it cannot decide.

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';

import { type NpmManifest, isNpmPublished } from '../../manifest.ts';
import {
  HH_V2_CONSTANTS_FILE,
  hhV2ConstantsEntries,
  renderHhV2Constants,
} from '../../commands/sync-hh-v2-constants.ts';
import { isUnder } from '../bump-selector.ts';
import { celFacts } from '../cel/facts.ts';
import type { Violation } from '../diagnostics.ts';
import { type DependencyField, type LoadedPackage, loadPackages } from '../npm.ts';
import { tarballPackageJson, validateRenderedRanges } from '../publish-check.ts';
import { type Packer, publishPack } from '../publish-pack.ts';
import { type RenderedPackageJson, linkedPayload, renderPackageJson } from '../publish-render.ts';
import { type GitRunner, releasesOf, runGit, tagsNotFetched } from '../releases.ts';
import { compareVersions, parseVersion } from '../semver.ts';
import { inspectVersions } from '../version-check.ts';
import { VERSIONS_FILE, type VersionsFile, loadVersions, validateVersionGraph } from '../versions.ts';
import type { RuleDecision } from './vendoring-rules.ts';

const VERSIONS_KEY = `./${VERSIONS_FILE}`;
const VERSIONS_SCHEMA = join(import.meta.dirname, '..', '..', '..', 'schemas', 'versions.schema.json');

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const notDecided = (reason: string): RuleDecision => ({ violations: [], undecided: [reason] });

/** The highest of some versions, in SemVer precedence. */
function highest(versions: readonly string[]): string | undefined {
  return [...versions].sort((left, right) => compareVersions(parseVersion(left)!, parseVersion(right)!)).at(-1);
}

/**
 * VERSR-01: the schema of versions.json decides .1 (its pattern errors under `packages`), the version graph .2 and .3.
 * The CEL rule VERSR-01.4 judges every central version against its line; a central version 0.0.0 passes there, and is
 * judged here: exempt only while its package has no release, which reads the tags.
 */
export function decideVersr01(workspaceRoot: string, manifest: NpmManifest, git: GitRunner = runGit): RuleDecision {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(join(workspaceRoot, VERSIONS_FILE), 'utf8')) as unknown;
  } catch (error) {
    return notDecided(`VERSR-01 is not decided: ${VERSIONS_FILE} cannot be read: ${errorMessage(error)}`);
  }
  const violations: Violation[] = [];
  const undecided: string[] = [];
  const validate = new Ajv2020({ allErrors: true, strict: true, strictTypes: false }).compile(
    JSON.parse(readFileSync(VERSIONS_SCHEMA, 'utf8')) as object,
  );
  if (!validate(raw)) {
    for (const error of validate.errors ?? []) {
      const key = /^\/packages\/(.+)$/.exec(error.instancePath)?.[1]?.replaceAll('~1', '/').replaceAll('~0', '~');
      if (key !== undefined && error.keyword === 'pattern') {
        const value = (raw as { packages: Record<string, unknown> }).packages[key];
        violations.push({
          rule: 'VERSR-01',
          subRule: 'VERSR-01.1',
          packageKey: VERSIONS_KEY,
          message: `'${key}' is ${JSON.stringify(value)}, not canonical SemVer (x.y.z or x.y.z-pre, no leading zero)`,
        });
      } else {
        undecided.push(`VERSR-01 is not decided: ${VERSIONS_FILE}${error.instancePath} ${error.message ?? ''}`);
      }
    }
  }
  if (undecided.length > 0) return { violations, undecided };

  let versions: VersionsFile;
  try {
    versions = loadVersions(workspaceRoot);
  } catch (error) {
    return { violations, undecided: [`VERSR-01 is not decided: ${errorMessage(error)}`] };
  }
  // .1 is the schema's, above; .2 is decided by VERSR-01.2.cel.
  violations.push(
    ...validateVersionGraph(manifest, versions).filter((violation) => violation.subRule === 'VERSR-01.3'),
  );
  try {
    const exemption = zeroVersionExemption(workspaceRoot, manifest, git);
    violations.push(...exemption.violations);
    undecided.push(...exemption.undecided);
  } catch (error) {
    undecided.push(`VERSR-01.4 is not decided: ${errorMessage(error)}`);
  }
  return { violations, undecided };
}

type LineFacts = {
  readonly releaseLine?: string;
  readonly packages: Readonly<
    Record<
      string,
      {
        readonly kind?: string;
        readonly central?: string;
        readonly generation?: string;
        readonly generationLine?: string;
      }
    >
  >;
};

/** VERSR-01.4's exemption: a package at 0.0.0 off its line passes only while it has no release (VERSD-04). */
function zeroVersionExemption(workspaceRoot: string, manifest: NpmManifest, git: GitRunner): RuleDecision {
  const facts = celFacts(workspaceRoot, manifest) as unknown as LineFacts;
  const violations: Violation[] = [];
  const undecided: string[] = [];
  for (const [key, entry] of Object.entries(facts.packages)) {
    if (entry.kind !== 'published' || entry.central !== '0.0.0') continue;
    const line = entry.generationLine ?? (entry.generation === undefined ? facts.releaseLine : undefined);
    if (line === undefined || '0.0.0'.startsWith(`${line}.`)) continue;
    const where = entry.generationLine === undefined ? 'off the branch release line' : "off its generation's line";
    const reason = tagsNotFetched(workspaceRoot, git);
    if (reason !== undefined) {
      undecided.push(
        `VERSR-01.4 ${key}: its central version is 0.0.0, ${where}, and ${reason}, so whether it has a release is not known`,
      );
      continue;
    }
    const release = highest(releasesOf(workspaceRoot, key, { git }));
    if (release === undefined) continue;
    violations.push({
      rule: 'VERSR-01',
      subRule: 'VERSR-01.4',
      packageKey: VERSIONS_KEY,
      message: `'${key}' is 0.0.0, ${where}, after its release ${release}`,
    });
  }
  return { violations, undecided };
}

/** VERSR-02: `version check` decides .1 to .4; the Hardhat 2 constant decides .5. Not decided while VERSR-01 breaks. */
export function decideVersr02(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  let violations: Violation[];
  try {
    violations = [...inspectVersions(workspaceRoot, manifest).violations];
  } catch (error) {
    return notDecided(`VERSR-02 is not decided: ${errorMessage(error)}`);
  }
  if (violations.some((violation) => violation.subRule?.startsWith('VERSR-02.') !== true)) {
    return notDecided(`VERSR-02 is not decided: ${VERSIONS_FILE} breaks VERSR-01; run check --rule VERSR-01`);
  }
  // VERSR-02.1 is decided by VERSR-02.1.cel.
  violations = violations.filter((violation) => violation.subRule !== 'VERSR-02.1');
  const undecided: string[] = [];
  // Hardhat 2 only: gone with hardhat/v2, and VERSR-02.5 with it.
  if (existsSync(join(workspaceRoot, HH_V2_CONSTANTS_FILE))) {
    try {
      const entry = hhV2ConstantsEntries(workspaceRoot).find(
        (each) => each.block === 'FHEVM_HOST_CONTRACTS_CLEARTEXT_PACKAGE',
      );
      const text = readFileSync(join(workspaceRoot, HH_V2_CONSTANTS_FILE), 'utf8');
      if (entry !== undefined && renderHhV2Constants(text, [entry]) !== text) {
        violations.push({
          rule: 'NR-88',
          subRule: 'VERSR-02.5',
          packageKey: `./${HH_V2_CONSTANTS_FILE}`,
          message: `does not record ${entry.packageName}@${entry.version} in both spots — run \`sync hh-v2-constants\``,
        });
      }
    } catch (error) {
      undecided.push(`VERSR-02.5 is not decided: ${errorMessage(error)}`);
    }
  }
  return { violations, undecided };
}

/** How `check --rule VERSR-03` judges: with a packer (`--pack`), the tarball of each package, else its render. */
export type Versr03Options = { readonly packer?: Packer };

/**
 * VERSR-03: the DISTD-06 npm render of each npm-published payload, each `file:` link resolved by folder. With a
 * packer, each payload is packed into a temp folder and the `package.json` inside its tarball is judged, as
 * `publish check` judges it, with no registry access.
 */
export function decideVersr03(
  workspaceRoot: string,
  manifest: NpmManifest,
  options: Versr03Options = {},
): RuleDecision {
  let versions: VersionsFile;
  try {
    versions = loadVersions(workspaceRoot);
  } catch (error) {
    return notDecided(`VERSR-03 is not decided: ${errorMessage(error)}`);
  }
  const packages = loadPackages(workspaceRoot, manifest);
  const violations: Violation[] = [];
  const undecided: string[] = [];
  let published = false;
  for (const pkg of packages) {
    if (pkg.inventory.kind !== 'published' || !isNpmPublished(pkg.inventory)) continue;
    published = true;
    if (options.packer !== undefined) {
      try {
        violations.push(...packedRangeFindings(workspaceRoot, manifest, pkg, packages, versions, options.packer));
      } catch (error) {
        undecided.push(
          `VERSR-03.1 ${pkg.key} is not decided: its tarball cannot be packed or read: ${errorMessage(error)}`,
        );
      }
      continue;
    }
    let rendered: RenderedPackageJson;
    try {
      rendered = renderPackageJson(pkg, packages, versions);
    } catch (error) {
      undecided.push(`VERSR-03.1 ${pkg.key} is not decided: ${errorMessage(error)}`);
      continue;
    }
    violations.push(...renderedRangeFindings(pkg, rendered, packages, versions));
  }
  // With no packer the tarballs, the other half of VERSR-03.1, are not judged.
  if (published && options.packer === undefined) {
    undecided.push(
      'VERSR-03.1 is not decided on the tarballs (the DISTD-06 npm render): run check --rule VERSR-03 --pack, which ' +
        'packs each npm-published package',
    );
  }
  return { violations, undecided };
}

// Packs one payload into a temp folder, judges the ranges of its tarball's package.json, and removes the folder.
function packedRangeFindings(
  workspaceRoot: string,
  manifest: NpmManifest,
  pkg: LoadedPackage,
  packages: readonly LoadedPackage[],
  versions: VersionsFile,
  packer: Packer,
): readonly Violation[] {
  const outDir = mkdtempSync(join(tmpdir(), 'fhevm-npm-versr-03-'));
  try {
    const tarball = publishPack(workspaceRoot, manifest, pkg.key, { outDir, pack: packer });
    return validateRenderedRanges(pkg, tarballPackageJson(tarball), packages, versions);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

/** Each rendered `file:` link whose range is not the VERSD-03 rendered range of the payload it resolves to by folder. */
export function renderedRangeFindings(
  pkg: LoadedPackage,
  rendered: RenderedPackageJson,
  packages: readonly LoadedPackage[],
  versions: VersionsFile,
): readonly Violation[] {
  return rendered.replacements.flatMap((replacement) => {
    const declaration = { field: replacement.field as DependencyField, name: replacement.name, spec: replacement.from };
    const target = linkedPayload(pkg, declaration, packages);
    const central = target === undefined ? undefined : versions.packages[target.key];
    if (target === undefined || central === undefined) return [];
    const expected = central.includes('-') ? central : `~${central}`;
    if (replacement.to === expected) return [];
    return [
      {
        rule: 'VERSR-03',
        subRule: 'VERSR-03.1',
        packageKey: `${pkg.key}/package.json`,
        message: `renders '${replacement.name}' as "${replacement.to}"; the payload its file: link resolves to (${target.key}) is at ${central}, so "${expected}"`,
      },
    ];
  });
}

/** VERSR-04: no central version below the highest release on its line that HEAD reaches; the previous generation aside. */
export function decideVersr04(workspaceRoot: string, manifest: NpmManifest, git: GitRunner = runGit): RuleDecision {
  const reason = tagsNotFetched(workspaceRoot, git);
  if (reason !== undefined) {
    const fetch = reason === 'the clone is shallow' ? 'git fetch --unshallow --tags' : 'git fetch --tags';
    return notDecided(
      `VERSR-04: ${reason}, so its releases are not known: fetch the release tags (\`${fetch}\`) and run it again`,
    );
  }
  let versions: VersionsFile;
  try {
    versions = loadVersions(workspaceRoot);
  } catch (error) {
    return notDecided(`VERSR-04 is not decided: ${errorMessage(error)}`);
  }
  const previous = Object.values(manifest.generations ?? {}).flatMap(({ previous: folder }) =>
    folder === undefined ? [] : [folder.path],
  );
  const violations: Violation[] = [];
  const undecided: string[] = [];
  for (const [key, central] of Object.entries(versions.packages)) {
    if (previous.some((folder) => isUnder(folder, key))) continue;
    const parsed = parseVersion(central);
    // A value that is not canonical is VERSR-01.1's finding; here it has no precedence to compare.
    if (parsed === undefined) {
      undecided.push(
        `VERSR-04.1 is not decided for '${key}': its central version ${central} is not canonical SemVer (VERSR-01.1): ` +
          'run check --rule VERSR-01',
      );
      continue;
    }
    const line = `${String(parsed.major)}.${String(parsed.minor)}`;
    const release = highest(releasesOf(workspaceRoot, key, { reachable: true, line, git }));
    if (release === undefined || compareVersions(parsed, parseVersion(release)!) >= 0) continue;
    violations.push({
      rule: 'VERSR-04',
      subRule: 'VERSR-04.1',
      packageKey: VERSIONS_KEY,
      message: `'${key}' is ${central}, below its release ${release}`,
    });
  }
  return { violations, undecided };
}
