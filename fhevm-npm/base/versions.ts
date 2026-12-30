// `sdk/versions.json` is the one authority for every published payload's version (PACKAGE_VERSIONS_PLAN.md).
// This module reads it and proves it agrees with the manifest: one entry per `kind: published` payload,
// in manifest order, every value canonical SemVer. Package.json versions are derived from it, never read
// into it — the only exception was the bootstrap commit that created the file.

import type { NpmManifest, NpmManifestEntry } from '../manifest.ts';
import type { GenerationFamily } from './checks/generations.ts';
import type { Violation } from './diagnostics.ts';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { generationFamilies, generationOf } from './checks/generations.ts';
import { generationVersionLabel, parseGenerationName } from './generation-names.ts';
import { isCanonicalVersion, parseVersion } from './semver.ts';

/** Beside npm-manifest.json at the workspace root; hardcoded like the manifest's own name. */
export const VERSIONS_FILE = 'versions.json';
export const VERSIONS_SCHEMA_REFERENCE = './fhevm-npm/schemas/versions.schema.json';

const versionsFileSchema = z.object({
  $schema: z.literal(VERSIONS_SCHEMA_REFERENCE),
  schemaVersion: z.literal(1),
  packages: z.record(z.string(), z.string()),
});

export type VersionsFile = z.infer<typeof versionsFileSchema>;

export function versionsPath(workspaceRoot: string): string {
  return join(workspaceRoot, VERSIONS_FILE);
}

/**
 * The parsed file; a missing or malformed file is an error, not a violation, because nothing can run without it.
 */
export function loadVersions(workspaceRoot: string): VersionsFile {
  const file = versionsPath(workspaceRoot);
  if (!existsSync(file)) throw new Error(`${VERSIONS_FILE} is missing at the workspace root: ${file}`);
  const parsed = versionsFileSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!parsed.success)
    throw new Error(`${VERSIONS_FILE}: ${parsed.error.issues.map((i: z.core.$ZodIssue) => i.message).join('; ')}`);
  return parsed.data;
}

/**
 * The manifest keys that must have a central version, in the order the file must list them.
 */
export function publishedPayloadKeys(manifest: NpmManifest): readonly string[] {
  return Object.entries(manifest.packages)
    .filter(([, entry]: [string, NpmManifestEntry]) => entry.kind === 'published')
    .map(([key]: [string, NpmManifestEntry]) => key);
}

/**
 * Coverage both ways, canonical values, manifest order, versions that fit their generation: the graph is valid when
 * this returns nothing.
 */
export function validateVersionGraph(manifest: NpmManifest, versions: VersionsFile): readonly Violation[] {
  const expected = publishedPayloadKeys(manifest);
  const actual = Object.keys(versions.packages);
  return [
    ...expected
      .filter((key: string) => !actual.includes(key))
      .map((key: string) => _coverage(key, 'is a published payload with no entry here')),
    ...actual
      .filter((key: string) => !expected.includes(key))
      .map((key: string) => _coverage(key, 'is not a published payload; remove this entry')),
    ...actual.flatMap((key: string) => _canonical(key, versions.packages[key] ?? '')),
    ..._orderViolations(expected, actual),
    ...generationFamilies(manifest).flatMap((family: GenerationFamily) => _generationViolations(family, versions)),
  ];
}

/**
 * Each generation has its own major.minor, and every other payload has the version of the current generation: a user
 * then sees from the numbers alone which packages work together. The previous generation is released from its own
 * branch, so its version is free to differ. A value that is not SemVer is skipped: `_canonical` reports it.
 */
function _generationViolations(family: GenerationFamily, versions: VersionsFile): readonly Violation[] {
  const entries = Object.entries(versions.packages).filter(([, value]: [string, string]) => isCanonicalVersion(value));
  const misfits = entries.flatMap(([key, value]: [string, string]) => {
    const generation = generationOf(family, key);
    const directory = generation === 'current' || generation === 'previous' ? family[generation] : undefined;
    if (directory === undefined) return [];
    const name = generationNameOf(directory);
    const expected = parseGenerationName(name);
    if (expected === undefined) return [_violation(`'${key}': ${name} is not a generation name, such as v14 or v1.0`)];
    const version = parseVersion(value);
    if (version?.major === expected.major && version.minor === expected.minor) return [];
    return [_violation(`'${key}' is "${value}", but ${name} is released as ${generationVersionLabel(expected)}.x`)];
  });
  // Without a sound version for the current generation, comparing the others with it would only repeat the error.
  const current = entries.find(([key]: [string, string]) => generationOf(family, key) === 'current');
  if (misfits.length > 0 || current === undefined) return misfits;
  const [currentKey, currentVersion] = current;
  return entries
    .filter(([key, value]: [string, string]) => generationOf(family, key) === undefined && value !== currentVersion)
    .map(([key, value]: [string, string]) =>
      _violation(
        `'${key}' is "${value}", but '${currentKey}' is "${currentVersion}": the packages of a generation are ` +
          'released together, so give them all the same version, even those that did not change',
      ),
    );
}

/**
 * `./host-contracts-cleartext/v14` → `v14`.
 */
export function generationNameOf(directory: string): string {
  return directory.slice(directory.lastIndexOf('/') + 1);
}

function _violation(message: string): Violation {
  return {
    rule: 'NR-36',
    packageKey: `./${VERSIONS_FILE}`,
    message,
  };
}

function _coverage(key: string, message: string): Violation {
  return {
    rule: 'NR-36',
    packageKey: `./${VERSIONS_FILE}`,
    message: `'${key}' ${message}`,
  };
}

function _canonical(key: string, value: string): readonly Violation[] {
  if (isCanonicalVersion(value)) return [];
  return [
    {
      rule: 'NR-36',
      packageKey: `./${VERSIONS_FILE}`,
      message: `'${key}' is "${value}", not canonical SemVer (x.y.z or x.y.z-pre)`,
    },
  ];
}

/**
 * Only judged on the keys both sides share, so a coverage gap is reported once, not twice.
 */
function _orderViolations(expected: readonly string[], actual: readonly string[]): readonly Violation[] {
  const shared = actual.filter((key: string) => expected.includes(key));
  const inManifestOrder = expected.filter((key: string) => shared.includes(key));
  if (shared.join('\n') === inManifestOrder.join('\n')) return [];
  return [
    {
      rule: 'NR-36',
      packageKey: `./${VERSIONS_FILE}`,
      message: `entries must follow npm-manifest.json order: ${inManifestOrder.join(', ')}`,
    },
  ];
}
