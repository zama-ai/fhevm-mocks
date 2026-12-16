import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { fileInPackage, packageJsonPath } from './package-names.ts';
import { type ForgeConfigReader, forgeFmtSettings, memoizedForgeConfigReader } from '../forge-config.ts';
import { packageDirectory } from '../paths.ts';

export type FoundryInspection = {
  readonly actualVersion?: string;
  readonly fmtPackageKeys: readonly string[];
  readonly violations: readonly Violation[];
};

export type ForgeVersionReader = () => string;

export type PublishedForgeScriptsInput = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
};

/**
 * TOPOR-05.5: a `published` package declares no non-empty `forge:fmt` or `forge:lint`; they and `foundry.toml` go on
 * its dev owner.
 */
export function validatePublishedForgeScripts(input: PublishedForgeScriptsInput): readonly Violation[] {
  const violations: Violation[] = [];

  for (const key of Object.keys(input.manifest.packages).sort()) {
    if (input.manifest.packages[key]?.kind !== 'published') continue;

    const packageJsonFile = join(packageDirectory(input.workspaceRoot, key), 'package.json');
    for (const script of ['forge:fmt', 'forge:lint'] as const) {
      if (!declaresScript(packageJsonFile, script)) continue;

      violations.push({
        rule: 'NR-03',
        subRule: 'TOPOR-05.5',
        packageKey: packageJsonPath(key),
        message: `published package must not declare '${script}'; the script and foundry.toml belong on its dev owner`,
      });
    }
  }

  return violations;
}

export function inspectFoundry(
  workspaceRoot: string,
  manifest: NpmManifest,
  readForgeVersion: ForgeVersionReader = installedForgeVersion,
  readForgeConfig: ForgeConfigReader = memoizedForgeConfigReader(),
): FoundryInspection {
  const violations: Violation[] = [];
  const expectedVersion = manifest.foundry?.version;
  const fmtPackageKeys = Object.keys(manifest.packages)
    .sort()
    .filter(
      (key) =>
        manifest.packages[key]?.kind !== 'published' &&
        existsSync(join(packageDirectory(workspaceRoot, key), 'foundry.toml')),
    );

  violations.push(
    ...validatePublishedForgeScripts({
      workspaceRoot,
      manifest,
    }),
  );

  for (const key of Object.keys(manifest.packages).sort()) {
    const directory = packageDirectory(workspaceRoot, key);
    const packageJsonFile = join(directory, 'package.json');
    if (!declaresScript(packageJsonFile, 'forge:fmt')) continue;
    if (manifest.packages[key]?.kind === 'published') {
      continue;
    }
    if (existsSync(join(directory, 'foundry.toml'))) continue;
    violations.push({
      rule: 'NR-30',
      packageKey: packageJsonPath(key),
      message: "package declares 'forge:fmt' but has no 'foundry.toml' in the same directory",
    });
  }

  if (expectedVersion === undefined) {
    violations.push({
      rule: 'NR-29',
      packageKey: './npm-manifest.json',
      message: "must declare the repository Foundry version in 'foundry.version'",
    });
  }

  for (const key of Object.keys(manifest.packages).sort()) {
    const pinFile = join(packageDirectory(workspaceRoot, key), '.foundry-version');
    if (!existsSync(pinFile)) continue;
    violations.push({
      rule: 'NR-29',
      packageKey: fileInPackage(key, '.foundry-version'),
      message: 'remove this file; the central pin is npm-manifest.json#foundry.version',
    });
  }

  let actualVersion: string | undefined;
  try {
    actualVersion = parseForgeVersion(readForgeVersion());
  } catch (error) {
    violations.push({
      rule: 'NR-29',
      packageKey: '.',
      message: `unable to read the installed forge version${expectedVersion === undefined ? '' : ` (expected '${expectedVersion}')`}: ${errorMessage(error)}`,
    });
    return { fmtPackageKeys, violations };
  }

  if (expectedVersion !== undefined && actualVersion !== expectedVersion) {
    violations.push({
      rule: 'NR-29',
      packageKey: './npm-manifest.json',
      message: `installed forge is '${actualVersion}'; npm-manifest.json requires '${expectedVersion}' (run 'foundryup --install ${expectedVersion}')`,
    });
  }

  validateForgeFmtConfig(workspaceRoot, manifest, fmtPackageKeys, violations, readForgeConfig);

  return { actualVersion, fmtPackageKeys, violations };
}

function validateForgeFmtConfig(
  workspaceRoot: string,
  manifest: NpmManifest,
  packageKeys: readonly string[],
  violations: Violation[],
  readForgeConfig: ForgeConfigReader,
): void {
  if (packageKeys.length === 0) return;

  const sharedFile = join(workspaceRoot, 'foundry.base.toml');
  if (!existsSync(sharedFile)) {
    violations.push({
      rule: 'NR-30',
      packageKey: './foundry.base.toml',
      message: 'Foundry projects require this shared configuration',
    });
    return;
  }

  // The expected side is resolved by forge too, via FOUNDRY_CONFIG — not by parsing the shared file.
  // Both sides then come from the same resolver, so they cannot disagree about defaults or syntax.
  let expected: ReadonlyMap<string, string>;
  try {
    expected = forgeFmtSettings(readForgeConfig(workspaceRoot, sharedFile));
  } catch (error) {
    violations.push({
      rule: 'NR-30',
      packageKey: './foundry.base.toml',
      message: `unable to resolve through forge: ${errorMessage(error)}`,
    });
    return;
  }

  for (const key of packageKeys) {
    const directory = packageDirectory(workspaceRoot, key);
    const configFile = join(directory, 'foundry.toml');

    // A standalone project is copied OUT of the workspace by the consumer runner and installed on its
    // own, so there is no shared file to extend from where it runs; it restates the policy inline, and
    // the effective-settings comparison below is what holds it to the shared values.
    const standalone = manifest.packages[key]?.kind === 'standalone';
    if (!standalone && !extendsSharedFoundryConfig(configFile, sharedFile)) {
      violations.push({
        rule: 'NR-30',
        packageKey: fileInPackage(key, 'foundry.toml'),
        message: "must set '[profile.default].extends' to the workspace 'foundry.base.toml'",
      });
    }

    let effective: ReadonlyMap<string, string>;
    try {
      effective = forgeFmtSettings(readForgeConfig(directory));
    } catch (error) {
      violations.push({
        rule: 'NR-30',
        packageKey: fileInPackage(key, 'foundry.toml'),
        message: `unable to read effective Forge configuration: ${errorMessage(error)}`,
      });
      continue;
    }

    for (const [setting, expectedValue] of expected) {
      // `ignore` is per-package by nature: each project ignores its own fixture paths, so the shared
      // file deliberately does not set it and a comparison here would fail on every package.
      if (setting === 'ignore') continue;
      const actualValue = effective.get(setting);
      if (actualValue === undefined) {
        violations.push({
          rule: 'NR-30',
          packageKey: fileInPackage(key, 'foundry.toml'),
          message: `effective '[fmt].${setting}' is missing; foundry.base.toml requires ${expectedValue}`,
        });
      } else if (actualValue !== expectedValue) {
        violations.push({
          rule: 'NR-30',
          packageKey: fileInPackage(key, 'foundry.toml'),
          message: `effective '[fmt].${setting}' is ${actualValue}; foundry.base.toml requires ${expectedValue}`,
        });
      }
    }
  }
}

function declaresScript(packageJsonFile: string, script: string): boolean {
  if (!existsSync(packageJsonFile)) return false;
  try {
    const parsed = JSON.parse(readFileSync(packageJsonFile, 'utf8')) as { scripts?: unknown };
    const scripts = parsed.scripts;
    if (typeof scripts !== 'object' || scripts === null || Array.isArray(scripts)) return false;
    const command = (scripts as Record<string, unknown>)[script];
    return typeof command === 'string' && command.trim().length > 0;
  } catch {
    // package-json validation owns malformed manifests.
    return false;
  }
}

function extendsSharedFoundryConfig(configFile: string, sharedFile: string): boolean {
  const lines = readFileSync(configFile, 'utf8').split(/\r?\n/);
  let inDefaultProfile = false;
  for (const line of lines) {
    if (/^\s*\[/.test(line)) {
      inDefaultProfile = /^\s*\[profile\.default\]\s*(?:#.*)?$/.test(line);
      continue;
    }
    if (!inDefaultProfile) continue;
    const match = /^\s*extends\s*=\s*(["'])(.*?)\1\s*(?:#.*)?$/.exec(line);
    if (match?.[2] === undefined) continue;
    return resolve(dirname(configFile), match[2]) === resolve(sharedFile);
  }
  return false;
}

export function parseForgeVersion(output: string): string {
  const match = /^forge Version:\s*(\S+)\s*$/m.exec(output);
  if (match?.[1] === undefined) throw new Error("unexpected output from 'forge --version'");
  return match[1];
}

function installedForgeVersion(): string {
  return execFileSync('forge', ['--version'], { encoding: 'utf8' });
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
    return "'forge' is not installed or not on PATH";
  return error instanceof Error ? error.message : String(error);
}
