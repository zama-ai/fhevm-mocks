// The publication side of RELEASE_PLAN.md, read-only half. A published payload carries `file:` links to
// other payloads (rule NR-15); npmjs.com cannot resolve a path, so `publish render` shows the manifest a
// consumer will see — each link replaced by the dependency range of the target's central version — and
// `publish order` derives, from those same links, the order payloads must reach the registry in. Nothing
// here writes; `publish pack` calls renderPackageJson so the tarball cannot differ from what render showed.

import type { NpmManifest } from '../manifest.ts';
import type { DependencyDeclaration, LoadedPackage } from './npm.ts';
import type { VersionsFile } from './versions.ts';
import { resolve } from 'node:path';
import { npmPackedFiles } from './checks/published-files.ts';
import { dependencyDeclarations, loadPackages } from './npm.ts';
import { distributionChannels } from './package-versions.ts';
import { dependencyRange, parseVersion } from './semver.ts';
import { loadVersions } from './versions.ts';

export type PayloadGraph = {
  readonly nodes: readonly string[];
  /** source key → keys of the payloads it links. */
  readonly edges: ReadonlyMap<string, readonly string[]>;
};

export type Replacement = {
  readonly field: string;
  readonly name: string;
  readonly from: string;
  readonly to: string;
};

export type RenderedPackageJson = {
  readonly packageJson: Record<string, unknown>;
  readonly replacements: readonly Replacement[];
};

export function isNpmDistributedPayload(pkg: LoadedPackage): boolean {
  return pkg.inventory.kind === 'published' && distributionChannels(pkg.inventory).includes('npm');
}

/**
 * Nodes are the npm-distributed payloads; an edge is a `file:` dependency that resolves to another payload.
 */
export function payloadGraph(packages: readonly LoadedPackage[]): PayloadGraph {
  const payloads = packages.filter(isNpmDistributedPayload);
  const edges = new Map(
    payloads.map((pkg: LoadedPackage) => [
      pkg.key,
      _fileDeclarations(pkg)
        .map((declaration: DependencyDeclaration) => _linkedPayload(pkg, declaration, packages))
        .filter((target: LoadedPackage | undefined): target is LoadedPackage => target !== undefined)
        .map((target: LoadedPackage) => target.key),
    ]),
  );
  return {
    nodes: payloads.map((pkg: LoadedPackage) => pkg.key).sort(),
    edges,
  };
}

/**
 * Dependencies first, ties broken by key; a cycle is an error because no order can publish it.
 */
export function topologicalOrder(graph: PayloadGraph): readonly string[] {
  const order: string[] = [];
  const remaining = new Set(graph.nodes);
  while (remaining.size > 0) {
    const ready = [...remaining].filter((node: string) =>
      (graph.edges.get(node) ?? []).every((dep: string) => !remaining.has(dep)),
    );
    if (ready.length === 0) throw new Error(`publish order: dependency cycle among ${[...remaining].join(', ')}`);
    for (const node of ready.sort()) {
      order.push(node);
      remaining.delete(node);
    }
  }
  return order;
}

export type RenderPackageJsonParameters = {
  readonly pkg: LoadedPackage;
  readonly packages: readonly LoadedPackage[];
  readonly versions: VersionsFile;
  // `scaffold` renders a mirror-only payload, which is never published but still has to name its links
  // by range for anyone installing it from a registry. Every publish path reaches this through
  // resolvePayload, which refuses a non-npm payload first, so the default keeps that guard where it is.
  readonly requireNpmDistribution?: boolean;
};

/**
 * The payload's package.json as npmjs.com must see it: every `file:` link becomes the target's dependency range.
 */
export function renderPackageJson(params: RenderPackageJsonParameters): RenderedPackageJson {
  const { pkg, packages, versions, requireNpmDistribution = true } = params;

  if (requireNpmDistribution && !isNpmDistributedPayload(pkg))
    throw new Error(`publish render: ${pkg.key} is not an npm-distributed payload`);
  const rendered = structuredClone(pkg.packageJson) as Record<string, Record<string, string>>;
  const replacements = _fileDeclarations(pkg).map((declaration: DependencyDeclaration) => {
    const to = _renderedSpec({
      pkg,
      declaration,
      packages,
      versions,
    });
    rendered[declaration.field] = {
      ...rendered[declaration.field],
      [declaration.name]: to,
    };
    return {
      field: declaration.field,
      name: declaration.name,
      from: declaration.spec,
      to,
    };
  });
  return {
    packageJson: rendered,
    replacements,
  };
}

/**
 * The lines a reader needs: a unified-style diff of the replaced specs, or the fact that there were none.
 */
export function formatRenderedDiff(pkg: LoadedPackage, rendered: RenderedPackageJson): string {
  if (rendered.replacements.length === 0) return 'nothing to render: package.json ships as-is';
  return [
    `--- ${pkg.key}/package.json`,
    '+++ rendered',
    ...rendered.replacements.flatMap((r: Replacement) => [
      `-    "${r.name}": "${r.from}",`,
      `+    "${r.name}": "${r.to}",`,
    ]),
  ].join('\n');
}

export function formatPackedFiles(files: readonly string[]): string {
  return [`files (npm pack --dry-run): ${String(files.length)}`, ...files.map((file: string) => `  ${file}`)].join(
    '\n',
  );
}

/**
 * A payload by its manifest key, its owner's key, or either without the leading './'.
 */
export function resolvePayload(packages: readonly LoadedPackage[], selector: string): LoadedPackage {
  const key = selector.startsWith('./') ? selector : `./${selector.replace(/^\/+/, '')}`;
  const byPayload = packages.find((pkg: LoadedPackage) => pkg.key === key);
  const byOwner = packages.find((pkg: LoadedPackage) => pkg.key === key && pkg.inventory.kind === 'dev')?.inventory
    .publishedRelPath;
  const pkg =
    byPayload?.inventory.kind === 'published' ? byPayload : packages.find((p: LoadedPackage) => p.key === byOwner);
  if (pkg === undefined || !isNpmDistributedPayload(pkg)) {
    const candidates = packages
      .filter(isNpmDistributedPayload)
      .map((p: LoadedPackage) => p.key)
      .sort();
    throw new Error(`No npm-distributed payload matches '${selector}'. Payloads: ${candidates.join(', ')}`);
  }
  return pkg;
}

/**
 * The two read-only commands over the real tree.
 */
export function publishOrder(workspaceRoot: string, manifest: NpmManifest): readonly string[] {
  return topologicalOrder(payloadGraph(loadPackages(workspaceRoot, manifest)));
}

export type PublishRenderParameters = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly selector: string;
  readonly packedFiles?: (directory: string) => readonly string[];
};

export function publishRender(params: PublishRenderParameters): {
  readonly pkg: LoadedPackage;
  readonly rendered: RenderedPackageJson;
  readonly files: readonly string[];
} {
  const { workspaceRoot, manifest, selector, packedFiles = npmPackedFiles } = params;

  const packages = loadPackages(workspaceRoot, manifest);
  const pkg = resolvePayload(packages, selector);
  return {
    pkg,
    rendered: renderPackageJson({
      pkg,
      packages,
      versions: loadVersions(workspaceRoot),
    }),
    files: packedFiles(pkg.directory),
  };
}

function _fileDeclarations(pkg: LoadedPackage): readonly DependencyDeclaration[] {
  return dependencyDeclarations(pkg.packageJson).filter((declaration: DependencyDeclaration) =>
    declaration.spec.startsWith('file:'),
  );
}

/**
 * The manifest package a `file:` spec points at, by resolved directory; undefined when it names none.
 */
function _linkedPayload(
  pkg: LoadedPackage,
  declaration: DependencyDeclaration,
  packages: readonly LoadedPackage[],
): LoadedPackage | undefined {
  const target = resolve(pkg.directory, declaration.spec.slice('file:'.length));
  return packages.find((candidate: LoadedPackage) => resolve(candidate.directory) === target);
}

type RenderedSpecParameters = {
  readonly pkg: LoadedPackage;
  readonly declaration: DependencyDeclaration;
  readonly packages: readonly LoadedPackage[];
  readonly versions: VersionsFile;
};

/**
 * NR-38: `^<version>` of the target's central version; a link to anything unpublishable cannot render.
 */
function _renderedSpec(params: RenderedSpecParameters): string {
  const { pkg, declaration, packages, versions } = params;

  const target = _linkedPayload(pkg, declaration, packages);
  if (target === undefined || !isNpmDistributedPayload(target)) {
    throw new Error(
      `publish render: ${pkg.key} links '${declaration.name}' (${declaration.spec}), which is not an npm-published payload`,
    );
  }
  const central = versions.packages[target.key];
  const parsed = central === undefined ? undefined : parseVersion(central);
  if (parsed === undefined)
    throw new Error(`publish render: ${target.key} has no canonical central version in versions.json`);
  return dependencyRange(parsed);
}
