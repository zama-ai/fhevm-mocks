import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { type NpmManifest, isNpmPackage } from '../../manifest.ts';
import { normalizeRepository } from '../bump-vendored.ts';
import { isUnder } from '../bump-selector.ts';
import { NEVER_RELEASED_GENERATIONS, parseGenerationName } from '../generation-names.ts';
import { consumerModuleKinds } from '../module-kind.ts';
import type { PackageJson } from '../npm.ts';
import { loadVersions } from '../versions.ts';

/** The fields the facts add to each entry. A manifest entry that holds one throws, so none is silently shadowed. */
const DERIVED_FIELDS = [
  'packageJson',
  'generation',
  'pins',
  'devOwners',
  'installationRoot',
  'workspacesEntry',
  'npmDistributed',
  'fileLinks',
  'central',
  'generationLine',
  'moduleKinds',
  'vendoredFrom',
] as const;

/** The top-level fields the facts add to the document; a manifest that holds one throws, as for `DERIVED_FIELDS`. */
const DERIVED_TOP_LEVEL_FIELDS = [
  'releaseLine',
  'releaseLineNote',
  'testPorts',
  'liveChains',
  'cleartextGenerations',
] as const;

/**
 * The document CEL rules read as `self`: the workspace manifest, each entry with
 * - `packageJson`: its own package.json, read raw (`{}` when it has none);
 * - `generation`: the live generation key that holds it, absent outside every live generation;
 * - `pins`: its pinned copies, `relPath`, `repository` (normalized), `tag` (absent when the pin has none), `commit`, `from`;
 * - `devOwners`: the keys of the dev entries whose `publishedRelPath` is its key;
 * - `installationRoot`, for a member inside the folder of its root only: the key of its installation root, `memberOf` or `.`;
 * - `workspacesEntry`, for the same members: its key as its root's `workspaces` writes it, relative to the root,
 *   without a leading `./` (member `./hardhat/v2/plugin/pkg` of root `./hardhat/v2` is `plugin/pkg`).
 * - `npmDistributed`, for a `published` entry only: whether its `distribution` has the key `npm` (DISTD-04).
 * - `fileLinks`: each `file:` link of its package.json, in `dependencies`, `devDependencies`, `peerDependencies`,
 *   `optionalDependencies` or `overrides` (at any depth), as `field`, `name`, `spec`, and `target`: the manifest key
 *   the link resolves to, absent when no entry has that key (DISTR-03.3).
 * - `central`, for a `published` entry only: its value in `versions.json` (VERSD-01), absent when the file or the key
 *   is missing or the file cannot be read, so that a rule reading it is not decided.
 * - `generationLine`, for an entry with `generation`: that generation's line, `major.minor` of its folder name, absent
 *   for a generation that will never be released.
 * At the top level:
 * - `releaseLine`: the line of the current generations when they all name one, never-released ones left out (VERSD-05);
 * - `releaseLineNote`, when `releaseLine` is absent: why.
 * Round-tripped through JSON, so no `undefined` reaches CEL.
 */
export function celFacts(workspaceRoot: string, manifest: NpmManifest): Readonly<Record<string, unknown>> {
  for (const field of DERIVED_TOP_LEVEL_FIELDS) {
    if (field in manifest) throw new Error(`the manifest holds '${field}', a field the CEL facts derive`);
  }
  const central = centralVersions(workspaceRoot);
  const neverReleased = manifest.versioning?.neverReleasedGenerations ?? NEVER_RELEASED_GENERATIONS;
  const vendoredFieldPath = manifest.vendoring?.packageJsonField ?? ['fhevm', 'vendoredFrom'];
  const generationKeys = Object.values(manifest.generations ?? {})
    .flatMap(({ current, previous }) => [current, previous?.path])
    .filter((key): key is string => key !== undefined);

  const packages = Object.fromEntries(
    Object.entries(manifest.packages).map(([key, entry]) => {
      for (const field of DERIVED_FIELDS) {
        if (field in entry)
          throw new Error(`${key}: the manifest entry holds '${field}', a field the CEL facts derive`);
      }
      const generation = generationKeys.find((generationKey) => isUnder(generationKey, key));
      const pins = (entry.vendored ?? []).flatMap((element) =>
        typeof element.source === 'string'
          ? []
          : [
              {
                relPath: element.relPath,
                repository: normalizeRepository(element.source.repository),
                tag: element.source.tag,
                commit: element.source.commit,
                from: element.source.from,
              },
            ],
      );
      const devOwners = Object.entries(manifest.packages)
        .filter(([, owner]) => owner.kind === 'dev' && owner.publishedRelPath === key)
        .map(([ownerKey]) => ownerKey);
      const packageJson = readPackageJson(join(workspaceRoot, key, 'package.json'));
      const vendoredFrom = readNestedField(packageJson, vendoredFieldPath);
      return [
        key,
        {
          ...entry,
          packageJson,
          ...(generation === undefined ? {} : { generation }),
          pins,
          devOwners,
          ...membership(key, entry),
          ...(entry.kind === 'published' ? { npmDistributed: isNpmPackage(entry) } : {}),
          fileLinks: fileLinks(key, packageJson, manifest),
          ...(entry.kind === 'published' && central?.[key] !== undefined ? { central: central[key] } : {}),
          ...lineOf(generation, neverReleased),
          moduleKinds: isRecord(packageJson) ? consumerModuleKinds(packageJson as PackageJson) : [],
          ...(vendoredFrom === undefined ? {} : { vendoredFrom }),
        },
      ];
    }),
  );
  const testPorts = testPortsFacts(workspaceRoot, manifest);
  const liveChains = liveChainsFacts(workspaceRoot);
  const cleartextGenerations = cleartextGenerationsFact(workspaceRoot);
  return JSON.parse(
    JSON.stringify({
      ...manifest,
      ...releaseLine(manifest, neverReleased),
      ...(testPorts === undefined ? {} : { testPorts }),
      ...(liveChains === undefined ? {} : { liveChains }),
      ...(cleartextGenerations === undefined ? {} : { cleartextGenerations }),
      packages,
    }),
  ) as Readonly<Record<string, unknown>>;
}

/** The central versions by key; undefined when `versions.json` is missing or cannot be read. */
function centralVersions(workspaceRoot: string): Readonly<Record<string, string>> | undefined {
  try {
    return loadVersions(workspaceRoot).packages;
  } catch {
    return undefined;
  }
}

/** The line of a generation folder, `major.minor`; undefined for a never-released generation or a foreign name. */
function generationLine(generationKey: string, neverReleased: readonly string[]): string | undefined {
  const version = parseGenerationName(posix.basename(generationKey));
  if (version === undefined) return undefined;
  const line = `${String(version.major)}.${String(version.minor)}`;
  return neverReleased.includes(line) ? undefined : line;
}

function lineOf(
  generation: string | undefined,
  neverReleased: readonly string[],
): { readonly generationLine?: string } {
  const line = generation === undefined ? undefined : generationLine(generation, neverReleased);
  return line === undefined ? {} : { generationLine: line };
}

/** The branch release line (VERSD-05), or the reason there is none. */
function releaseLine(
  manifest: NpmManifest,
  neverReleased: readonly string[],
): { readonly releaseLine: string } | { readonly releaseLineNote: string } {
  const currents = Object.values(manifest.generations ?? {}).map(({ current }) => current);
  if (currents.length === 0) return { releaseLineNote: 'no generations' };
  const lines = [
    ...new Set(
      currents.map((key) => generationLine(key, neverReleased)).filter((line): line is string => line !== undefined),
    ),
  ].sort();
  if (lines.length === 0) return { releaseLineNote: 'every current generation will never be released' };
  if (lines.length > 1) {
    return { releaseLineNote: `the current generations name more than one line: ${lines.join(', ')}` };
  }
  return { releaseLine: lines[0]! };
}

function readNestedField(obj: unknown, path: readonly string[]): unknown {
  let current: unknown = obj;
  for (const segment of path) {
    if (!isRecord(current) || !(segment in current)) return undefined;
    current = current[segment];
  }
  return current;
}

/** The installation root of a member, and its key as that root's `workspaces` writes it; nothing for a non-member. */
function membership(
  key: string,
  entry: NpmManifest['packages'][string],
): { readonly installationRoot?: string; readonly workspacesEntry?: string } {
  const installationRoot = entry.memberOf ?? '.';
  // A member outside the folder of its root is rejected by the loader (TOPOR-03.5): it has no workspaces entry.
  if (!entry.member || !isUnder(installationRoot, key)) return {};

  const workspacesEntry = installationRoot === '.' ? key.slice('./'.length) : key.slice(installationRoot.length + 1);
  return { installationRoot, workspacesEntry };
}

/** The dependency fields of a package.json whose `file:` links a render must resolve (DISTR-03). */
const LINK_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
  'overrides',
] as const;

type FileLink = { readonly field: string; readonly name: string; readonly spec: string; readonly target?: string };

/** Each `file:` link of a package.json, with the manifest key it resolves to from the folder of `key`. */
function fileLinks(key: string, packageJson: unknown, manifest: NpmManifest): readonly FileLink[] {
  if (!isRecord(packageJson)) return [];

  return LINK_FIELDS.flatMap((field) =>
    linksOf(packageJson[field]).map(({ name, spec }) => {
      const resolved = posix.normalize(posix.join(key, spec.slice('file:'.length)));
      const target = resolved === '.' ? '.' : `./${resolved.replace(/\/$/, '')}`;
      return { field, name, spec, ...(target in manifest.packages ? { target } : {}) };
    }),
  );
}

/** The `file:` specs of a dependency field, nested overrides included, each under the name it is written for. */
function linksOf(value: unknown): readonly { readonly name: string; readonly spec: string }[] {
  if (!isRecord(value)) return [];

  return Object.entries(value).flatMap(([name, spec]) => {
    if (typeof spec === 'string') return spec.startsWith('file:') ? [{ name, spec }] : [];
    return linksOf(spec);
  });
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readPackageJson(path: string): unknown {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as unknown) : {};
}

type TestPortFact = { readonly index: number; readonly name: string; readonly port: number };
type TestPortGroupFact = {
  readonly index: number;
  readonly name: string;
  readonly first: number;
  readonly last: number;
  readonly ports: readonly TestPortFact[];
};
type TestPortsFacts = {
  readonly expectedGroups: readonly string[];
  readonly currentGroups: readonly string[];
  readonly groups: readonly TestPortGroupFact[];
};

/** Ordered facts of the configured test-port registry, or undefined when missing/malformed (reported by TS). */
function testPortsFacts(workspaceRoot: string, manifest: NpmManifest): TestPortsFacts | undefined {
  const configPath = manifest.tooling?.testPorts?.configPath ?? 'test-ports.config.json';
  const filePath = join(workspaceRoot, configPath);
  if (!existsSync(filePath)) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return undefined;
  }
  if (!isRecord(parsed) || !isRecord(parsed.groups)) return undefined;

  const groups: TestPortGroupFact[] = [];
  for (const [index, [name, group]] of Object.entries(parsed.groups).entries()) {
    if (!isRecord(group) || !Array.isArray(group.range) || !isRecord(group.ports)) return undefined;
    const [first, last] = group.range as readonly unknown[];
    if (group.range.length !== 2 || typeof first !== 'number' || !Number.isInteger(first)) return undefined;
    if (typeof last !== 'number' || !Number.isInteger(last)) return undefined;
    const ports: TestPortFact[] = [];
    for (const [portIndex, [portName, port]] of Object.entries(group.ports).entries()) {
      if (typeof port !== 'number' || !Number.isInteger(port)) return undefined;
      ports.push({ index: portIndex, name: portName, port });
    }
    groups.push({ index, name, first, last, ports });
  }

  const generations = Object.values(manifest.generations ?? {});
  const currentGroups = generations.map((g) => g.current.replace(/^\.\//, ''));
  const previousGroups = generations.flatMap((g) =>
    g.previous === undefined ? [] : [g.previous.path.replace(/^\.\//, '')],
  );
  const staticGroups = manifest.tooling?.testPorts?.staticGroups ?? ['shared', 'foundry/forge-fhevm-std'];
  return {
    expectedGroups: [...staticGroups, ...currentGroups, ...previousGroups],
    currentGroups,
    groups,
  };
}

type LiveChainHostFact = { readonly name: string; readonly chainId: number };
type LiveChainGroupFact = { readonly group: string; readonly hosts: readonly LiveChainHostFact[] };
type FhetestDeploymentFact = {
  readonly key: string;
  readonly group: string;
  readonly host: string;
  readonly chainId: number;
  readonly deployedAtBlock: number;
  readonly seededAtBlock: number;
};
type ForgeStdForkPinFact = {
  readonly id: string;
  readonly group: string;
  readonly chainId: number;
  readonly block: number;
};
type LiveChainsFacts = {
  readonly chainGroups: readonly LiveChainGroupFact[];
  readonly fhetestDeployments?: readonly FhetestDeploymentFact[];
  readonly forgeStdForkPins?: readonly ForgeStdForkPinFact[];
};

/** Offline facts of `fhevm-chains.config.json` and `fhetest-deployments.json`, or undefined when absent/malformed. */
function liveChainsFacts(workspaceRoot: string): LiveChainsFacts | undefined {
  const chainsPath = join(workspaceRoot, 'fhevm-chains.config.json');
  if (!existsSync(chainsPath)) return undefined;
  let chainsRaw: unknown;
  try {
    chainsRaw = JSON.parse(readFileSync(chainsPath, 'utf8'));
  } catch {
    return undefined;
  }
  if (!isRecord(chainsRaw) || !isRecord(chainsRaw.networks)) return undefined;

  const chainGroups: LiveChainGroupFact[] = [];
  for (const [group, network] of Object.entries(chainsRaw.networks)) {
    if (!isRecord(network) || !isRecord(network.hosts)) return undefined;
    const hosts: LiveChainHostFact[] = [];
    for (const [name, host] of Object.entries(network.hosts)) {
      if (!isRecord(host) || typeof host.id !== 'number' || !Number.isInteger(host.id)) return undefined;
      hosts.push({ name, chainId: host.id });
    }
    chainGroups.push({ group, hosts });
  }

  const fhetestPath = join(workspaceRoot, 'fhetest-deployments.json');
  let fhetestDeployments: FhetestDeploymentFact[] | undefined;
  if (existsSync(fhetestPath)) {
    try {
      const fhetestRaw: unknown = JSON.parse(readFileSync(fhetestPath, 'utf8'));
      if (isRecord(fhetestRaw) && isRecord(fhetestRaw.networks)) {
        const entries: FhetestDeploymentFact[] = [];
        let valid = true;
        for (const [group, groupHosts] of Object.entries(fhetestRaw.networks)) {
          if (!isRecord(groupHosts)) {
            valid = false;
            break;
          }
          for (const [host, entry] of Object.entries(groupHosts)) {
            if (
              !isRecord(entry) ||
              typeof entry.chainId !== 'number' ||
              typeof entry.deployedAtBlock !== 'number' ||
              typeof entry.seededAtBlock !== 'number'
            ) {
              valid = false;
              break;
            }
            entries.push({
              key: `${group}.${host}`,
              group,
              host,
              chainId: entry.chainId,
              deployedAtBlock: entry.deployedAtBlock,
              seededAtBlock: entry.seededAtBlock,
            });
          }
          if (!valid) break;
        }
        if (valid) fhetestDeployments = entries;
      }
    } catch {
      // Malformed fhetest-deployments.json is reported by TS.
    }
  }

  const forgeStdForkPins = forgeStdForkPinsFact(workspaceRoot);

  return {
    chainGroups,
    ...(fhetestDeployments === undefined ? {} : { fhetestDeployments }),
    ...(forgeStdForkPins === undefined ? {} : { forgeStdForkPins }),
  };
}

/** Numeric `forge-fork` block pins for `forge-fhevm-std` in `ALL_TESTS.json`, or undefined when absent/malformed. */
function forgeStdForkPinsFact(workspaceRoot: string): readonly ForgeStdForkPinFact[] | undefined {
  const testsPath = join(workspaceRoot, 'ALL_TESTS.json');
  if (!existsSync(testsPath)) return undefined;
  try {
    const raw: unknown = JSON.parse(readFileSync(testsPath, 'utf8'));
    if (!isRecord(raw)) return undefined;
    const pins: ForgeStdForkPinFact[] = [];
    for (const [id, test] of Object.entries(raw)) {
      if (id === '$schema' || !isRecord(test)) continue;
      if (test.package !== 'forge-fhevm-std' || !Array.isArray(test.chains)) continue;
      for (const chain of test.chains) {
        if (!isRecord(chain) || chain.runtime !== 'forge-fork' || typeof chain.block !== 'number') continue;
        if (typeof chain.fhevm !== 'string' || typeof chain.chainid !== 'number') continue;
        pins.push({ id, group: chain.fhevm, chainId: chain.chainid, block: chain.block });
      }
    }
    return pins;
  } catch {
    return undefined;
  }
}

/** `cleartext-config.json#appliesTo.generations`, or undefined when absent/malformed. */
function cleartextGenerationsFact(workspaceRoot: string): readonly string[] | undefined {
  const filePath = join(workspaceRoot, 'cleartext-config.json');
  if (!existsSync(filePath)) return undefined;
  try {
    const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
    if (!isRecord(parsed) || !isRecord(parsed.appliesTo) || !Array.isArray(parsed.appliesTo.generations)) {
      return undefined;
    }
    const gens = parsed.appliesTo.generations;
    if (!gens.every((item): item is string => typeof item === 'string')) return undefined;
    return gens;
  } catch {
    return undefined;
  }
}
