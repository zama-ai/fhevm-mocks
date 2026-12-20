// Rule NR-66: an isolated consumer fixture's package-lock.json pins every published payload it reaches at the
// version versions.json declares, resolved to the payload its depender actually names.
//
// The lockfile is what `npm ci` installs, so a stale one silently tests yesterday's package: after the
// Hardhat v3 plugin moved from `v13`'s host contracts to `v14`'s, its consumer lock still recorded
// `@fhevm/hardhat-plugin-v3@0.13.0` depending on `host-contracts-cleartext/v13/pkg` — both versions
// correct for the files they named, both files the wrong ones. Hence two assertions per published node:
// the version matches versions.json for the payload the `resolved` path points at, and that path is the
// one the depender's package.json declares.
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { registeredConsumers } from '../../manifest.ts';
import { type Violation, subRuleField } from '../diagnostics.ts';
import type { LoadedPackage } from '../npm.ts';
import type { VersionsFile } from '../versions.ts';

export const RULE = 'NR-66';

/** Reads a file, or undefined when it does not exist. Injectable so tests need no disk. */
export type FileReader = (file: string) => string | undefined;

export type LockNode = {
  readonly name?: string;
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

function readIfPresent(file: string): string | undefined {
  return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
}

export function validateConsumerLockfiles(
  workspaceRoot: string,
  packages: readonly LoadedPackage[],
  versions: VersionsFile,
  readFile: FileReader = readIfPresent,
): readonly Violation[] {
  const violations: Violation[] = [];
  const payloads = publishedPayloads(packages, versions);
  const payloadByDirectory = new Map(payloads.map((payload) => [payload.directory, payload]));
  const byKey = new Map(packages.map((pkg) => [pkg.key, pkg]));

  for (const consumerKey of isolatedConsumerKeys(packages)) {
    const consumer = byKey.get(consumerKey);
    if (consumer === undefined) continue;
    const lockfile = join(consumer.directory, 'package-lock.json');
    const text = readFile(lockfile);
    if (text === undefined) continue; // NR-64 already reports the missing lock

    const lockKey = `${consumerKey}/package-lock.json`;
    const fix = `regenerate it: fhevm-npm test-consumer-regenerate-package-lock ${consumerKey}`;
    const nodes = lockNodes(text);
    if (nodes === undefined) {
      violations.push({ rule: RULE, packageKey: lockKey, message: `not a lockfileVersion 2 or 3 file — ${fix}` });
      continue;
    }

    // Pass 1: every published node, by the payload its `resolved` path names.
    const { pins, unresolved } = pinnedPayloads(consumer.directory, nodes, payloads, payloadByDirectory);
    for (const node of unresolved) {
      violations.push({
        rule: RULE,
        packageKey: lockKey,
        message:
          node.reason !== undefined
            ? `${node.nodeKey}: ${node.reason} — ${fix}`
            : `${node.nodeKey}: resolves ${node.name} to '${String(node.resolved)}', which is not a published payload ` +
              `of this workspace — ${fix}`,
        ...subRuleField('LOCKR-03.1'),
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
    const resolvedPayloadOf = new Map(pins.map((pin) => [pin.nodeKey, pin.payload])); // lock node key → payload

    // Pass 2: every `file:` dependency on a payload — the consumer's own, and those of each payload the
    // lock reached — must resolve in the lock to the directory the depender names, via the nearest
    // `node_modules/<package>` walking up from the depender's own node key (LOCKR-03.2).
    const dependers: readonly {
      readonly label: string;
      readonly nodeKey: string;
      readonly directory: string;
      readonly text: string | undefined;
    }[] = [
      {
        label: `${consumerKey}/package.json`,
        nodeKey: '',
        directory: consumer.directory,
        text: readFile(join(consumer.directory, 'package.json')),
      },
      ...pins.map((pin) => ({
        label: `${pin.payload.key}/package.json`,
        nodeKey: pin.nodeKey,
        directory: pin.payload.directory,
        text: readFile(join(pin.payload.directory, 'package.json')),
      })),
    ];
    for (const depender of dependers) {
      for (const [depName, target] of filePayloadDependencies(depender.text, depender.directory, payloadByDirectory)) {
        const resolvedKey = nearestNodeKey(nodes, depender.nodeKey, depName);
        if (resolvedKey === undefined) {
          violations.push({
            rule: RULE,
            packageKey: lockKey,
            message: `has no node for ${depName}, which ${depender.label} depends on (${target.key}) — ${fix}`,
            ...subRuleField('LOCKR-03.2'),
          });
          continue;
        }
        if (resolvedPayloadOf.get(resolvedKey)?.key === target.key) continue;
        const resolvedNode = nodes.get(resolvedKey);
        const found = `${resolvedKey} → '${String(resolvedNode?.resolved)}'`;
        violations.push({
          rule: RULE,
          packageKey: lockKey,
          message:
            `resolves ${depName} to ${found}, but ${depender.label} depends on ${target.key} ` +
            `('${relative(depender.directory, target.directory)}') — ${fix}`,
          ...subRuleField('LOCKR-03.2'),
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

/** A node named like a payload whose resolution violates LOCKR-03.1. */
export type UnresolvedPayloadNode = {
  readonly nodeKey: string;
  readonly name: string;
  readonly resolved: string | undefined;
  readonly reason?: string | undefined;
};

/** Every lock node whose LOCKD-03 package is a published payload, attributed to the payload its `file:` path names. */
export function pinnedPayloads(
  consumerDirectory: string,
  nodes: ReadonlyMap<string, LockNode>,
  payloads: readonly Payload[],
  payloadByDirectory: ReadonlyMap<string, Payload>,
): { readonly pins: readonly PayloadPin[]; readonly unresolved: readonly UnresolvedPayloadNode[] } {
  const payloadNames = new Set(payloads.map((payload) => payload.name));
  const pins: PayloadPin[] = [];
  const unresolved: UnresolvedPayloadNode[] = [];
  for (const [nodeKey, node] of nodes) {
    const name = nodePackageName(nodeKey, node);
    if (name === undefined || !payloadNames.has(name)) continue;

    // LOCKR-03.1 (LOCKI-10): a consumer lockfile must not resolve a published payload through a `link: true` node.
    if (node.link === true) {
      unresolved.push({
        nodeKey,
        name,
        resolved: node.resolved,
        reason: `links ${name} to '${String(node.resolved)}' with link: true, which is not a file: payload node`,
      });
      continue;
    }

    const payload = payloadFor(node, name, consumerDirectory, payloadByDirectory);
    if (payload === undefined) {
      unresolved.push({ nodeKey, name, resolved: node.resolved });
      continue;
    }
    pins.push({ nodeKey, label: nodeKey, name, versionNodeKey: nodeKey, version: node.version, link: false, payload });
  }
  return { pins, unresolved };
}

/** One payload pin in one isolated consumer's lockfile. */
export type ConsumerLockPin = PayloadPin & { readonly consumerKey: string; readonly lockKey: string };

/**
 * The payload pins of every isolated consumer lockfile that exists and parses; the rest is this check's to
 * report. Payloads are priced from versions.json, so `pin.payload.version` is the central version.
 */
export function readConsumerLockPins(
  packages: readonly LoadedPackage[],
  versions: VersionsFile,
  readFile: FileReader = readIfPresent,
): readonly ConsumerLockPin[] {
  const payloads = publishedPayloads(packages, versions);
  const payloadByDirectory = new Map(payloads.map((payload) => [payload.directory, payload]));
  const byKey = new Map(packages.map((pkg) => [pkg.key, pkg]));
  return isolatedConsumerKeys(packages).flatMap((consumerKey) => {
    const consumer = byKey.get(consumerKey);
    const text = consumer === undefined ? undefined : readFile(join(consumer.directory, 'package-lock.json'));
    const nodes = text === undefined ? undefined : lockNodes(text);
    if (consumer === undefined || nodes === undefined) return [];
    const lockKey = `${consumerKey}/package-lock.json`;
    return pinnedPayloads(consumer.directory, nodes, payloads, payloadByDirectory).pins.map((pin) => ({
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
  const byKey = new Map(packages.map((pkg) => [pkg.key, pkg]));
  const keys = new Set(
    packages.flatMap((pkg) => registeredConsumers(pkg.inventory).map((registration) => registration.consumerKey)),
  );
  return [...keys].filter((key) => byKey.get(key)?.inventory.member === false).sort();
}

/** Published payloads that versions.json prices, with their absolute directories. */
function publishedPayloads(packages: readonly LoadedPackage[], versions: VersionsFile): readonly Payload[] {
  return packages.flatMap((pkg) => {
    const version = versions.packages[pkg.key];
    const name = pkg.inventory.name;
    if (pkg.inventory.kind !== 'published' || version === undefined || name === undefined) return [];
    return [{ key: pkg.key, name, version, directory: resolve(pkg.directory) }];
  });
}

/** The `packages` map of a lockfileVersion 2 or 3 file, minus the root entry; undefined for any other shape. */
function lockNodes(text: string): ReadonlyMap<string, LockNode> | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  const packages = (parsed as { packages?: unknown }).packages;
  if (typeof packages !== 'object' || packages === null) return undefined;
  return new Map(Object.entries(packages as Record<string, LockNode>).filter(([key]) => key !== ''));
}

/** `node_modules/@scope/name` or `.../node_modules/name` → the package name; anything else → undefined. */
function nodeName(nodeKey: string): string | undefined {
  const match = /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/@]+)$/.exec(nodeKey);
  return match?.[1];
}

/** LOCKD-03 package of a lock node: its `name` field first (catches aliases, LOCKI-13), else its key. */
function nodePackageName(nodeKey: string, node: LockNode): string | undefined {
  if (typeof node.name === 'string' && node.name.length > 0) return node.name;
  return nodeName(nodeKey);
}

/**
 * The nearest `node_modules/<depName>` node npm resolves for a depender at `fromNodeKey` (LOCKR-03.2, LOCKI-12):
 * starts at `<fromNodeKey>/node_modules/<depName>` and walks up parent `node_modules` segments to the lockfile root.
 */
function nearestNodeKey(
  nodes: ReadonlyMap<string, LockNode>,
  fromNodeKey: string,
  depName: string,
): string | undefined {
  let cursor = fromNodeKey;
  while (true) {
    const candidate = cursor === '' ? `node_modules/${depName}` : `${cursor}/node_modules/${depName}`;
    if (nodes.has(candidate)) return candidate;
    if (cursor === '') return undefined;
    const idx = cursor.lastIndexOf('/node_modules/');
    cursor = idx === -1 ? '' : cursor.slice(0, idx);
  }
}

/**
 * The payload a lock node stands for (LOCKR-03.1): `resolved` must start with `file:` (LOCKI-08) and name the
 * folder of a published package whose `name` equals the node's LOCKD-03 package (LOCKI-09).
 */
function payloadFor(
  node: LockNode,
  name: string,
  consumerDirectory: string,
  byDirectory: ReadonlyMap<string, Payload>,
): Payload | undefined {
  if (node.resolved?.startsWith('file:') !== true) return undefined;
  const payload = byDirectory.get(resolve(consumerDirectory, node.resolved.slice('file:'.length)));
  if (payload === undefined || payload.name !== name) return undefined;
  return payload;
}

/** `file:` dependencies of a package.json that point at a published payload: name → payload (LOCKI-11). */
function filePayloadDependencies(
  text: string | undefined,
  directory: string,
  byDirectory: ReadonlyMap<string, Payload>,
): ReadonlyMap<string, Payload> {
  const out = new Map<string, Payload>();
  if (text === undefined) return out;
  let parsed: {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
  };
  try {
    parsed = JSON.parse(text) as typeof parsed;
  } catch {
    return out;
  }
  const allDeps = {
    ...parsed.dependencies,
    ...parsed.devDependencies,
    ...parsed.peerDependencies,
    ...parsed.optionalDependencies,
  };
  for (const [name, spec] of Object.entries(allDeps)) {
    if (!spec.startsWith('file:')) continue;
    const payload = byDirectory.get(resolve(directory, spec.slice('file:'.length)));
    if (payload !== undefined) out.set(name, payload);
  }
  return out;
}
