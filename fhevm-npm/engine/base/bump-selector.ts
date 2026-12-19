import type { NpmManifest } from '../manifest.ts';

/** True when `path` is `key` or lies below it; every path lies below `.`. */
export function isUnder(key: string, path: string): boolean {
  return key === '.' || path === key || path.startsWith(`${key}/`);
}

/** The frozen previous generation (`family` + `path`) that holds `path`, or undefined. */
export function previousGenerationOf(
  manifest: NpmManifest,
  path: string,
): { readonly family: string; readonly path: string } | undefined {
  for (const [family, { previous }] of Object.entries(manifest.generations ?? {})) {
    if (previous !== undefined && isUnder(previous.path, path)) {
      return { family, path: previous.path };
    }
  }
  return undefined;
}

/** The dev entry whose `publishedRelPath` is `publishedKey`. */
export function devOwnerOf(manifest: NpmManifest, publishedKey: string): string | undefined {
  return Object.entries(manifest.packages).find(
    ([, entry]) => entry.kind === 'dev' && entry.publishedRelPath === publishedKey,
  )?.[0];
}

/**
 * The package key that `bump vendored` takes to move the pin of `owner`: the generation that holds it, so its pins
 * move together (VENDR-01.5); else the dev owner of a published entry, which covers its `pkg`; else the entry itself.
 */
export function bumpSelector(manifest: NpmManifest, owner: string): string {
  const generation = Object.values(manifest.generations ?? {})
    .flatMap(({ current, previous }) => [current, previous?.path])
    .find((key) => key !== undefined && isUnder(key, owner));
  if (generation !== undefined) return generation;
  return manifest.packages[owner]?.kind === 'published' ? (devOwnerOf(manifest, owner) ?? owner) : owner;
}

/**
 * How to record the digest of a pinned copy: never by hand, but with the one writer at the pin's own tag, or its commit when no tag names it, which
 * computes it from upstream (NR-42a).
 */
export function bumpInstruction(
  manifest: NpmManifest,
  owner: string,
  pin: { readonly tag?: string | undefined; readonly commit: string },
): string {
  const at = pin.tag === undefined ? `--commit ${pin.commit}` : `--tag ${pin.tag}`;
  return `run 'fhevm-npm bump vendored ${bumpSelector(manifest, owner)} ${at}', which records the digest of ${pin.tag ?? pin.commit} from upstream`;
}
