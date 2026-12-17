import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { type NpmManifest, isNpmPackage } from '../../manifest.ts';
import { normalizeRepository } from '../bump-vendored.ts';
import { isUnder } from '../bump-selector.ts';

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
] as const;

/**
 * The document CEL rules read as `self`: the workspace manifest, each entry with
 * - `packageJson`: its own package.json, read raw (`{}` when it has none);
 * - `generation`: the live generation key that holds it, absent outside every live generation;
 * - `pins`: its pinned copies, `relPath`, `repository` (normalized), `tag`, `commit`, `from`;
 * - `devOwners`: the keys of the dev entries whose `publishedRelPath` is its key;
 * - `installationRoot`, for a member inside the folder of its root only: the key of its installation root, `memberOf` or `.`;
 * - `workspacesEntry`, for the same members: its key as its root's `workspaces` writes it, relative to the root,
 *   without a leading `./` (member `./hardhat/v2/plugin/pkg` of root `./hardhat/v2` is `plugin/pkg`).
 * - `npmDistributed`, for a `published` entry only: whether its `distribution` has the key `npm` (DISTD-04).
 * - `fileLinks`: each `file:` link of its package.json, in `dependencies`, `devDependencies`, `peerDependencies`,
 *   `optionalDependencies` or `overrides` (at any depth), as `field`, `name`, `spec`, and `target`: the manifest key
 *   the link resolves to, absent when no entry has that key (DISTR-03.3).
 * Round-tripped through JSON, so no `undefined` reaches CEL.
 */
export function celFacts(workspaceRoot: string, manifest: NpmManifest): Readonly<Record<string, unknown>> {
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
        },
      ];
    }),
  );
  return JSON.parse(JSON.stringify({ ...manifest, packages })) as Readonly<Record<string, unknown>>;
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
