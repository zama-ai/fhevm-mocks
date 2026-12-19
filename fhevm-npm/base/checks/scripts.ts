import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

import {
  type ConsumerModuleKind,
  type NpmManifest,
  isGitOnly,
  isNpmPackage,
  registeredConsumerKeys,
} from '../../manifest.ts';
import type { SubRuleId, Violation, ViolationTag } from '../diagnostics.ts';
import { packageJsonPath } from './package-names.ts';
import { forgeArtifactDirectories, memoizedForgeConfigReader } from '../forge-config.ts';
import { collectModuleSpecifiers, packageNameFromSpecifier } from '../imports.ts';
import { consumerModuleKinds } from '../module-kind.ts';
import { type LoadedPackage, dependencyDeclarations } from '../npm.ts';
import { DOCS_DIRECTORY } from '../paths.ts';

const sharedForgeConfigReader = memoizedForgeConfigReader();

/** A script that a package must define, with the rule that asks for it and the reason given in the finding. */
type RequiredScript = {
  readonly owner: LoadedPackage;
  readonly script: string;
  readonly rule: ViolationTag;
  /** The sub-rule the finding breaks, when its rule book has one. */
  readonly subRule?: SubRuleId;
  readonly reason: string;
};

export function validateScripts(
  packages: readonly LoadedPackage[],
  hasSolidityFiles?: (pkg: LoadedPackage) => boolean,
  isFile: (file: string) => boolean = existingFile,
  toolingPolicy?: NpmManifest['tooling'],
): readonly Violation[] {
  const packagesByKey = new Map(packages.map((pkg) => [pkg.key, pkg]));
  const generateGateExempt = new Set(toolingPolicy?.unaggregatedGenerators ?? GENERATE_GATE_EXEMPT);
  const exportManifestFile = toolingPolicy?.exportManifestFile ?? 'export.manifest.json';
  const ownersByPublishedKey = new Map<string, LoadedPackage[]>();
  for (const pkg of packages) {
    if (pkg.inventory.kind !== 'dev' || pkg.inventory.publishedRelPath === undefined) continue;
    const owners = ownersByPublishedKey.get(pkg.inventory.publishedRelPath) ?? [];
    owners.push(pkg);
    ownersByPublishedKey.set(pkg.inventory.publishedRelPath, owners);
  }

  const violations: Violation[] = [];
  const checkedRequirements = new Set<string>();
  const requireScript = ({ owner, script, rule, subRule, reason }: RequiredScript): void => {
    const requirementKey = `${owner.key}\0${script}`;
    if (checkedRequirements.has(requirementKey)) return;
    checkedRequirements.add(requirementKey);
    const command = owner.packageJson.scripts?.[script];
    if (command === undefined || command.trim() === '') {
      violations.push({
        rule,
        ...(subRule === undefined ? {} : { subRule }),
        packageKey: packageJsonPath(owner.key),
        message: `package must define a non-empty '${script}' script for ${reason}`,
      });
    }
  };

  // TOPOR-05.4, 05.6 and 05.7 (no scripts on an npm-distributed payload, pack:tarball of its owner, check:publint and
  // test:consumer only on dev) are CEL rules: `check cel`.

  for (const owner of packages.filter((pkg) => pkg.inventory.kind === 'dev')) {
    requireScript({
      owner: owner,
      script: 'compile',
      rule: 'NR-43a',
      reason: `published payload '${owner.inventory.publishedRelPath}'`,
    });
    requireScript({
      owner: owner,
      script: 'clean',
      rule: 'NR-43c',
      reason: `published payload '${owner.inventory.publishedRelPath}'`,
    });
    requireScript({
      owner: owner,
      script: 'lint',
      rule: 'NR-43',
      reason: `published payload '${owner.inventory.publishedRelPath}'`,
    });
    const payload =
      owner.inventory.publishedRelPath === undefined ? undefined : packagesByKey.get(owner.inventory.publishedRelPath);
    requireScript({
      owner: owner,
      script: 'prettier:check',
      rule: 'NR-43',
      reason: `published payload '${owner.inventory.publishedRelPath}'`,
    });
    requireScript({
      owner: owner,
      script: 'prettier:write',
      rule: 'NR-43',
      reason: `published payload '${owner.inventory.publishedRelPath}'`,
    });
    if (payload !== undefined && isNpmDistributed(payload)) {
      requireScript({
        owner: owner,
        script: 'check',
        rule: 'NR-47',
        reason: `npm-distributed payload '${payload.key}'`,
      });
      requireScript({
        owner: owner,
        script: 'check:publint',
        rule: 'NR-47',
        reason: `npm-distributed payload '${payload.key}'`,
      });
      requireScript({
        owner: owner,
        script: 'test:consumer',
        rule: 'NR-54',
        reason: `npm-distributed payload '${payload.key}'`,
      });
    }
  }

  for (const pkg of packages.filter((candidate) =>
    ['dev', 'shared-helper', 'internal-consumer'].includes(candidate.inventory.kind),
  )) {
    const formatOwner = adjacentDevOwnerOf(pkg, packagesByKey) ?? pkg;
    requireScript({
      owner: formatOwner,
      script: 'fmt',
      rule: 'NR-43',
      reason: 'private workspace hygiene',
    });
    requireScript({
      owner: formatOwner,
      script: 'fmt:check',
      rule: 'NR-43',
      reason: 'private workspace hygiene',
    });
    requireScript({
      owner: pkg,
      script: 'lint',
      rule: 'NR-43',
      reason: 'private workspace hygiene',
    });
    requireScript({
      owner: pkg,
      script: 'prettier:check',
      rule: 'NR-43',
      reason: 'private workspace hygiene',
    });
    requireScript({
      owner: pkg,
      script: 'prettier:write',
      rule: 'NR-43',
      reason: 'private workspace hygiene',
    });
  }

  // A package that generates must expose the full round trip: `clean:generated` deletes and `generate`
  // rewrites, which is the only way to catch a generator that has silently stopped emitting a file:
  // nothing looks dirty, so a regenerate-and-diff gate passes. Derived from the package's own
  // 'generate:*' scripts rather than listed, and checked in both directions — leaves without the
  // aggregates cannot round-trip, and aggregates without leaves are dead wiring.
  for (const pkg of packages) {
    if (hasGenerateLeaf(pkg)) {
      requireScript({
        owner: pkg,
        script: 'generate',
        rule: 'NR-43b',
        reason: "the 'generate:*' scripts it defines",
      });
      requireScript({
        owner: pkg,
        script: 'clean:generated',
        rule: 'NR-43b',
        reason: "the 'generate:*' scripts it defines",
      });
      continue;
    }
    for (const script of ['generate', 'clean:generated'] as const) {
      if (pkg.packageJson.scripts?.[script] === undefined) continue;
      violations.push({
        rule: 'NR-43b',
        packageKey: packageJsonPath(pkg.key),
        message: `'${script}' exists but the package defines no 'generate:*' script; an aggregate over nothing is dead wiring`,
      });
    }
  }

  // Verb wiring, so the aggregates the orchestrator calls cannot silently rot. Name-wiring only —
  // reachability is computed over same-package `npm run` references, never over behavior.
  for (const pkg of packages) {
    const scripts = pkg.packageJson.scripts ?? {};

    // Every generator must be reachable from `generate`, or the regeneration gate never runs it.
    // Exempt: generate:genesis (stateful anvil deploy) and generate:patch-sites (committed baseline a
    // test compares against; auto-regenerating it would make that test unfalsifiable).
    if (scripts.generate !== undefined) {
      const reachable = reachableScriptNames(scripts, 'generate');
      for (const script of Object.keys(scripts)) {
        if (!script.startsWith('generate:') || generateGateExempt.has(script)) continue;
        if (reachable.has(script)) continue;
        violations.push({
          rule: 'NR-43b',
          packageKey: packageJsonPath(pkg.key),
          message: `'${script}' is not reachable from 'generate'; the regeneration gate would never run it`,
        });
      }
    }

    // Every deliverable validation must be reachable from `check`. Exempt: generator `--check` conveniences
    // (subsumed by the regeneration gate).
    if (scripts.check !== undefined) {
      const reachable = reachableScriptNames(scripts, 'check');
      for (const [script, command] of Object.entries(scripts)) {
        if (!script.startsWith('check:')) continue;
        if (/(^|\s)--check(\s|$)/.test(command)) continue;
        if (reachable.has(script)) continue;
        violations.push({
          rule: 'NR-47',
          packageKey: packageJsonPath(pkg.key),
          message: `'${script}' is not reachable from 'check'`,
        });
      }
    }

    // `fmt` and `fmt:check` are the formatting entry points: `fmt` must reach `prettier:write` (plus
    // `forge:fmt` when defined), and `fmt:check` must reach `prettier:check` (plus `forge:fmt:check` when
    // defined).
    if (['dev', 'shared-helper', 'internal-consumer'].includes(pkg.inventory.kind)) {
      if (scripts.fmt !== undefined && scripts.fmt.trim() !== '') {
        const reachable = reachableScriptNames(scripts, 'fmt');
        const expected = ['prettier:write', ...(scripts['forge:fmt'] !== undefined ? ['forge:fmt'] : [])];
        for (const member of expected) {
          if (reachable.has(member)) continue;
          violations.push({
            rule: 'NR-43',
            packageKey: packageJsonPath(pkg.key),
            message: `'fmt' does not reach '${member}'`,
          });
        }
      }
      if (scripts['fmt:check'] !== undefined && scripts['fmt:check'].trim() !== '') {
        const reachable = reachableScriptNames(scripts, 'fmt:check');
        const expected = ['prettier:check', ...(scripts['forge:fmt:check'] !== undefined ? ['forge:fmt:check'] : [])];
        for (const member of expected) {
          if (reachable.has(member)) continue;
          violations.push({
            rule: 'NR-43',
            packageKey: packageJsonPath(pkg.key),
            message: `'fmt:check' does not reach '${member}'`,
          });
        }
      }
    }

    // `build` is the optional everyday sweep, and its meaning is fixed: formatting gate, lint, then
    // compile, in lifecycle order. Only in-contract source-owning kinds: a published payload carries
    // no scripts of its own (NR-03), and the workspace root delegates to make.
    if (['dev', 'shared-helper', 'internal-consumer'].includes(pkg.inventory.kind) && scripts.build !== undefined) {
      const reachable = reachableScriptNames(scripts, 'build');
      for (const member of ['fmt:check', 'lint', 'compile'] as const) {
        if (reachable.has(member)) continue;
        violations.push({
          rule: 'NR-43a',
          packageKey: packageJsonPath(pkg.key),
          message: `'build' is the fmt:check → lint → compile sweep; it does not reach '${member}'`,
        });
      }
    }

    // Deletion coverage, enforced only where machine-readable: every output the export manifest
    // declares must be deleted by `clean:generated`; generator outputs living in TS code rely on the
    // gate itself.
    const cleanGenerated = scripts['clean:generated'];
    if (cleanGenerated !== undefined) {
      const expanded = expandNpmRunReferences(scripts, cleanGenerated, new Set(['clean:generated']));
      for (const output of readExportManifestOutputs(pkg, exportManifestFile)) {
        if (cleanRemoves(expanded, output.replace(/^\.\//, ''))) continue;
        violations.push({
          rule: 'NR-43b',
          packageKey: packageJsonPath(pkg.key),
          message: `'clean:generated' does not delete export-manifest output '${output}'`,
        });
      }
    }
  }

  // Every source-owning private package must be able to delete its own build output. Published payloads
  // carry no scripts at all (NR-03), so they are out of scope.
  //
  // The content requirements are DERIVED from what the package actually does, never listed: a package
  // that runs tsc leaves a `*.tsbuildinfo` that makes the next typecheck resume from stale state, and a
  // Forge project leaves the directories `forge config --json` reports. Those directory names are asked
  // for, never assumed — `hardhat/v2/e2e` uses `cache-forge`, not `cache`, so any guess is already wrong
  // for one project in three.
  for (const pkg of packages.filter((candidate) =>
    ['dev', 'shared-helper', 'internal-consumer'].includes(candidate.inventory.kind),
  )) {
    requireScript({
      owner: pkg,
      script: 'clean',
      rule: 'NR-43c',
      reason: 'removing its own build output',
    });

    const cleanScript = pkg.packageJson.scripts?.clean;
    if (cleanScript === undefined || cleanScript.trim() === '') continue;
    const clean = expandNpmRunReferences(pkg.packageJson.scripts ?? {}, cleanScript, new Set(['clean']));

    if (runsTypeScriptCompiler(pkg) && !clean.includes('.tsbuildinfo')) {
      violations.push({
        rule: 'NR-43c',
        packageKey: packageJsonPath(pkg.key),
        message:
          "'clean' must delete '*.tsbuildinfo'; the package runs tsc, and a surviving build-info file " +
          'lets the next typecheck resume from stale state',
      });
    }

    for (const directory of forgeArtifactDirectoriesOf(pkg)) {
      if (cleanRemoves(clean, directory)) continue;
      violations.push({
        rule: 'NR-43c',
        packageKey: packageJsonPath(pkg.key),
        message: `'clean' must delete the Forge directory '${directory}' reported by 'forge config --json'`,
      });
    }
  }

  for (const pkg of packages) {
    const scripts = pkg.packageJson.scripts ?? {};
    for (const script of ['prettier:check', 'prettier:write'] as const) {
      const command = scripts[script];
      if (command === undefined) continue;
      const expanded = expandNpmRunReferences(scripts, command, new Set([script]));
      if (!prettierTargetsSolidity(expanded)) continue;
      violations.push({
        rule: 'NR-44',
        packageKey: packageJsonPath(pkg.key),
        message: `'${script}' must not target Solidity; use 'forge:fmt${script === 'prettier:check' ? ':check' : ''}'`,
      });
    }
  }

  const ownsSolidity = hasSolidityFiles ?? ((pkg: LoadedPackage) => containsOwnedSolidityFiles(pkg, packages));
  for (const pkg of packages) {
    if (pkg.inventory.kind === 'workspace-root' || pkg.inventory.kind === 'non-package' || !ownsSolidity(pkg)) continue;
    let owner = pkg;
    if (pkg.inventory.kind === 'published') {
      const owners = ownersByPublishedKey.get(pkg.key) ?? [];
      if (owners.length !== 1 || owners[0] === undefined) continue;
      owner = owners[0];
    } else {
      // A workspace-native template's adjacent -dev package owns repository tooling, exactly like a
      // published payload's dev owner; do not force Forge scripts into the template users receive.
      owner = adjacentDevOwnerOf(pkg, packagesByKey) ?? pkg;
    }
    requireScript({
      owner: owner,
      script: 'forge:fmt',
      rule: 'forge-scripts',
      reason: `package '${pkg.key}' containing Solidity`,
    });
    requireScript({
      owner: owner,
      script: 'forge:fmt:check',
      rule: 'forge-scripts',
      reason: `package '${pkg.key}' containing Solidity`,
    });
    requireScript({
      owner: owner,
      script: 'forge:lint',
      rule: 'forge-scripts',
      reason: `package '${pkg.key}' containing Solidity`,
    });
  }

  for (const published of packages.filter((pkg) => pkg.inventory.kind === 'published' && isNpmDistributed(pkg))) {
    for (const moduleKind of consumerModuleKinds(published.packageJson)) {
      // `consumerTests` is the SOLE registry of consumer suites: a sibling `test-consumer/<format>`
      // directory registers nothing by existing, and a payload that exposes a format without registering
      // a consumer for it has no consumer test, however many plausible directories sit beside it.
      const registeredKeys = registeredConsumerKeys(published.inventory, moduleKind);
      if (registeredKeys.length === 0) {
        violations.push({
          rule: 'NR-54',
          packageKey: packageJsonPath(published.key),
          message: `published package exposes ${moduleKind.toUpperCase()} but registers no ${moduleKind.toUpperCase()} consumer in npm-manifest.json#consumerTests`,
        });
        continue;
      }
      for (const registeredKey of registeredKeys) {
        const registeredConsumer = packagesByKey.get(registeredKey);
        if (registeredConsumer === undefined) {
          violations.push({
            rule: 'NR-54',
            packageKey: packageJsonPath(published.key),
            message: `registered ${moduleKind.toUpperCase()} consumer '${registeredKey}' is not a package in npm-manifest.json`,
          });
          continue;
        }
        validateConsumer(registeredConsumer, published, moduleKind, violations, isFile);
      }
    }
  }

  for (const pkg of packages) {
    const capabilityScripts: Array<readonly [boolean, string]> = [
      [pkg.inventory.vendored !== undefined, 'check:vendored-origin'],
    ];
    for (const [declared, script] of capabilityScripts) {
      if (!declared) continue;
      let owner = pkg;
      if (pkg.inventory.kind === 'published') {
        const owners = ownersByPublishedKey.get(pkg.key) ?? [];
        if (owners.length !== 1) {
          violations.push({
            rule: 'NR-55',
            packageKey: packageJsonPath(pkg.key),
            message: `cannot require '${script}': published package has ${owners.length} dev owners instead of one`,
          });
          continue;
        }
        const resolvedOwner = owners[0];
        if (resolvedOwner === undefined) continue;
        owner = resolvedOwner;
      }
      requireScript({
        owner: owner,
        script: script,
        rule: 'VENDR-01',
        subRule: 'VENDR-01.6',
        reason: `the '${pkg.key}' capability`,
      });
    }
  }

  return violations;
}

/**
 * The ONE set of properties a consumer test of `published` must have, whether it was reached through a
 * `consumerTests` registration or through the conventional sibling directory. Properties of the consumer
 * itself are attributed to the consumer's key; a bad mapping is attributed to the payload.
 *
 * Shape: an isolated (non-member) consumer is a `standalone` fixture; a workspace-member consumer is an
 * `internal-consumer`, or a Git-only `published` template (DISTD-05) that consumes the payload the way a user
 * project would. A consumer that is not itself a payload must be private so it can never be published.
 */
function validateConsumer(
  consumer: LoadedPackage,
  published: LoadedPackage,
  moduleKind: ConsumerModuleKind,
  violations: Violation[],
  isFile: (file: string) => boolean,
): void {
  const { kind, member } = consumer.inventory;
  const isolatedFixture = !member && kind === 'standalone';
  const memberConsumer =
    member && (kind === 'internal-consumer' || (kind === 'published' && isGitOnly(consumer.inventory)));
  if (!isolatedFixture && !memberConsumer) {
    violations.push({
      rule: 'NR-54',
      packageKey: packageJsonPath(consumer.key),
      message: `consumer must be a non-member 'standalone' fixture, or a member 'internal-consumer' or Git-only 'published' template; found kind '${kind}' with member=${String(member)}`,
    });
  }

  if (kind !== 'published' && consumer.packageJson.private !== true) {
    violations.push({
      rule: 'NR-54',
      packageKey: packageJsonPath(consumer.key),
      message: `consumer fixture must set private=true`,
    });
  }

  if (!consumerModuleKinds(consumer.packageJson).includes(moduleKind)) {
    violations.push({
      rule: 'NR-54',
      packageKey: packageJsonPath(consumer.key),
      message: `consumer of '${published.key}' does not execute as ${moduleKind.toUpperCase()}`,
    });
  }

  validateRunnableConsumer(consumer, violations);

  const packageName = published.packageJson.name;
  const linksCandidate =
    packageName !== undefined &&
    dependencyDeclarations(consumer.packageJson).some(
      (declaration) =>
        declaration.name === packageName &&
        declaration.spec.startsWith('file:') &&
        !declaration.spec.endsWith('.tgz') &&
        resolve(consumer.directory, declaration.spec.slice('file:'.length)) === resolve(published.directory),
    );
  if (!linksCandidate) {
    violations.push({
      rule: 'NR-54',
      packageKey: packageJsonPath(consumer.key),
      message: `consumer must directly link '${packageName ?? published.key}' to '${published.key}' with a directory 'file:' dependency`,
    });
  }

  // Only an ISOLATED consumer needs its own lock (test-consumer --ci replays it). A workspace-member
  // consumer is installed by its installation root; its isolated rehearsal belongs to the publish layer.
  if (!member && !isFile(join(consumer.directory, 'package-lock.json'))) {
    violations.push({
      rule: 'NR-54',
      packageKey: packageJsonPath(consumer.key),
      message: `isolated consumer must contain a committed package-lock.json for --ci`,
    });
  }
}

/** DISTD-04: the scope of NR-47 and NR-54. */
function isNpmDistributed(pkg: LoadedPackage): boolean {
  return isNpmPackage(pkg.inventory);
}

function hasGenerateLeaf(pkg: LoadedPackage): boolean {
  return Object.keys(pkg.packageJson.scripts ?? {}).some((script) => script.startsWith('generate:'));
}

const GENERATE_GATE_EXEMPT = new Set(['generate:genesis', 'generate:patch-sites']);

/** Every same-package script name a verb reaches through `npm run` references, the verb included. */
function reachableScriptNames(scripts: Readonly<Record<string, string>>, verb: string): ReadonlySet<string> {
  const seen = new Set<string>([verb]);
  const command = scripts[verb];
  if (command !== undefined) expandNpmRunReferences(scripts, command, seen);
  return seen;
}

/** Every output path the package's export manifest declares; empty when there is no manifest. The
 * manifest's own validity is generate-exports' concern, so unreadable content reports nothing here. */
function readExportManifestOutputs(pkg: LoadedPackage, exportManifestFile: string): readonly string[] {
  const contents = existingTextFile(join(pkg.directory, exportManifestFile));
  if (contents === undefined) return [];
  try {
    const outputs = (JSON.parse(contents) as { outputs?: unknown }).outputs;
    return collectStrings(outputs);
  } catch {
    return [];
  }
}

function collectStrings(value: unknown): readonly string[] {
  if (typeof value === 'string') return [value];
  if (typeof value !== 'object' || value === null) return [];
  return Object.values(value).flatMap(collectStrings);
}

function runsTypeScriptCompiler(pkg: LoadedPackage): boolean {
  return Object.values(pkg.packageJson.scripts ?? {}).some((command) => /(^|[\s&|;])tsc(\s|$)/.test(command));
}

/**
 * Asked of forge, never guessed. A package with no `foundry.toml` is not a Forge project and forge is
 * not run for it; if forge is missing or the call fails, this reports nothing rather than inventing a
 * violation — `check-foundry` already owns "is forge installed and the right version".
 */
function forgeArtifactDirectoriesOf(pkg: LoadedPackage): readonly string[] {
  if (!existingFile(join(pkg.directory, 'foundry.toml'))) return [];
  try {
    return forgeArtifactDirectories(sharedForgeConfigReader(pkg.directory));
  } catch {
    return [];
  }
}

/** A script as its subprocesses see it: same-package `npm run <name>` clauses replaced by the named
 * script's body, so a `clean` split into `clean:*` sub-scripts still states everything it deletes.
 * Flags after `npm run` are skipped, and a clause routed elsewhere (`--prefix`, `-w`, `--workspace`)
 * is left alone — its name resolves in another package's namespace. */
export function expandNpmRunReferences(
  scripts: Readonly<Record<string, string>>,
  command: string,
  seen: Set<string>,
): string {
  return command
    .split(/(&&|\|\||;)/)
    .map((segment) => expandNpmRunSegment(scripts, segment, seen))
    .join('');
}

const CROSS_PACKAGE_FLAGS_RE = /^(--prefix|-w|--workspace|--workspaces)(=|$)/;

function expandNpmRunSegment(scripts: Readonly<Record<string, string>>, segment: string, seen: Set<string>): string {
  const tokens = segment.trim().split(/\s+/);
  const runIndex = tokens.findIndex((token, index) => token === 'run' && tokens[index - 1] === 'npm');
  if (runIndex === -1) return segment;
  if (tokens.some((token) => CROSS_PACKAGE_FLAGS_RE.test(token))) return segment;

  let nameIndex = runIndex + 1;
  while (nameIndex < tokens.length && (tokens[nameIndex]?.startsWith('-') ?? false)) nameIndex += 1;
  const name = tokens[nameIndex];
  if (name === undefined) return segment;
  const target = scripts[name];
  if (target === undefined || seen.has(name)) return segment;
  seen.add(name);

  const before = tokens.slice(0, runIndex - 1);
  const after = tokens.slice(nameIndex + 1);
  return ` ${[...before, expandNpmRunReferences(scripts, target, seen), ...after].join(' ')} `;
}

/** `rm -rf out cache` and `rimraf ./out` both count; a substring match would also accept `outdated`. */
function cleanRemoves(command: string, directory: string): boolean {
  return new RegExp(String.raw`(^|[\s'"])\.?/?${escapeForRegExp(directory)}(/|[\s'"]|$)`).test(command);
}

function escapeForRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function adjacentDevOwnerOf(
  pkg: LoadedPackage,
  packagesByKey: ReadonlyMap<string, LoadedPackage>,
): LoadedPackage | undefined {
  if (!pkg.key.endsWith('/pkg')) return undefined;
  const candidate = packagesByKey.get(pkg.key.slice(0, -'/pkg'.length));
  return candidate?.packageJson.name?.endsWith('-dev') === true ? candidate : undefined;
}

export function validatePrettierConfigs(
  workspaceRoot: string,
  packages: readonly LoadedPackage[],
  readTextFile: (file: string) => string | undefined = existingTextFile,
  listFiles: (directory: string) => readonly string[] = directoryFileNames,
  listDirectories: (directory: string) => readonly string[] = directoryDirectoryNames,
): readonly Violation[] {
  const violations: Violation[] = [];
  const packagesByKey = new Map(packages.map((pkg) => [pkg.key, pkg]));

  for (const pkg of packages) {
    const scripts = pkg.packageJson.scripts ?? {};
    const usesPrettier = scripts['prettier:check'] !== undefined || scripts['prettier:write'] !== undefined;
    const files = listFiles(pkg.directory);
    const configFiles = files.filter(isPrettierConfigFileName).sort();
    const isSdkRoot = pkg.inventory.kind === 'workspace-root' && pkg.key === '.';
    // The sdk root is the sole package allowed two Prettier configs, and the only exception to one config
    // per package: `prettier.base.mjs` is the shared base every other package re-exports, and Prettier does
    // not discover that filename, so the root's own files (npm-manifest.json, cleartext-config.json, the
    // sdk-level docs) format only through a `prettier.config.js` re-exporting it.
    const acceptedConfigNames = isSdkRoot
      ? ['prettier.base.mjs', 'prettier.config.js']
      : [pkg.inventory.kind === 'workspace-root' ? 'prettier.base.mjs' : 'prettier.config.js'];
    const acceptedList = acceptedConfigNames.map((name) => `'${name}'`).join(' or ');

    if (isPayloadOnlyDevOwner(pkg, files, listDirectories(pkg.directory))) {
      for (const configFile of configFiles) {
        violations.push({
          rule: 'NR-45',
          packageKey: packageJsonPath(pkg.key),
          message: `source-empty dev owner must not contain Prettier configuration file '${configFile}'`,
        });
      }
      continue;
    }

    for (const configFile of configFiles) {
      if (acceptedConfigNames.includes(configFile)) continue;
      violations.push({
        rule: 'NR-45',
        packageKey: packageJsonPath(pkg.key),
        message: `Prettier configuration file '${configFile}' is forbidden; use only ${acceptedList}`,
      });
    }

    if (pkg.inventory.kind === 'workspace-root') {
      // Only the sdk root carries the shared base config; a cluster root is a pure installation root —
      // its members reference the sdk root's base by relative path, so a second base would be a fork.
      if (pkg.key === '.') {
        if (!configFiles.includes('prettier.base.mjs')) {
          violations.push({
            rule: 'NR-45',
            packageKey: packageJsonPath(pkg.key),
            message: "workspace root must contain 'prettier.base.mjs'",
          });
        } else {
          const baseContents = readTextFile(join(pkg.directory, 'prettier.base.mjs'));
          if (baseContents !== undefined && prettierConfigLoadsSolidityPlugin(baseContents)) {
            violations.push({
              rule: 'NR-44',
              packageKey: packageJsonPath(pkg.key),
              message:
                "'prettier.base.mjs' must not load a Solidity Prettier plugin; Solidity formatting belongs to 'forge fmt'",
            });
          }
        }
        violations.push(...rootPrettierConfigViolations(pkg, configFiles, readTextFile));
      }
      if (pkg.key !== '.') {
        for (const configFile of configFiles) {
          violations.push({
            rule: 'NR-45',
            packageKey: packageJsonPath(pkg.key),
            message: `an installation root must not carry Prettier configuration '${configFile}'`,
          });
        }
      }
      continue;
    }

    if (!usesPrettier || pkg.inventory.kind === 'published') continue;

    if (adjacentDevOwnerOf(pkg, packagesByKey) !== undefined) {
      const configFile = join(pkg.directory, 'prettier.config.js');
      const contents = readTextFile(configFile);
      if (contents === undefined) {
        violations.push({
          rule: 'NR-45',
          packageKey: packageJsonPath(pkg.key),
          message: "workspace-native pkg template must contain a self-contained 'prettier.config.js'",
        });
      }
      continue;
    }

    const expectedImport = relative(pkg.directory, join(workspaceRoot, 'prettier.base.mjs')).split(sep).join('/');
    const normalizedImport = expectedImport.startsWith('.') ? expectedImport : `./${expectedImport}`;
    const configFile = join(pkg.directory, 'prettier.config.js');
    const contents = readTextFile(configFile);

    if (contents === undefined) {
      violations.push({
        rule: 'NR-45',
        packageKey: packageJsonPath(pkg.key),
        message: `package with Prettier scripts must contain 'prettier.config.js' referencing '${normalizedImport}'`,
      });
      continue;
    }

    if (!isPrettierBaseReference(contents, normalizedImport, pkg.packageJson.type === 'commonjs')) {
      const expectedStatement =
        pkg.packageJson.type === 'commonjs'
          ? `module.exports = import('${normalizedImport}').then((module) => module.default);`
          : `export { default } from '${normalizedImport}';`;
      violations.push({
        rule: 'NR-45',
        packageKey: packageJsonPath(pkg.key),
        message: `'prettier.config.js' must contain: ${expectedStatement}`,
      });
    }
  }

  return violations;
}

export function validateConfigContainment(
  packages: readonly LoadedPackage[],
  readTextFile: (file: string) => string | undefined = existingTextFile,
  listFiles: (directory: string) => readonly string[] = directoryFileNames,
): readonly Violation[] {
  const violations: Violation[] = [];
  const packagesByKey = new Map(packages.map((pkg) => [pkg.key, pkg]));
  const workspacePackageNames = new Set(
    packages
      .filter((pkg) => ['dev', 'shared-helper', 'internal-consumer', 'workspace-root'].includes(pkg.inventory.kind))
      .map((pkg) => pkg.packageJson.name)
      .filter((name): name is string => name !== undefined),
  );

  for (const pkg of packages) {
    const portablePayload = pkg.inventory.kind === 'published' || adjacentDevOwnerOf(pkg, packagesByKey) !== undefined;
    if (!portablePayload) continue;

    const configFiles = listFiles(pkg.directory)
      .filter((file) => isPrettierConfigFileName(file) || isEslintConfigFileName(file))
      .sort();
    for (const configFile of configFiles) {
      const absoluteConfigFile = join(pkg.directory, configFile);
      const contents = readTextFile(absoluteConfigFile);
      if (contents === undefined) continue;

      for (const specifier of collectModuleSpecifiers(contents, absoluteConfigFile)) {
        const workspacePackageName = packageNameFromSpecifier(specifier);
        if (workspacePackageName !== undefined && workspacePackageNames.has(workspacePackageName)) {
          violations.push({
            rule: 'NR-45',
            packageKey: packageJsonPath(pkg.key),
            message: `'${configFile}' imports workspace-only package '${workspacePackageName}'`,
          });
          continue;
        }

        if (!specifier.startsWith('.') && !isAbsolute(specifier)) continue;
        const target = resolve(dirname(absoluteConfigFile), specifier);
        const relativeTarget = relative(pkg.directory, target);
        if (relativeTarget !== '..' && !relativeTarget.startsWith(`..${sep}`) && !isAbsolute(relativeTarget)) continue;
        violations.push({
          rule: 'NR-45',
          packageKey: packageJsonPath(pkg.key),
          message: `'${configFile}' imports '${specifier}', which resolves outside the portable package`,
        });
      }
    }
  }

  return violations;
}

export function validateEslintConfigs(
  packages: readonly LoadedPackage[],
  listFiles: (directory: string) => readonly string[] = directoryFileNames,
  listDirectories: (directory: string) => readonly string[] = directoryDirectoryNames,
): readonly Violation[] {
  const violations: Violation[] = [];

  for (const pkg of packages) {
    const files = listFiles(pkg.directory);
    const configFiles = files.filter(isEslintConfigFileName).sort();
    const expectedConfigName = pkg.inventory.kind === 'workspace-root' ? 'eslint.base.mjs' : 'eslint.config.js';

    if (isPayloadOnlyDevOwner(pkg, files, listDirectories(pkg.directory))) {
      for (const configFile of configFiles) {
        violations.push({
          rule: 'NR-46',
          packageKey: packageJsonPath(pkg.key),
          message: `source-empty dev owner must not contain ESLint configuration file '${configFile}'`,
        });
      }
      continue;
    }

    for (const configFile of configFiles) {
      if (configFile === expectedConfigName) continue;
      violations.push({
        rule: 'NR-46',
        packageKey: packageJsonPath(pkg.key),
        message: `ESLint configuration file '${configFile}' is forbidden; use only '${expectedConfigName}'`,
      });
    }

    if (pkg.inventory.kind === 'workspace-root') {
      // Same asymmetry as NR-45: base configs live at the sdk root only.
      if (pkg.key === '.' && !configFiles.includes('eslint.base.mjs')) {
        violations.push({
          rule: 'NR-46',
          packageKey: packageJsonPath(pkg.key),
          message: "workspace root must contain 'eslint.base.mjs'",
        });
      }
      if (pkg.key !== '.') {
        for (const configFile of configFiles) {
          violations.push({
            rule: 'NR-46',
            packageKey: packageJsonPath(pkg.key),
            message: `an installation root must not carry ESLint configuration '${configFile}'`,
          });
        }
      }
      continue;
    }

    if (
      pkg.inventory.kind !== 'published' &&
      pkg.packageJson.scripts?.lint !== undefined &&
      !configFiles.includes('eslint.config.js')
    ) {
      violations.push({
        rule: 'NR-46',
        packageKey: packageJsonPath(pkg.key),
        message: "package with a 'lint' script must contain the exact file 'eslint.config.js'",
      });
    }
  }

  return violations;
}

/**
 * NR-46, the layout layer. ESLint configuration has three layers: the policy (the workspace root's
 * `eslint.base.mjs`), the layout (which directories get which rules), and the local exceptions (each
 * package's `eslint.config.js`). A layout that several packages share may live once, in a module
 * `<family>/eslint.<name>.mjs` in the common parent folder of those packages. This check finds every
 * such module in the visible tree and holds it to that shape: its name, its place outside every package,
 * its import of the base, at least two importers below it, and no rule settings of its own.
 */
export type EslintLayoutModulesInput = {
  workspaceRoot: string;
  packages: readonly LoadedPackage[];
  /** Files git shows in the workspace, relative to `workspaceRoot`. */
  visibleFiles: readonly string[];
  /** Trees left out, as in the inventory: the tool's own tree and `inventory.exclude`. */
  excludedRoots?: readonly string[] | undefined;
  readTextFile?: ((file: string) => string | undefined) | undefined;
  listFiles?: ((directory: string) => readonly string[]) | undefined;
};

export function validateEslintLayoutModules({
  workspaceRoot,
  packages,
  visibleFiles,
  excludedRoots = [],
  readTextFile = existingTextFile,
  listFiles = directoryFileNames,
}: EslintLayoutModulesInput): readonly Violation[] {
  const violations: Violation[] = [];
  const root = resolve(workspaceRoot);
  const base = join(root, 'eslint.base.mjs');
  const packageDirectories = packages
    .filter((pkg) => pkg.inventory.kind !== 'workspace-root')
    .map((pkg) => resolve(pkg.directory));

  const modules = visibleFiles
    .map((file) => resolve(root, file))
    .filter((file) => isEslintLayoutModuleCandidate(file, base))
    .filter((file) => !excludedRoots.some((excluded) => isWithin(resolve(excluded), file)))
    .sort();
  if (modules.length === 0) return violations;

  // Which package entry configs import which module.
  const importers = new Map<string, string[]>(modules.map((module) => [module, []]));
  for (const pkg of packages) {
    if (!listFiles(pkg.directory).includes('eslint.config.js')) continue;
    const config = join(resolve(pkg.directory), 'eslint.config.js');
    const contents = readTextFile(config);
    if (contents === undefined) continue;
    for (const specifier of collectModuleSpecifiers(contents, config)) {
      if (!specifier.startsWith('.')) continue;
      importers.get(resolve(dirname(config), specifier))?.push(resolve(pkg.directory));
    }
  }

  for (const module of modules) {
    const label = relative(root, module).split(sep).join('/');
    const directory = dirname(module);
    const report = (message: string): void => {
      violations.push({ rule: 'NR-46', packageKey: label, message });
    };

    if (directory === root) {
      report(
        'the workspace root holds only eslint.base.mjs; a shared ESLint layout module sits in the folder of the packages it serves',
      );
    }
    // `.mjs`: the nearest package.json declares no `type`, so only `.mjs` loads as ESM without a warning.
    if (!/^eslint\.[a-z0-9-]+\.mjs$/.test(basename(module))) {
      report("a shared ESLint layout module is named 'eslint.<name>.mjs', with a lower-case name");
    }

    const owner = packageDirectories.find((packageDirectory) => isWithin(packageDirectory, module));
    if (owner !== undefined) {
      report(
        `a shared ESLint layout module sits outside every package, but this one is inside '${relative(root, owner).split(sep).join('/')}'`,
      );
    }

    const contents = readTextFile(module);
    if (contents === undefined) continue;
    const importsBase = [...collectModuleSpecifiers(contents, module)].some(
      (specifier) => specifier.startsWith('.') && resolve(directory, specifier) === base,
    );
    if (!importsBase) report("a shared ESLint layout module imports the workspace root's 'eslint.base.mjs'");
    if (/\brules\s*:/.test(withoutComments(contents))) {
      report('a shared ESLint layout module gives paths only; rule settings belong to eslint.base.mjs');
    }

    const users = importers.get(module) ?? [];
    const outside = users.filter((user) => !isWithin(directory, user));
    for (const user of outside) {
      report(
        `imported by '${relative(root, user).split(sep).join('/')}/eslint.config.js', which is not below the module's folder`,
      );
    }
    if (users.length < 2) {
      report(
        `a shared ESLint layout module serves at least two packages; it is imported by ${users.length}, so inline it`,
      );
    }
  }

  return violations;
}

function isEslintLayoutModuleCandidate(file: string, base: string): boolean {
  if (file === base) return false;
  const name = basename(file);
  return /^eslint\..+\.(?:c|m)?[jt]s$/.test(name) && !isEslintConfigFileName(name);
}

function isWithin(directory: string, file: string): boolean {
  const relativePath = relative(directory, file);
  return (
    relativePath !== '' && relativePath !== '..' && !relativePath.startsWith(`..${sep}`) && !isAbsolute(relativePath)
  );
}

function validateRunnableConsumer(fixture: LoadedPackage, violations: Violation[]): void {
  const testScript = fixture.packageJson.scripts?.test;
  if (testScript === undefined || testScript.trim() === '') {
    violations.push({
      rule: 'NR-54',
      packageKey: packageJsonPath(fixture.key),
      message: `consumer fixture must define a non-empty 'test' script`,
    });
  } else if (invokesNodeTest(testScript) && !/(?:^|\s)--test-concurrency(?:=|\s+)1(?:\s|$)/.test(testScript)) {
    violations.push({
      rule: 'NR-62',
      packageKey: packageJsonPath(fixture.key),
      message: "test-consumer parallelism is forbidden; 'node --test' must set '--test-concurrency=1'",
    });
  }
}

function invokesNodeTest(command: string): boolean {
  // Scan each shell segment separately so an operator ('&', '|', ';', newline)
  // ends the current command; linear in the length of `command`.
  return command.split(/[&|;\n]/).some((segment) => {
    const tokens = segment.split(/\s+/).filter((token) => token !== '');
    const nodeIndex = tokens.indexOf('node');
    return nodeIndex !== -1 && tokens.indexOf('--test', nodeIndex + 1) !== -1;
  });
}

function existingFile(file: string): boolean {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

function existingTextFile(file: string): string | undefined {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
}

function directoryFileNames(directory: string): readonly string[] {
  try {
    return readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

function directoryDirectoryNames(directory: string): readonly string[] {
  try {
    return readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

function isPayloadOnlyDevOwner(pkg: LoadedPackage, files: readonly string[], directories: readonly string[]): boolean {
  if (pkg.inventory.kind !== 'dev' || pkg.inventory.publishedRelPath !== `${pkg.key}/pkg`) return false;
  const nonConfigFiles = files.filter(
    (fileName) => !isPrettierConfigFileName(fileName) && !isEslintConfigFileName(fileName),
  );
  return (
    nonConfigFiles.length === 1 &&
    nonConfigFiles[0] === 'package.json' &&
    directories.length === 1 &&
    directories[0] === 'pkg'
  );
}

function isEslintConfigFileName(fileName: string): boolean {
  return (
    fileName === 'eslint.base.mjs' || /^eslint\.config\..+$/.test(fileName) || /^\.eslintrc(?:\..+)?$/.test(fileName)
  );
}

/** The sdk root's own `prettier.config.js`: required, and a re-export of the base rather than a fork of it. */
function rootPrettierConfigViolations(
  pkg: LoadedPackage,
  configFiles: readonly string[],
  readTextFile: (file: string) => string | undefined,
): readonly Violation[] {
  const commonjs = pkg.packageJson.type === 'commonjs';
  if (!configFiles.includes('prettier.config.js')) {
    return [
      {
        rule: 'NR-45',
        packageKey: packageJsonPath(pkg.key),
        message: "workspace root must contain 'prettier.config.js' referencing './prettier.base.mjs'",
      },
    ];
  }
  const contents = readTextFile(join(pkg.directory, 'prettier.config.js'));
  if (contents === undefined || isPrettierBaseReference(contents, './prettier.base.mjs', commonjs)) return [];
  const expectedStatement = commonjs
    ? "module.exports = import('./prettier.base.mjs').then((module) => module.default);"
    : "export { default } from './prettier.base.mjs';";
  return [
    {
      rule: 'NR-45',
      packageKey: packageJsonPath(pkg.key),
      message: `'prettier.config.js' must contain: ${expectedStatement}`,
    },
  ];
}

function isPrettierConfigFileName(fileName: string): boolean {
  return (
    fileName === 'prettier.base.mjs' ||
    /^prettier\.config\..+$/.test(fileName) ||
    /^\.prettierrc(?:\..+)?$/.test(fileName)
  );
}

/** Line (`//`) and block (`/* ... *\/`) comments removed, preserving string literals so `'http://...'` is untouched. */
function withoutComments(contents: string): string {
  let result = '';
  let quote: "'" | '"' | '`' | undefined;
  for (let i = 0; i < contents.length; i += 1) {
    const ch = contents[i]!;
    const next = contents[i + 1];
    if (quote !== undefined) {
      result += ch;
      if (ch === '\\' && next !== undefined) {
        result += next;
        i += 1;
      } else if (ch === quote) {
        quote = undefined;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      result += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < contents.length && contents[i] !== '\n') i += 1;
      if (i < contents.length) result += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < contents.length && !(contents[i] === '*' && contents[i + 1] === '/')) i += 1;
      i += 1;
      continue;
    }
    result += ch;
  }
  return result;
}

function prettierConfigLoadsSolidityPlugin(rawContents: string): boolean {
  return /prettier-plugin-solidity\b/i.test(withoutComments(rawContents));
}

function isPrettierBaseReference(rawContents: string, expectedImport: string, commonjs: boolean): boolean {
  const contents = withoutComments(rawContents);
  const escapedImport = expectedImport.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (commonjs) {
    return new RegExp(
      `^\\s*module\\.exports\\s*=\\s*import\\(\\s*(['"])${escapedImport}\\1\\s*\\)\\.then\\(\\s*\\(module\\)\\s*=>\\s*module\\.default\\s*\\)\\s*;?\\s*$`,
    ).test(contents);
  }
  return new RegExp(`^\\s*export\\s*\\{\\s*default\\s*\\}\\s*from\\s*(['"])${escapedImport}\\1\\s*;?\\s*$`).test(
    contents,
  );
}

export function prettierTargetsSolidity(command: string): boolean {
  if (/\.sol(?:\b|$)/i.test(command)) return true;
  return [...command.matchAll(/\{([^{}]+)\}/g)].some((match) =>
    (match[1] ?? '')
      .split(',')
      .map((extension) => extension.trim().toLowerCase())
      .includes('sol'),
  );
}

function containsOwnedSolidityFiles(pkg: LoadedPackage, packages: readonly LoadedPackage[]): boolean {
  const excludedDirectories = packages
    .filter((candidate) => candidate.key !== pkg.key && isDescendantDirectory(pkg.directory, candidate.directory))
    .map((candidate) => candidate.directory);
  return containsSolidityFiles(pkg.directory, excludedDirectories);
}

function containsSolidityFiles(directory: string, excludedDirectories: readonly string[]): boolean {
  try {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const child = join(directory, entry.name);
      if (excludedDirectories.includes(child)) continue;
      if (entry.isFile() && entry.name.endsWith('.sol')) return true;
      // No tool of the workspace reads a docs folder (R-09).
      if (entry.isDirectory() && entry.name === DOCS_DIRECTORY) continue;
      if (entry.isDirectory() && entry.name !== 'node_modules' && containsSolidityFiles(child, excludedDirectories)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function isDescendantDirectory(parent: string, candidate: string): boolean {
  const rel = relative(parent, candidate);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}
