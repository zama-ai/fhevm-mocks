import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NpmManifest } from '../../manifest.ts';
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
 * - `npmDistributed`, for a `published` entry only: whether npm is one of its channels (`distribution`, npm when absent).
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
      return [
        key,
        {
          ...entry,
          packageJson: readPackageJson(join(workspaceRoot, key, 'package.json')),
          ...(generation === undefined ? {} : { generation }),
          pins,
          devOwners,
          ...membership(key, entry),
          ...(entry.kind === 'published' ? { npmDistributed: (entry.distribution ?? ['npm']).includes('npm') } : {}),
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

function readPackageJson(path: string): unknown {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as unknown) : {};
}
