// Renders sdk/cleartext-config.json — the source of truth for the cleartext stack's shared values —
// into every file generated FROM it. Three faces:
//
//   common-vendored/src/cleartext-config-<gen>.ts              one COMPLETE TypeScript face per generation:
//                                                              every constant that generation has a field
//                                                              for. `sync-vendored` copies it into that
//                                                              generation's pkg/ts as the stable name
//                                                              `cleartext-config.ts` (a published package
//                                                              cannot import the private helper); internal/
//                                                              imports it from @fhevm/sdk-vendored-dev by
//                                                              its generation name.
//   <gen>/pkg/src/cleartext/shared/LibFhevmCleartextConfig.sol   written PER GENERATION, directly — a .sol
//                                                              in common-vendored would make it a
//                                                              Solidity-owning package with no forge.
//                                                              It sits in the payload's Foundry half
//                                                              because it is the payload's own config,
//                                                              readable by a consumer and by the
//                                                              create2-deploy scripts alike.
//   <gen>/scripts/cleartext-config.sh                          per generation likewise; sourced by the
//                                                              launchers, never executed.
//
// The generations come from the JSON's own `appliesTo.generations`, so adding one extends the fan-out.
//
// Scoping. A constant without `generations` reaches every generation — the historical meaning, and still
// the common case. One with `generations: ["<vN>"]` reaches `<vN>`'s three faces and no other generation's.
// Every face is complete for its generation, so the same shared constant appears in each generation's
// TypeScript face: generated duplication from one JSON, not a fork. Declaration order is preserved.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isGenerationName } from './generation-names.ts';

export type GeneratedCleartextConfigStatus = {
  readonly path: string;
  readonly status: 'identical' | 'missing' | 'different';
};

export type GenerateCleartextConfigOptions = {
  readonly workspaceRoot: string;
  readonly check: boolean;
};

export type RenderedOutput = {
  readonly path: string;
  readonly content: string;
};

type ConstantEntry = {
  readonly value?: string;
  readonly alias?: string;
  readonly ts: 'bigint' | 'number' | 'string';
  readonly tsEmit?: 'bigint';
  readonly solidity: string;
  /** One line, emitted above the constant in the Solidity face. The long-form `note` stays in the JSON. */
  readonly summary: string;
  readonly formula?: string;
  /** Generations whose faces carry this constant. Absent means every one in `appliesTo.generations`. */
  readonly generations?: readonly string[];
};

type LocalhostBlock = {
  readonly MNEMONIC: { readonly value: string };
  readonly DEPLOYER_ADDRESS_INDEX: { readonly value: string };
  readonly DEPLOYER_ADDRESS: { readonly value: string };
  readonly DEPLOYER_START_NONCE: { readonly value: string };
  readonly zamaConfigLocal: Readonly<Record<string, string>>;
  /** Read by the doc face only: the chain of the local stack, and the deploy addresses of each version. */
  readonly chainId?: { readonly value: string };
  readonly generations?: Readonly<Record<string, LocalhostGeneration>>;
};

type NonceEntry = {
  readonly nonce: number;
  readonly address: string;
  readonly role: string;
};

type LocalhostGeneration = {
  readonly nonces?: {
    readonly primary?: readonly NonceEntry[];
    readonly secondary?: readonly NonceEntry[];
  };
};

type CleartextConfig = {
  readonly constants: ReadonlyMap<string, ConstantEntry>;
  readonly localhost: LocalhostBlock;
  readonly generations: readonly string[];
};

/** The central file, workspace-relative — also how violations that point at it are keyed. */
export const CLEARTEXT_CONFIG_FILE = 'cleartext-config.json';
const CONFIG_FILE = CLEARTEXT_CONFIG_FILE;

/** The generation family the per-generation faces are written into: `host-contracts-cleartext/<gen>/…`. */
export const CLEARTEXT_CONFIG_FAMILY = 'host-contracts-cleartext';

/**
 * The `appliesTo.generations` list, for the check that compares it with npm-manifest.json#generations.
 */
export function cleartextConfigGenerations(workspaceRoot: string): readonly string[] {
  return _loadCleartextConfig(join(workspaceRoot, CONFIG_FILE)).generations;
}

export function generateCleartextConfig(
  options: GenerateCleartextConfigOptions,
): readonly GeneratedCleartextConfigStatus[] {
  const outputs = renderCleartextConfigFaces(options.workspaceRoot);
  if (options.check) return outputs.map(_compareOutput);

  for (const output of outputs) {
    mkdirSync(dirname(output.path), { recursive: true });
    writeFileSync(output.path, output.content);
  }
  return outputs.map((output: RenderedOutput) => ({
    path: output.path,
    status: 'identical' as const,
  }));
}

export function renderCleartextConfigFaces(workspaceRoot: string): readonly RenderedOutput[] {
  const config = _loadCleartextConfig(join(workspaceRoot, CONFIG_FILE));
  const generation = (gen: string, ...segments: readonly string[]): string =>
    join(workspaceRoot, CLEARTEXT_CONFIG_FAMILY, gen, ...segments);

  const faces = config.generations.flatMap((gen: string) => {
    const visible = _visibleConstants(config.constants, gen);
    return [
      {
        path: join(workspaceRoot, ...tsFacePath(gen)),
        content: _renderTsFace(gen, visible),
      },
      {
        path: generation(gen, 'pkg', 'src', 'cleartext', 'shared', 'LibFhevmCleartextConfig.sol'),
        content: _renderSolFace(visible),
      },
      {
        path: generation(gen, 'scripts', 'cleartext-config.sh'),
        content: _renderShFace(visible, config.localhost),
      },
    ];
  });
  return [...faces, ..._renderDocFaces(workspaceRoot, config)];
}

/**
 * `common-vendored/src/cleartext-config-<gen>.ts`, exported so a consumer can name the file it is synced from.
 */
export function tsFacePath(gen: string): readonly string[] {
  return ['common-vendored', 'src', `cleartext-config-${gen}.ts`];
}

/**
 * A generation's faces: everything unscoped, plus what is scoped to it, in declaration order.
 */
function _visibleConstants(
  constants: ReadonlyMap<string, ConstantEntry>,
  gen: string,
): ReadonlyMap<string, ConstantEntry> {
  return new Map(
    [...constants].filter(
      ([, e]: [string, ConstantEntry]) => e.generations === undefined || e.generations.includes(gen),
    ),
  );
}

function _compareOutput(output: RenderedOutput): GeneratedCleartextConfigStatus {
  if (!existsSync(output.path))
    return {
      path: output.path,
      status: 'missing',
    };
  const status = readFileSync(output.path, 'utf8') === output.content ? 'identical' : 'different';
  return {
    path: output.path,
    status,
  };
}

function _loadCleartextConfig(configFile: string): CleartextConfig {
  if (!existsSync(configFile)) throw new Error(`${configFile} not found — it is the cleartext source of truth.`);
  const parsed = JSON.parse(readFileSync(configFile, 'utf8')) as {
    appliesTo?: { generations?: readonly string[] };
    constants?: Record<string, ConstantEntry>;
    localhost?: LocalhostBlock;
  };
  // Object key order is declaration order; the faces preserve it, so aliases follow what they alias.
  const generations = parsed.appliesTo?.generations ?? [];
  if (generations.length === 0) throw new Error(`${configFile} declares no "appliesTo.generations".`);
  for (const gen of generations) {
    if (!isGenerationName(gen)) {
      throw new Error(`appliesTo.generations: '${gen}' is not a generation key like 'v13' or 'v1.0'`);
    }
  }

  const constants = new Map(Object.entries(parsed.constants ?? {}));
  if (constants.size === 0) throw new Error(`${configFile} declares no "constants" — refusing to emit an empty face.`);
  for (const [name, entry] of constants)
    _validateEntry({
      name,
      entry,
      declared: constants,
      generations,
    });

  return {
    constants,
    localhost: _validateLocalhost(configFile, parsed.localhost),
    generations,
  };
}

type ValidateEntryParameters = {
  readonly name: string;
  readonly entry: ConstantEntry;
  readonly declared: ReadonlyMap<string, ConstantEntry>;
  readonly generations: readonly string[];
};

function _validateEntry(params: ValidateEntryParameters): void {
  const { name, entry, declared, generations } = params;

  if (!/^[A-Z][A-Z0-9_]*$/.test(name)) throw new Error(`${name}: not a CONSTANT_CASE identifier`);
  if ((entry.value === undefined) === (entry.alias === undefined)) {
    throw new Error(`${name}: exactly one of "value" or "alias" must be present`);
  }
  if (entry.generations !== undefined) {
    if (entry.generations.length === 0)
      throw new Error(`${name}: "generations" is empty — omit it to mean every generation`);
    if (new Set(entry.generations).size !== entry.generations.length) {
      throw new Error(`${name}: "generations" repeats a generation`);
    }
    for (const gen of entry.generations) {
      if (!generations.includes(gen)) {
        throw new Error(
          `${name}: scoped to '${gen}', which appliesTo.generations does not list (${generations.join(', ')})`,
        );
      }
    }
  }
  if (entry.alias !== undefined) {
    const target = declared.get(entry.alias);
    if (target === undefined) throw new Error(`${name}: aliases ${entry.alias}, which is not declared`);
    // Every face emits the alias as a bare reference to the target's NAME, so the target has to be in every
    // face the alias lands in: an alias may be scoped more narrowly than its target, never more widely.
    if (!_coversScope(target, entry)) {
      throw new Error(
        `${name}: aliases ${entry.alias}, which is not declared everywhere ${name} is (${_describeScope(entry)} vs ` +
          `${_describeScope(target)}); a target's "generations" must include every generation of its alias`,
      );
    }
  }
  if (!['bigint', 'number', 'string'].includes(entry.ts)) throw new Error(`${name}: unknown "ts" type ${entry.ts}`);
  if (entry.tsEmit !== undefined && ((entry.tsEmit as string) !== 'bigint' || entry.ts === 'string')) {
    throw new Error(`${name}: "tsEmit" may only widen a numeric "ts" to bigint`);
  }
  if (entry.value !== undefined && entry.ts !== 'string' && !/^\d+$/.test(entry.value)) {
    throw new Error(`${name}: numeric value must be decimal digits, got ${entry.value}`);
  }
  if (!/^(string|address|bytes32|u?int\d*|bool)$/.test(entry.solidity)) {
    throw new Error(`${name}: unknown "solidity" type ${entry.solidity}`);
  }
}

/**
 * Whether `target` is visible in every generation `entry` is: unscoped covers all, scoped covers a subset.
 */
function _coversScope(target: ConstantEntry, entry: ConstantEntry): boolean {
  if (target.generations === undefined) return true;
  if (entry.generations === undefined) return false;
  return entry.generations.every((gen: string) => target.generations?.includes(gen) === true);
}

function _describeScope(entry: ConstantEntry): string {
  return entry.generations === undefined ? 'every generation' : `generations [${entry.generations.join(', ')}]`;
}

const ZAMA_LOCAL_FIELDS = ['ACLAddress', 'CoprocessorAddress', 'KMSVerifierAddress'] as const;

function _validateLocalhost(configFile: string, localhost: LocalhostBlock | undefined): LocalhostBlock {
  if (localhost === undefined) throw new Error(`${configFile} declares no "localhost" block.`);
  for (const key of ['MNEMONIC', 'DEPLOYER_ADDRESS_INDEX', 'DEPLOYER_ADDRESS', 'DEPLOYER_START_NONCE'] as const) {
    if (typeof (localhost[key] as { value?: unknown } | undefined)?.value !== 'string')
      throw new Error(`localhost.${key}: missing "value"`);
  }
  for (const field of ZAMA_LOCAL_FIELDS) {
    if (typeof localhost.zamaConfigLocal[field] !== 'string') {
      throw new Error(`localhost.zamaConfigLocal.${field}: missing`);
    }
  }
  return localhost;
}

////////////////////////////////////////////////////////////////////////////////
// TypeScript face
////////////////////////////////////////////////////////////////////////////////

function _renderTsFace(gen: string, constants: ReadonlyMap<string, ConstantEntry>): string {
  const entries = [...constants].map(([name, entry]: [string, ConstantEntry]) => _renderTsEntry(name, entry));
  return `${_tsFaceHeader(gen)}\n${entries.join('\n\n')}\n`;
}

function _renderTsEntry(name: string, entry: ConstantEntry): string {
  const comment = entry.formula === undefined ? '' : `// ${entry.formula}\n`;
  return `${comment}export const ${name} = ${_tsLiteral(entry)};`;
}

function _tsLiteral(entry: ConstantEntry): string {
  if (entry.alias !== undefined) return entry.alias;
  const value = entry.value ?? '';
  if (entry.ts === 'string') return _quote(value);
  return (entry.tsEmit ?? entry.ts) === 'bigint' ? `${value}n` : value;
}

/**
 * Prettier's rule: single quotes unless the value contains one (the HD paths do). No value holds both.
 */
function _quote(value: string): string {
  if (value.includes("'") && value.includes('"')) throw new Error(`cannot quote a value holding both quote kinds`);
  return value.includes("'") ? `"${value}"` : `'${value}'`;
}

/**
 * Two lines, then a blank one. The second names the generation on purpose: `sync vendored` copies this
 * file into the generation's pkg/ts under the stable name `cleartext-config.ts`, and an unscoped JSON
 * gives every generation the same constants, so without this line two generations' copies would be
 * byte-identical and a copy could not be traced back to the generation that owns it.
 */
function _tsFaceHeader(gen: string): string {
  return `// AUTO-GENERATED by \`fhevm-npm generate cleartext-config\` from sdk/cleartext-config.json — DO NOT EDIT.
// The ${gen} TypeScript face.
`;
}

////////////////////////////////////////////////////////////////////////////////
// Solidity face
////////////////////////////////////////////////////////////////////////////////

function _renderSolFace(constants: ReadonlyMap<string, ConstantEntry>): string {
  const entries = [...constants].map(([name, entry]: [string, ConstantEntry]) => _renderSolEntry(name, entry));
  return `${SOL_FACE_HEADER}library LibFhevmCleartextConfig {\n${entries.join('\n\n')}\n}\n`;
}

function _renderSolEntry(name: string, entry: ConstantEntry): string {
  // The one-line `summary` from the JSON, then the derivation where the JSON records one. The long-form
  // `note` is deliberately NOT emitted: it belongs in the JSON, once, where it is edited.
  const summary = `    /// ${entry.summary}\n`;
  const formula = entry.formula === undefined ? '' : `    // ${entry.formula}\n`;
  return `${summary}${formula}    ${entry.solidity} internal constant ${name} = ${_solLiteral(entry)};`;
}

function _solLiteral(entry: ConstantEntry): string {
  if (entry.alias !== undefined) return entry.alias;
  const value = entry.value ?? '';
  // An address is a bare (checksummed) literal; everything non-numeric is a double-quoted string.
  if (entry.solidity === 'address') return value;
  if (/^u?int\d*$/.test(entry.solidity)) return value;
  if (value.includes('"')) throw new Error(`cannot emit a Solidity string holding a double quote`);
  return `"${value}"`;
}

const SOL_FACE_HEADER = `// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

/**
 * @title  LibFhevmCleartextConfig
 * @notice AUTO-GENERATED by \`fhevm-npm generate cleartext-config\` from cleartext-config.json — DO NOT
 *         EDIT. That JSON is where these values are decided, and where the long-form note on each one
 *         lives; regenerate with \`make generate\` after editing it.
 */
`;

////////////////////////////////////////////////////////////////////////////////
// Shell face
////////////////////////////////////////////////////////////////////////////////

function _renderShFace(visible: ReadonlyMap<string, ConstantEntry>, l: LocalhostBlock): string {
  const constants = [...visible]
    .map(([name, entry]: [string, ConstantEntry]) => _renderShEntry(name, entry))
    .join('\n');
  return `${SH_FACE_HEADER}
${constants}

# The localhost deploy recipe. MNEMONIC is the DEPLOY mnemonic — NOT FHEVM_MNEMONIC, which derives the
# KMS and coprocessor signer pools. Two different strings with two different jobs: swap them and the
# stack's addresses look right while its signatures never verify.
MNEMONIC=${_shQuote(l.MNEMONIC.value)}
DEPLOYER_ADDRESS_INDEX=${_shQuote(l.DEPLOYER_ADDRESS_INDEX.value)}
DEPLOYER_ADDRESS=${_shQuote(l.DEPLOYER_ADDRESS.value)}
DEPLOYER_START_NONCE=${_shQuote(l.DEPLOYER_START_NONCE.value)}

# The three addresses ZamaConfig._getLocalConfig() compiles into consumer bytecode, under the names the
# launchers use. Note ZAMA_LOCAL_COPROCESSOR (ZamaConfig's CoprocessorAddress) IS the FHEVMExecutor.
ZAMA_LOCAL_ACL=${_shQuote(l.zamaConfigLocal.ACLAddress ?? '')}
ZAMA_LOCAL_COPROCESSOR=${_shQuote(l.zamaConfigLocal.CoprocessorAddress ?? '')}
ZAMA_LOCAL_KMS_VERIFIER=${_shQuote(l.zamaConfigLocal.KMSVerifierAddress ?? '')}
`;
}

function _renderShEntry(name: string, entry: ConstantEntry): string {
  const comment = entry.formula === undefined ? '' : `# ${entry.formula}\n`;
  const literal = entry.alias !== undefined ? `"$${entry.alias}"` : _shQuote(entry.value ?? '');
  return `${comment}${name}=${literal}`;
}

/**
 * Everything is double-quoted (the HD paths hold single quotes), so nothing the shell expands may appear.
 */
function _shQuote(value: string): string {
  if (/["$\\`]/.test(value)) throw new Error(`cannot emit a shell value holding ", $, \\ or a backtick`);
  return `"${value}"`;
}

const SH_FACE_HEADER = `#!/usr/bin/env bash
# AUTO-GENERATED by \`fhevm-npm generate cleartext-config\` from sdk/cleartext-config.json — DO NOT EDIT.
#
# Sourced, never executed: the shell face of the cleartext stack's source of truth. Every \`constants\`
# entry verbatim, then the localhost deploy recipe and the ZamaConfig trio under the names the launchers
# use. Values are baked in and CHECKED IN, so a script works from a checkout of one generation alone,
# with no jq and no reach above the package. Regenerate with \`make generate\` after editing the JSON.
# shellcheck disable=SC2034  # consumed by the scripts that source this file
`;

////////////////////////////////////////////////////////////////////////////////
// Doc face
////////////////////////////////////////////////////////////////////////////////

/** The products whose doc has a page of the cleartext values (NR-99), each written in its docs folder. */
const DOC_FACE_PRODUCTS = ['foundry/forge-fhevm-std', 'hardhat/v3/plugin'] as const;
type DocFaceProduct = (typeof DOC_FACE_PRODUCTS)[number];

/** The page of a product, relative to its folder. */
export const CLEARTEXT_DOC_PAGE = ['docs', 'reference', 'cleartext-constants.md'] as const;

/**
 * One page per product that has a docs folder: the values of the current generation, the newest of
 * `appliesTo.generations`, which is the generation both products run on. A product with no docs folder has
 * no page, as R-09 makes the folder optional.
 */
function _renderDocFaces(workspaceRoot: string, config: CleartextConfig): readonly RenderedOutput[] {
  const current = [...config.generations].sort(
    (a: string, b: string) => Number.parseInt(a.slice(1), 10) - Number.parseInt(b.slice(1), 10),
  )[config.generations.length - 1];
  if (current === undefined) return [];
  return DOC_FACE_PRODUCTS.filter((folder: DocFaceProduct) => existsSync(join(workspaceRoot, folder, 'docs'))).map(
    (folder: DocFaceProduct) => {
      const manifest = JSON.parse(readFileSync(join(workspaceRoot, folder, 'pkg', 'package.json'), 'utf8')) as {
        readonly name: string;
      };
      return {
        path: join(workspaceRoot, folder, ...CLEARTEXT_DOC_PAGE),
        content: _renderDocFace({
          product: manifest.name,
          gen: current,
          visible: _visibleConstants(config.constants, current),
          l: config.localhost,
        }),
      };
    },
  );
}

type RenderDocFaceParameters = {
  readonly product: string;
  readonly gen: string;
  readonly visible: ReadonlyMap<string, ConstantEntry>;
  readonly l: LocalhostBlock;
};

function _renderDocFace(params: RenderDocFaceParameters): string {
  const { product, gen, visible, l } = params;

  const minor = `0.${gen.slice(1)}.`;
  const version = Object.keys(l.generations ?? {}).find((key: string) => key.startsWith(minor));
  const deployed = version === undefined ? undefined : l.generations?.[version]?.nonces;
  if (l.chainId === undefined || deployed === undefined) {
    throw new Error(`localhost: the doc page needs "chainId" and "generations" with a ${minor}x entry`);
  }
  const code = (value: string): string => `\`${value}\``;
  const row = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`;
  const contracts = [...(deployed.primary ?? []), ...(deployed.secondary ?? [])].map((entry: NonceEntry) =>
    row([code(entry.role), code(entry.address), String(entry.nonce)]),
  );
  const zama = Object.entries(l.zamaConfigLocal)
    .filter(([name]: [string, string]) => !name.startsWith('_'))
    .map(([name, address]: [string, string]) => row([code(name), code(address)]));
  const constants = [...visible].map(([name, entry]: [string, ConstantEntry]) => {
    const value = entry.alias === undefined ? code(entry.value ?? '') : `Same as ${code(entry.alias)}`;
    const formula = entry.formula === undefined ? '' : ` Derived as ${code(entry.formula)}.`;
    return row([code(name), value, `${entry.summary}${formula}`]);
  });
  const derivation = (l.DEPLOYER_ADDRESS as { readonly derivation?: string }).derivation;
  const deployer = [
    row([
      code('MNEMONIC'),
      code(l.MNEMONIC.value),
      'The mnemonic of the deployer wallet. The signers use `FHEVM_MNEMONIC` instead.',
    ]),
    row([
      code('DEPLOYER_ADDRESS_INDEX'),
      code(l.DEPLOYER_ADDRESS_INDEX.value),
      'The index of the deployer account in `MNEMONIC`.',
    ]),
    row([
      code('DEPLOYER_ADDRESS'),
      code(l.DEPLOYER_ADDRESS.value),
      derivation === undefined ? 'The deployer account.' : `The deployer account: ${derivation}.`,
    ]),
    row([code('DEPLOYER_START_NONCE'), code(l.DEPLOYER_START_NONCE.value), 'The nonce of the first deployment.']),
  ];

  return `# Cleartext constants

<!-- Generated by \`fhevm-npm generate cleartext-config\` from cleartext-config.json. Never edit this page: edit
the JSON, then run \`make generate\`. -->

The fixed values of the local cleartext stack that ${code(product)} runs tests on: the chain, the addresses of the
contracts, the deployer, and the parameters of the protocol. Every local run uses the same values. The values below
are those of the FHEVM ${version} contracts.

## Chain

| Name | Value |
| --- | --- |
${row(['Chain ID', code(l.chainId.value)])}

## Contract addresses

The deployer deploys each contract at a fixed nonce, so each contract has the same address in every local run.

| Name | Address | Deployer nonce |
| --- | --- | --- |
${contracts.join('\n')}

\`ZamaConfig\` returns these three addresses on chain ${l.chainId.value}. \`CoprocessorAddress\` is the address of
the \`FHEVMExecutor\` contract.

| Name | Address |
| --- | --- |
${zama.join('\n')}

## Deployer

| Name | Value | Description |
| --- | --- | --- |
${deployer.join('\n')}

## Protocol constants

| Name | Value | Description |
| --- | --- | --- |
${constants.join('\n')}
`;
}
