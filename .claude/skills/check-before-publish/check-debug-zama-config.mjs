#!/usr/bin/env node
// Check that forge-fhevm-std's DebugZamaConfig.sol follows upstream ZamaConfig.sol of @fhevm/solidity, at the
// floor of the pinned range, and that both agree with fhevm-chains.config.json (the protocol registry).
//
//   node .claude/skills/check-before-publish/check-debug-zama-config.mjs [--root <dir>]
//        [--debug <file>] [--upstream <file>] [--chains <file>]
//
// The overrides exist to show the check failing on a broken copy. Exit 0: in sync. Exit 1: out of sync, each
// difference printed with both sides. Exit 2: a file is missing or unreadable.

import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const root = option('--root') ?? process.cwd();
const forgeStd = join(root, 'foundry/forge-fhevm-std');
const debugFile = option('--debug') ?? join(forgeStd, 'pkg/src/config/DebugZamaConfig.sol');
const chainsFile = option('--chains') ?? join(root, 'fhevm-chains.config.json');

const failures = [];
const fail = (message) => failures.push(message);
const show = (file) => {
  const path = relative(root, file);
  return path === '' || path.startsWith('..') ? file : path;
};

function read(file) {
  if (!existsSync(file)) {
    console.error(`🛑 missing: ${file}`);
    process.exit(2);
  }
  return readFileSync(file, 'utf8');
}

// -- The upstream version: the floor of the pin, installed, and named in the debug file's notice -------------
const manifest = JSON.parse(read(join(root, 'npm-manifest.json')));
const pin = manifest.dependencies?.pinned?.['@fhevm/solidity'];
const floor = /^[~^]?(\d+\.\d+\.\d+)$/.exec(pin ?? '')?.[1];
if (floor === undefined) {
  console.error(`🛑 npm-manifest.json pins @fhevm/solidity as ${JSON.stringify(pin)}: no floor to read`);
  process.exit(2);
}

let upstreamFile = option('--upstream');
if (upstreamFile === undefined) {
  const installed = createRequire(join(forgeStd, 'package.json')).resolve('@fhevm/solidity/package.json');
  const version = JSON.parse(read(installed)).version;
  if (version !== floor) {
    fail(`installed @fhevm/solidity is ${version} (${show(installed)}), the pin floor is ${floor} (npm-manifest.json ${pin})`);
  }
  upstreamFile = join(dirname(installed), 'config/ZamaConfig.sol');
}

const debug = read(debugFile);
const upstream = read(upstreamFile);

const named = /@notice\s+Upstream `ZamaConfig` \((\d+\.\d+\.\d+)\)/.exec(debug)?.[1];
if (named !== floor) {
  fail(`${show(debugFile)} says it follows upstream ${named ?? '(no version found)'}, the pin floor is ${floor}`);
}

// -- Solidity parsing: one function body per name, by brace matching ------------------------------------------
function functions(source) {
  const result = new Map();
  const header = /function\s+(\w+)\s*\([^)]*\)[^{;]*\{/g;
  for (let m; (m = header.exec(source)) !== null; ) {
    let depth = 1;
    let i = header.lastIndex;
    while (depth > 0 && i < source.length) {
      if (source[i] === '{') depth++;
      else if (source[i] === '}') depth--;
      i++;
    }
    const line = source.slice(0, m.index).split('\n').length;
    result.set(m[1], { body: source.slice(header.lastIndex, i - 1), line });
  }
  return result;
}

const addressesOf = (body) => {
  const fields = {};
  for (const m of body.matchAll(/(\w+Address)\s*:\s*(0x[0-9a-fA-F]{40})/g)) fields[m[1]] = m[2];
  return fields;
};

// Each branch `if (block.chainid == A || block.chainid == B ...) { ... _getX() ... }`: chain id -> function.
const routingOf = (body) => {
  const routes = {};
  const branch = /if\s*\(([^)]*block\.chainid[^{]*)\)\s*\{([^}]*)\}/g;
  for (const m of body.matchAll(branch)) {
    const target = /(_get\w+)\s*\(/.exec(m[2])?.[1];
    for (const id of m[1].matchAll(/block\.chainid\s*==\s*(\d+)/g)) routes[id[1]] = target;
  }
  return routes;
};

const returnOf = (body) => /return\s+([^;]+);/.exec(body)?.[1].trim();

const up = functions(upstream);
const dbg = functions(debug);
const where = (file, fns, name) => `${show(file)}:${fns.get(name)?.line ?? '?'}`;

// -- 1. Every upstream function, compared with the debug copy -------------------------------------------------
let compared = 0;
for (const [name, { body }] of up) {
  const copy = dbg.get(name);
  if (copy === undefined) {
    fail(`${name}: in upstream (${where(upstreamFile, up, name)}), missing from ${show(debugFile)}`);
    continue;
  }
  compared++;
  const upAddresses = addressesOf(body);
  if (Object.keys(upAddresses).length > 0) {
    const dbgAddresses = addressesOf(copy.body);
    for (const field of new Set([...Object.keys(upAddresses), ...Object.keys(dbgAddresses)])) {
      if (upAddresses[field] !== dbgAddresses[field]) {
        fail(`${name}.${field}: debug ${dbgAddresses[field] ?? '(none)'} (${where(debugFile, dbg, name)}), upstream ${upAddresses[field] ?? '(none)'} (${where(upstreamFile, up, name)})`);
      }
    }
  }
  const upRoutes = routingOf(body);
  const dbgRoutes = routingOf(copy.body);
  for (const id of new Set([...Object.keys(upRoutes), ...Object.keys(dbgRoutes)])) {
    if (upRoutes[id] !== dbgRoutes[id]) {
      fail(`${name}: chain ${id} goes to ${dbgRoutes[id] ?? '(nothing)'} in debug (${where(debugFile, dbg, name)}), to ${upRoutes[id] ?? '(nothing)'} upstream (${where(upstreamFile, up, name)})`);
    }
  }
  if (/ProtocolId$/.test(name) && name.startsWith('_') && returnOf(body) !== returnOf(copy.body)) {
    fail(`${name}: debug returns ${returnOf(copy.body)} (${where(debugFile, dbg, name)}), upstream ${returnOf(body)} (${where(upstreamFile, up, name)})`);
  }
}

// -- 2. The table against the registry: chain id from upstream's routing, addresses from the debug copy -------
const chains = JSON.parse(read(chainsFile));
const registry = new Map(); // chain id -> { group, host, contracts }, mainnet and testnet only (ZamaConfig's)
for (const group of ['mainnet', 'testnet']) {
  for (const [host, value] of Object.entries(chains.networks?.[group]?.hosts ?? {})) {
    registry.set(String(value.id), { group, host, contracts: value.contracts });
  }
}
const fieldToRegistry = { ACLAddress: 'acl', CoprocessorAddress: 'fhevmExecutor', KMSVerifierAddress: 'kmsVerifier' };
const routes = routingOf(up.get('getCoprocessorConfig')?.body ?? '');
let registryCompared = 0;
for (const [id, target] of Object.entries(routes)) {
  if (id === '31337') continue; // the local stack: not on any registry
  const entry = registry.get(id);
  if (entry === undefined) {
    fail(`chain ${id} (${target}): in ZamaConfig, absent from the mainnet and testnet groups of ${show(chainsFile)}`);
    continue;
  }
  const addresses = addressesOf(dbg.get(target)?.body ?? '');
  for (const [field, key] of Object.entries(fieldToRegistry)) {
    registryCompared++;
    const expected = entry.contracts?.[key]?.address;
    if (addresses[field]?.toLowerCase() !== expected?.toLowerCase()) {
      fail(`chain ${id} ${field}: debug ${addresses[field] ?? '(none)'} (${where(debugFile, dbg, target)}), registry ${expected ?? '(none)'} (${show(chainsFile)} networks.${entry.group}.hosts.${entry.host}.contracts.${key})`);
    }
  }
}
for (const [id, { group, host }] of registry) {
  if (!(id in routes)) console.log(`ℹ️  ${group}.${host} (chain ${id}) is in the registry, not in upstream ZamaConfig ${floor}`);
}

if (compared === 0 || registryCompared === 0) {
  fail(`nothing compared (${compared} functions, ${registryCompared} registry addresses): the parser no longer reads these files`);
}

if (failures.length > 0) {
  console.log(`❌ ${show(debugFile)} is out of sync:`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log(`✅ ${show(debugFile)} follows upstream ZamaConfig ${floor} (${compared} functions) and the registry (${registryCompared} addresses).`);
