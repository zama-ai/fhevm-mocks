// Rule NR-66: an isolated consumer fixture's package-lock.json pins every published payload it reaches at the
// version versions.json declares, resolved to the payload its depender actually names.
//
// The lockfile is what `npm ci` installs, so a stale one silently tests yesterday's package: after the
// Hardhat v3 plugin moved from `v13`'s host contracts to `v14`'s, its consumer lock still recorded
// `@fhevm/hardhat-plugin-v3@0.13.0` depending on `host-contracts-cleartext/v13/pkg` — both versions
// correct for the files they named, both files the wrong ones. Hence two assertions per published node:
// the version matches versions.json for the payload the `resolved` path points at, and that path is the
// one the depender's package.json declares.
import type { Violation } from '../diagnostics.ts';
import type { LoadedPackage } from '../npm.ts';
import type { VersionsFile } from '../versions.ts';
import type { ConsumerRegistration } from '../../manifest.ts';
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { registeredConsumers } from '../../manifest.ts';

export const RULE = 'NR-66';

/** Reads a file, or undefined when it does not exist. Injectable so tests need no disk. */
export type FileReader = (file: string) => string | undefined;

export type LockNode = {
  readonly version?: string;
  readonly resolved?: string;
  readonly link?: boolean;
};

export type Payload = {
  readonly key: string;
  readonly name: string;
  readonly version: string;
  readonly directory: string;
};

function _readIfPresent(file: string): string | undefined {
  return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
}

export type ValidateConsumerLockfilesParameters = {
  readonly workspaceRoot: string;
  readonly packages: readonly LoadedPackage[];
  readonly versions: VersionsFile;
  readonly readFile?: FileReader;
};

export function validateConsumerLockfiles(params: ValidateConsumerLockfilesParameters): readonly Violation[] {
  const { workspaceRoot, packages, versions, readFile = _readIfPresent } = params;

  const violations: Violation[] = [];
  const payloads = _publishedPayloads(packages, versions);
  const payloadByDirectory = new Map(payloads.map((payload: Payload) => [payload.directory, payload]));
  const byKey = new Map(packages.map((pkg: LoadedPackage) => [pkg.key, pkg]));

  for (const consumerKey of isolatedConsumerKeys(packages)) {
    const consumer = byKey.get(consumerKey);
    if (consumer === undefined) continue;
    const lockfile = join(consumer.directory, 'package-lock.json');
    const text = readFile(lockfile);
    if (text === undefined) continue; // NR-64 already reports the missing lock

    const lockKey = `${consumerKey}/package-lock.json`;
    const fix = `regenerate it: fhevm-npm test-consumer-regenerate-package-lock ${consumerKey}`;
    const nodes = _lockNodes(text);
    if (nodes === undefined) {
      violations.push({
        rule: RULE,
        packageKey: lockKey,
        message: `not a lockfileVersion 2 or 3 file — ${fix}`,
      });
      continue;
    }

    // Pass 1: every published node, by the payload its `resolved` path names.
    const { pins, unresolved } = pinnedPayloads({
      consumerDirectory: consumer.directory,
      nodes,
      payloads,
      payloadByDirectory,
    });
    for (const node of unresolved) {
      violations.push({
        rule: RULE,
        packageKey: lockKey,
        message:
          `${node.nodeKey}: resolves ${node.name} to '${String(node.resolved)}', which is not a published payload ` +
          `of this workspace — ${fix}`,
      });
    }
    for (const pin of pins) {
      if (pin.version === pin.payload.version || (pin.link && pin.version === undefined)) continue;
      violations.push({
        rule: RULE,
        packageKey: lockKey,
        message:
          `${pin.label}: pins ${pin.name}@${String(pin.version)}, but versions.json says ${pin.payload.key} is ` +
          `${pin.payload.version} — ${fix}`,
      });
    }
    const resolvedPayloadOf = new Map(pins.map((pin: PayloadPin) => [pin.nodeKey, pin.payload])); // lock node key → payload

    // Pass 2: every `file:` dependency on a payload — the consumer's own, and those of each payload the
    // lock reached — must resolve in the lock to the directory the depender names.
    const dependers: readonly {
      readonly label: string;
      readonly directory: string;
      readonly text: string | undefined;
    }[] = [
      {
        label: `${consumerKey}/package.json`,
        directory: consumer.directory,
        text: readFile(join(consumer.directory, 'package.json')),
      },
      ...[...new Set(resolvedPayloadOf.values())].map((payload: Payload) => ({
        label: `${payload.key}/package.json`,
        directory: payload.directory,
        text: readFile(join(payload.directory, 'package.json')),
      })),
    ];
    for (const depender of dependers) {
      for (const [name, target] of _filePayloadDependencies(depender.text, depender.directory, payloadByDirectory)) {
        const candidates = [...nodes].filter(([nodeKey]: [string, LockNode]) => _nodeName(nodeKey) === name);
        if (candidates.length === 0) {
          violations.push({
            rule: RULE,
            packageKey: lockKey,
            message: `has no node for ${name}, which ${depender.label} depends on (${target.key}) — ${fix}`,
          });
          continue;
        }
        if (candidates.some(([nodeKey]: [string, LockNode]) => resolvedPayloadOf.get(nodeKey)?.key === target.key))
          continue;
        const found = candidates
          .map(([nodeKey, node]: [string, LockNode]) => `${nodeKey} → '${String(node.resolved)}'`)
          .join(', ');
        violations.push({
          rule: RULE,
          packageKey: lockKey,
          message:
            `resolves ${name} to ${found}, but ${depender.label} depends on ${target.key} ` +
            `('${relative(depender.directory, target.directory)}') — ${fix}`,
        });
      }
    }
  }
  return violations;
}

/** A lock node standing for a published payload, and the version the lock records for it. */
export type PayloadPin = {
  readonly nodeKey: string;
  /** The node key, plus the link target when the version is read through a workspace link. */
  readonly label: string;
  readonly name: string;
  /** The node that records `version`: the link target for a link, the node itself otherwise. */
  readonly versionNodeKey: string;
  /** Undefined when the node (or the node a link points at) records none. */
  readonly version: string | undefined;
  /** Read through a workspace link: a link target without a version is the target's own problem. */
  readonly link: boolean;
  readonly payload: Payload;
};

/** A node named like a payload whose resolution matches none of them. */
export type UnresolvedPayloadNode = {
  readonly nodeKey: string;
  readonly name: string;
  readonly resolved: string | undefined;
};

export type PinnedPayloadsParameters = {
  readonly consumerDirectory: string;
  readonly nodes: ReadonlyMap<string, LockNode>;
  readonly payloads: readonly Payload[];
  readonly payloadByDirectory: ReadonlyMap<string, Payload>;
};

/**
 * Every lock node named like a published payload, attributed to the payload its `resolved` path names.
 */
export function pinnedPayloads(params: PinnedPayloadsParameters): {
  readonly pins: readonly PayloadPin[];
  readonly unresolved: readonly UnresolvedPayloadNode[];
} {
  const { consumerDirectory, nodes, payloads, payloadByDirectory } = params;

  const payloadNames = new Set(payloads.map((payload: Payload) => payload.name));
  const pins: PayloadPin[] = [];
  const unresolved: UnresolvedPayloadNode[] = [];
  for (const [nodeKey, node] of nodes) {
    const name = _nodeName(nodeKey);
    if (name === undefined || !payloadNames.has(name)) continue;

    // A workspace link carries no version of its own: `resolved` is a bare path to the node that does.
    if (node.link === true) {
      const target =
        node.resolved === undefined ? undefined : payloadByDirectory.get(resolve(consumerDirectory, node.resolved));
      if (target === undefined) continue;
      const linked = node.resolved === undefined ? undefined : nodes.get(node.resolved);
      pins.push({
        nodeKey,
        label: `${nodeKey} → ${String(node.resolved)}`,
        name,
        versionNodeKey: String(node.resolved),
        version: linked?.version,
        link: true,
        payload: target,
      });
      continue;
    }

    const payload = _payloadFor({
      node,
      name,
      consumerDirectory,
      payloads,
      byDirectory: payloadByDirectory,
    });
    if (payload === undefined) {
      unresolved.push({
        nodeKey,
        name,
        resolved: node.resolved,
      });
      continue;
    }
    pins.push({
      nodeKey,
      label: nodeKey,
      name,
      versionNodeKey: nodeKey,
      version: node.version,
      link: false,
      payload,
    });
  }
  return {
    pins,
    unresolved,
  };
}

/** One payload pin in one isolated consumer's lockfile. */
export type ConsumerLockPin = PayloadPin & {
  readonly consumerKey: string;
  readonly lockKey: string;
};

/**
 * The payload pins of every isolated consumer lockfile that exists and parses; the rest is this check's to
 * report. Payloads are priced from versions.json, so `pin.payload.version` is the central version.
 */
export function readConsumerLockPins(
  packages: readonly LoadedPackage[],
  versions: VersionsFile,
  readFile: FileReader = _readIfPresent,
): readonly ConsumerLockPin[] {
  const payloads = _publishedPayloads(packages, versions);
  const payloadByDirectory = new Map(payloads.map((payload: Payload) => [payload.directory, payload]));
  const byKey = new Map(packages.map((pkg: LoadedPackage) => [pkg.key, pkg]));
  return isolatedConsumerKeys(packages).flatMap((consumerKey: string) => {
    const consumer = byKey.get(consumerKey);
    const text = consumer === undefined ? undefined : readFile(join(consumer.directory, 'package-lock.json'));
    const nodes = text === undefined ? undefined : _lockNodes(text);
    if (consumer === undefined || nodes === undefined) return [];
    const lockKey = `${consumerKey}/package-lock.json`;
    return pinnedPayloads({
      consumerDirectory: consumer.directory,
      nodes,
      payloads,
      payloadByDirectory,
    }).pins.map((pin: PayloadPin) => ({
      ...pin,
      consumerKey,
      lockKey,
    }));
  });
}

/**
 * The registered consumers that carry a lock of their own: a member consumer is covered by its installation
 * root's lock (NR-64), so only an isolated fixture is graded here. Sorted, so a report reads the same each run.
 */
export function isolatedConsumerKeys(packages: readonly LoadedPackage[]): readonly string[] {
  const byKey = new Map(packages.map((pkg: LoadedPackage) => [pkg.key, pkg]));
  const keys = new Set(
    packages.flatMap((pkg: LoadedPackage) =>
      registeredConsumers(pkg.inventory).map((registration: ConsumerRegistration) => registration.consumerKey),
    ),
  );
  return [...keys].filter((key: string) => byKey.get(key)?.inventory.member === false).sort();
}

/**
 * Published payloads that versions.json prices, with their absolute directories.
 */
function _publishedPayloads(packages: readonly LoadedPackage[], versions: VersionsFile): readonly Payload[] {
  return packages.flatMap((pkg: LoadedPackage) => {
    const version = versions.packages[pkg.key];
    const name = pkg.inventory.name;
    if (pkg.inventory.kind !== 'published' || version === undefined || name === undefined) return [];
    return [
      {
        key: pkg.key,
        name,
        version,
        directory: resolve(pkg.directory),
      },
    ];
  });
}

/**
 * The `packages` map of a lockfileVersion 2 or 3 file, minus the root entry; undefined for any other shape.
 */
function _lockNodes(text: string): ReadonlyMap<string, LockNode> | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  const packages = (parsed as { packages?: unknown }).packages;
  if (typeof packages !== 'object' || packages === null) return undefined;
  return new Map(
    Object.entries(packages as Record<string, LockNode>).filter(([key]: [string, LockNode]) => key !== ''),
  );
}

/**
 * `node_modules/@scope/name` or `.../node_modules/name` → the package name; anything else → undefined.
 */
function _nodeName(nodeKey: string): string | undefined {
  const match = /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/@]+)$/.exec(nodeKey);
  return match?.[1];
}

type PayloadForParameters = {
  readonly node: LockNode;
  readonly name: string;
  readonly consumerDirectory: string;
  readonly payloads: readonly Payload[];
  readonly byDirectory: ReadonlyMap<string, Payload>;
};

/**
 * The payload a lock node stands for. A `file:` resolution names it outright; a registry resolution is
 * matched by name, and when several payloads share the name (host-contracts-cleartext across generations)
 * by the version that agrees — an ambiguity only a `file:` link can settle, and every consumer here uses one.
 */
function _payloadFor(params: PayloadForParameters): Payload | undefined {
  const { node, name, consumerDirectory, payloads, byDirectory } = params;

  if (node.resolved?.startsWith('file:') === true) {
    return byDirectory.get(resolve(consumerDirectory, node.resolved.slice('file:'.length)));
  }
  const named = payloads.filter((payload: Payload) => payload.name === name);
  if (named.length === 1) return named[0];
  return named.find((payload: Payload) => payload.version === node.version) ?? named[0];
}

/**
 * `file:` dependencies of a package.json that point at a published payload: name → payload.
 */
function _filePayloadDependencies(
  text: string | undefined,
  directory: string,
  byDirectory: ReadonlyMap<string, Payload>,
): ReadonlyMap<string, Payload> {
  const out = new Map<string, Payload>();
  if (text === undefined) return out;
  let parsed: {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  try {
    parsed = JSON.parse(text) as typeof parsed;
  } catch {
    return out;
  }
  for (const [name, spec] of Object.entries({
    ...parsed.dependencies,
    ...parsed.devDependencies,
  })) {
    if (!spec.startsWith('file:')) continue;
    const payload = byDirectory.get(resolve(directory, spec.slice('file:'.length)));
    if (payload !== undefined) out.set(name, payload);
  }
  return out;
}
