import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NpmManifest } from '../../manifest.ts';
import { normalizeRepository } from '../bump-vendored.ts';
import { isUnder } from '../bump-selector.ts';

/** The fields the facts add to each entry. A manifest entry that holds one throws, so none is silently shadowed. */
const DERIVED_FIELDS = ['packageJson', 'generation', 'pins', 'devOwners'] as const;

/**
 * The document CEL rules read as `self`: the workspace manifest, each entry with
 * - `packageJson`: its own package.json, read raw (`{}` when it has none);
 * - `generation`: the live generation key that holds it, absent outside every live generation;
 * - `pins`: its pinned copies, `relPath`, `repository` (normalized), `tag`, `commit`, `from`;
 * - `devOwners`: the keys of the dev entries whose `publishedRelPath` is its key.
 * Round-tripped through JSON, so no `undefined` reaches CEL.
 */
export function celFacts(workspaceRoot: string, manifest: NpmManifest): Readonly<Record<string, unknown>> {
  const generationKeys = Object.values(manifest.generations ?? {})
    .flatMap(({ current, previous }) => [current, previous])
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
        },
      ];
    }),
  );
  return JSON.parse(JSON.stringify({ ...manifest, packages })) as Readonly<Record<string, unknown>>;
}

function readPackageJson(path: string): unknown {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as unknown) : {};
}
