import type { AddressName } from '../internal/constants.ts';
import type { Artifact, HexString, TargetContract } from '../internal/generateTemplates.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import test from 'node:test';
import {
  CODE_KIND,
  ADDRESSES_OUTPUT_PATH as LOCAL_HOST_ADDRESSES_PATH,
  OUTPUT_PATH as LOCAL_HOST_BYTECODE_PATH,
  localHostAddresses,
  AUTHENTIC_CONTRACTS,
  UPGRADE_IMPLEMENTATIONS,
} from '../internal/generateLocalHostBytecode.ts';
import {
  ADDRESS_NAMES,
  CONSTANT_NAMES,
  PACKAGE_ROOT_ABS_PATH,
  PKG_DIR_ABS_PATH,
  ZAMA_LOCAL_CONFIG,
} from '../internal/constants.ts';
import { PATCH_SITES_PATH, patchSiteCounts, TARGET_CONTRACTS, artifactPathFor } from '../internal/generateTemplates.ts';
import { normalizeHex, readJson } from '../internal/utils.ts';
import { derivePlaceholder } from '../internal/generatePlaceholders.ts';
import {
  EXPECTED_POOLED_SITES,
  POOL_REORDER_EXEMPT,
  canPoolReorder,
  classifyAddressSites,
} from '../internal/pooledAddressSites.ts';
import {
  OUTPUT_PATH as COMPUTE_ADDRESSES_PATH,
  computeAddressesScript,
} from '../internal/generateComputeAddressesScript.ts';

type Template = {
  readonly contractName: string;
  readonly sourcePath: string;
  readonly artifactPath: string;
  readonly bytecode: HexString;
  readonly deployedBytecode: HexString;
  readonly addressReferences: Partial<
    Record<
      AddressName,
      {
        placeholder: HexString;
        bytecodeOffsets: number[];
        deployedBytecodeOffsets: number[];
      }
    >
  >;
};

type TemplateAddressReference = NonNullable<Template['addressReferences'][AddressName]>;

const CONFIG_PATH = `${PACKAGE_ROOT_ABS_PATH}/internal/placeholders/addresses.sol`;

/**
 * A second, distinct address set used to prove the templates really are address-parameterised: patch the
 * templates with these, rebuild with these, and the two must agree byte for byte.
 *
 * Derived from ADDRESS_NAMES rather than listed, so a protocol generation that adds or drops a host
 * address needs no edit here. The values only have to be valid, non-zero, distinct, and different from
 * the placeholder markers they replace — nothing depends on which addresses they are.
 *
 * DECIMAL DIGITS ONLY, and that is load-bearing rather than stylistic: these are rendered into Solidity
 * as address literals, and solc rejects any hex literal containing letters unless it carries a valid
 * EIP-55 checksum (error 9429). A digits-only address has no letters to case, so it needs no checksum —
 * which is why the hand-written table this replaced also looked like `0x7011121314…`. Switching to a
 * base-16 counter here fails the build, not the assertion.
 */
const ALTERNATE_ADDRESSES = Object.fromEntries(
  // 70..99 → exactly 40 digits when repeated 20 times. Ample: the largest generation has 10 addresses.
  ADDRESS_NAMES.map((name: AddressName, index: number) => [name, `0x${String(70 + index).repeat(20)}`]),
) as Record<AddressName, HexString>;

function _lowerHex(value: HexString): HexString {
  return `0x${normalizeHex(value, 'hex value')}`;
}

function _readTemplate(contractName: string): Template {
  return readJson<Template>(`${PKG_DIR_ABS_PATH}/templates/${contractName}.json`);
}

function _readArtifact(target: (typeof TARGET_CONTRACTS)[number]): Artifact {
  return readJson<Artifact>(artifactPathFor(target));
}

function _addressesFromTemplate(template: Template): Record<AddressName, HexString> {
  const addresses = {} as Record<AddressName, HexString>;

  for (const name of ADDRESS_NAMES) {
    addresses[name] = _getAddressReference(template, name).placeholder;
  }

  return addresses;
}

function _getAddressReference(template: Template, name: AddressName): TemplateAddressReference {
  const reference = template.addressReferences[name];
  assert.ok(reference, `${template.contractName} template is missing ${name}`);
  return reference;
}

function _patchBytecode(
  template: Template,
  field: 'bytecode' | 'deployedBytecode',
  addresses: Record<AddressName, HexString>,
): HexString {
  const offsetField = field === 'bytecode' ? 'bytecodeOffsets' : 'deployedBytecodeOffsets';
  let hex = normalizeHex(template[field], `${template.contractName}.${field}`);

  for (const name of ADDRESS_NAMES) {
    const reference = _getAddressReference(template, name);
    const placeholder = normalizeHex(reference.placeholder, `${template.contractName}.${name}.placeholder`);
    const replacement = normalizeHex(addresses[name], `${name} replacement`);

    assert.equal(replacement.length, placeholder.length, `${name} replacement must be address-sized`);

    for (const byteOffset of reference[offsetField]) {
      const hexOffset = byteOffset * 2;
      assert.equal(
        hex.slice(hexOffset, hexOffset + placeholder.length),
        placeholder,
        `${template.contractName}.${field} ${name} offset ${byteOffset} does not point to the placeholder`,
      );

      hex = `${hex.slice(0, hexOffset)}${replacement}${hex.slice(hexOffset + placeholder.length)}`;
    }
  }

  return `0x${hex}`;
}

function _addressConfigSource(addresses: Record<AddressName, HexString>): string {
  // Rendered from ADDRESS_NAMES, not one line per address: this used to spell all ten out, so a new host
  // address produced `address(undefined)` in generated Solidity rather than a compile error here.
  const constants = ADDRESS_NAMES.map(
    (name: AddressName) => `address constant ${name} = address(${addresses[name]});`,
  ).join('\n');
  return `// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

${constants}
`;
}

function _run(command: string, args: string[]): void {
  try {
    execFileSync(command, args, {
      cwd: PACKAGE_ROOT_ABS_PATH,
      encoding: 'utf8',
      stdio: 'pipe',
    });
  } catch (error) {
    const failure = error as {
      stdout?: string;
      stderr?: string;
    };
    throw new Error(`${command} ${args.join(' ')} failed\n${failure.stdout ?? ''}${failure.stderr ?? ''}`, {
      cause: error,
    });
  }
}

function _forge(args: string[]): void {
  _run('forge', args);
}

function _restoreConfigAndGeneratedArtifacts(originalConfig: string): void {
  writeFileSync(CONFIG_PATH, originalConfig);
  _forge(['clean']);
  _forge(['build']);
  _run(process.execPath, ['internal/generateTemplates.ts']);
}

void test('patching templates with their original addresses is an identity operation', () => {
  for (const target of TARGET_CONTRACTS) {
    const template = _readTemplate(target.contractName);
    const originalAddresses = _addressesFromTemplate(template);

    assert.equal(_patchBytecode(template, 'bytecode', originalAddresses), _lowerHex(template.bytecode));
    assert.equal(_patchBytecode(template, 'deployedBytecode', originalAddresses), _lowerHex(template.deployedBytecode));
  }
});

void test('patched templates match a Forge build compiled with different config addresses', () => {
  const originalConfig = readFileSync(CONFIG_PATH, 'utf8');

  try {
    writeFileSync(CONFIG_PATH, _addressConfigSource(ALTERNATE_ADDRESSES));
    _forge(['clean']);
    _forge(['build']);

    for (const target of TARGET_CONTRACTS) {
      const template = _readTemplate(target.contractName);
      const artifact = _readArtifact(target);

      assert.equal(
        _patchBytecode(template, 'bytecode', ALTERNATE_ADDRESSES),
        _lowerHex(artifact.bytecode.object),
        `${target.contractName} bytecode should match alternate-address Forge output`,
      );
      assert.equal(
        _patchBytecode(template, 'deployedBytecode', ALTERNATE_ADDRESSES),
        _lowerHex(artifact.deployedBytecode.object),
        `${target.contractName} deployedBytecode should match alternate-address Forge output`,
      );
    }
  } finally {
    _restoreConfigAndGeneratedArtifacts(originalConfig);
  }
});

/**
 * Order-preserving synthetic addresses: the same RELATIVE order as the localhost set the upgrade blobs
 * ship holding, so the compiler lays the contracts out the same way for both.
 *
 * That constraint is not fussiness, it is the property under test. solc sorts a pooled constant table by
 * VALUE, so an address set that inverts two pooled addresses makes it emit the table — and the code that
 * indexes it — differently. Patching cannot reproduce that, and is not meant to: it rewrites values in
 * place, leaving each where its own value was, so the reads still resolve. On `FHEVMExecutor`, which
 * pools ACL and HCULimit, an inverting set makes the patched blob and a fresh compile differ in far more
 * bytes than the addresses themselves. Byte equality is therefore claimable exactly when the
 * ordering is preserved; for every other set the guarantee is behavioural, and
 * `test/forge/LibHostUpgradeCode.t.sol` gets it by deploying the patched implementation and asking it
 * where its siblings are.
 */
const ORDER_PRESERVING_ADDRESSES = ((): Record<AddressName, HexString> => {
  const canonical = localHostAddresses().byName;
  const ascending = [...ADDRESS_NAMES].sort((left: AddressName, right: AddressName) =>
    BigInt(canonical[left]) < BigInt(canonical[right]) ? -1 : 1,
  );
  // 11..20 → two digits each, so twenty repeats is exactly 40 hex digits and the values ascend with the
  // index. Assigning them in canonical order is what preserves the order.
  return Object.fromEntries(
    ascending.map((name: AddressName, index: number) => [name, `0x${String(11 + index).repeat(20)}`]),
  ) as Record<AddressName, HexString>;
})();

/**
 * `NAME_UPGRADE_SITES` from the committed generated file.
 */
function _upgradeSites(source: string, enumMember: string): string {
  const found = new RegExp(`${enumMember.toUpperCase()}_UPGRADE_SITES =\\s*hex"([0-9a-f]*)"`).exec(source);
  assert.ok(found !== null, `${enumMember}_UPGRADE_SITES missing from LocalHostBytecode.sol`);
  return found[1] ?? '';
}

/**
 * The TS twin of `LibHostUpgradeCode.patch`, kept here so the test does not ask the code under test.
 */
function _patchUpgradeBlob(hex: string, sites: string, addresses: Record<AddressName, HexString>): string {
  let patched = hex;
  for (let at = 0; at < sites.length; at += 10) {
    const role = Number.parseInt(sites.slice(at, at + 2), 16);
    const offset = Number.parseInt(sites.slice(at + 2, at + 10), 16);
    const name = ADDRESS_NAMES[role];
    assert.ok(name !== undefined, `patch site names role ${String(role)}, which no address has`);
    const value = normalizeHex(addresses[name], 'address');
    patched = patched.slice(0, offset * 2) + value + patched.slice(offset * 2 + 40);
  }
  return patched;
}

void test('upgrade blobs patched to an address set match a Forge build compiled with it', () => {
  // THE test for the patch tables: not self-consistency, but agreement with an independent compile.
  // Everything else about them — the counts, the readback, the round trip — only proves the table
  // describes its own bytes. This proves those bytes are the ones solc would have produced.
  const originalConfig = readFileSync(CONFIG_PATH, 'utf8');

  try {
    writeFileSync(CONFIG_PATH, _addressConfigSource(ORDER_PRESERVING_ADDRESSES));
    _forge(['clean']);
    _forge(['build']);

    const source = readFileSync(LOCAL_HOST_BYTECODE_PATH, 'utf8');
    const blobs = _declaredBlobs(source);

    for (const target of UPGRADE_IMPLEMENTATIONS) {
      const blob = blobs.get(`${target.enumMember.toUpperCase()}_UPGRADE`);
      assert.ok(blob !== undefined, `${target.contractName} upgrade blob missing`);

      const artifact = readJson<{ readonly bytecode: { readonly object: HexString } }>(
        join(PACKAGE_ROOT_ABS_PATH, 'out', basename(target.sourcePath), `${target.contractName}.json`),
      );

      assert.equal(
        _patchUpgradeBlob(blob.hex, _upgradeSites(source, target.enumMember), ORDER_PRESERVING_ADDRESSES),
        normalizeHex(artifact.bytecode.object, 'bytecode'),
        `${target.contractName}: patching the shipped blob must reproduce a build compiled with those addresses`,
      );
    }
  } finally {
    _restoreConfigAndGeneratedArtifacts(originalConfig);
  }
});

void test('patch-site counts match the committed baseline', () => {
  // A review tripwire (see PATCH_SITES_PATH in internal/generateTemplates.ts). Nothing here knows
  // whether a placeholder *should* be patched — that needs per-contract AST resolution. What this does
  // is refuse to let the numbers move silently: an upstream src/contracts/ sync that changes how an
  // address is used, a solc bump, or a different optimizer setting all surface here.
  const baseline = readJson<Record<string, Record<string, number>>>(PATCH_SITES_PATH);
  const live: Record<string, Record<string, number>> = {};
  for (const target of TARGET_CONTRACTS) {
    live[target.contractName] = patchSiteCounts(_readTemplate(target.contractName).addressReferences);
  }

  const drift: string[] = [];
  for (const contractName of new Set([...Object.keys(baseline), ...Object.keys(live)])) {
    const was = baseline[contractName];
    const now = live[contractName];
    if (was === undefined) {
      drift.push(`${contractName}: new contract, not in the baseline`);
      continue;
    }
    if (now === undefined) {
      drift.push(`${contractName}: in the baseline but no longer generated`);
      continue;
    }
    for (const name of ADDRESS_NAMES) {
      if (was[name] !== now[name]) {
        drift.push(`${contractName}.${name}: baseline ${String(was[name])} -> now ${String(now[name])}`);
      }
    }
  }

  assert.deepEqual(
    drift,
    [],
    `patch sites moved. Review each line: a count falling to 0 for an address the contracts still use ` +
      `means the deploy would bake in a placeholder. Once understood, refresh the baseline at ` +
      `internal/placeholders/patch-sites.json.\n  ${drift.join('\n  ')}`,
  );
});

void test('template patching reproduces a Forge build compiled against a fresh high-entropy config', () => {
  // The load-bearing test for the whole placeholder technique.
  //
  // It proves the equivalence the deploy relies on: patching the recorded offsets in a prebuilt
  // template produces *exactly* the bytecode solc would have emitted had the real addresses been
  // compiled in from the start. If that ever stops holding, every deployed contract is subtly wrong
  // while every other test still passes.
  //
  // Two things make it stronger than the ALTERNATE_ADDRESSES test above:
  //   - the addresses are high-entropy (keccak-derived), not digit runs. Structured values can be
  //     found and patched correctly by luck: they share long byte runs, so an offset that is slightly
  //     wrong may still land on plausible-looking bytes. Random addresses have no such forgiveness.
  //   - the config is written to a dedicated tmp folder and reached by temporarily repointing
  //     remappings.txt, so internal/placeholders/addresses.sol is never modified. The comparison build
  //     also goes to its own --out, leaving the committed artifacts untouched.
  const tmpDir = join(PACKAGE_ROOT_ABS_PATH, 'test', '.tmp-altconfig');
  const tmpOut = join(tmpDir, 'out');
  const remappingsPath = join(PACKAGE_ROOT_ABS_PATH, 'remappings.txt');
  const originalRemappings = readFileSync(remappingsPath, 'utf8');

  const freshAddresses = Object.fromEntries(
    ADDRESS_NAMES.map((name: AddressName) => [name, derivePlaceholder(`altconfig.${name}`)]),
  ) as Record<AddressName, HexString>;

  // Distinct values, or a wrong-offset patch could be masked by a coincidental match.
  assert.equal(new Set(Object.values(freshAddresses)).size, ADDRESS_NAMES.length, 'fresh addresses must be unique');

  try {
    mkdirSync(tmpDir, { recursive: true });
    writeFileSync(join(tmpDir, 'addresses.sol'), _addressConfigSource(freshAddresses));
    writeFileSync(
      remappingsPath,
      originalRemappings.replace(/^fhevm-config-[^=]+=.*$/m, (line: string) => {
        const prefix = line.split('=')[0];
        return `${prefix ?? ''}=test/.tmp-altconfig/`;
      }),
    );

    _forge(['build', '--out', tmpOut]);

    for (const target of TARGET_CONTRACTS) {
      const template = _readTemplate(target.contractName);
      const artifact = readJson<Artifact>(join(tmpOut, basename(target.sourcePath), `${target.contractName}.json`));

      assert.equal(
        _patchBytecode(template, 'bytecode', freshAddresses),
        _lowerHex(artifact.bytecode.object),
        `${target.contractName}: patched template bytecode must equal the fresh-config Forge build`,
      );
      assert.equal(
        _patchBytecode(template, 'deployedBytecode', freshAddresses),
        _lowerHex(artifact.deployedBytecode.object),
        `${target.contractName}: patched template deployedBytecode must equal the fresh-config Forge build`,
      );
    }
  } finally {
    writeFileSync(remappingsPath, originalRemappings);
    rmSync(tmpDir, {
      recursive: true,
      force: true,
    });
  }
});

////////////////////////////////////////////////////////////////////////////////
// pkg/src/generated/LocalHostBytecode.sol
////////////////////////////////////////////////////////////////////////////////

/**
 * Reads the address block the generator writes into the header as `///   NAME = 0x…`.
 */
function _declaredAddresses(source: string): Record<AddressName, HexString> {
  // Partial, not a cast to the full record: the values come from a regex over a generated file, so
  // "every name is present" is exactly what this has to check rather than assume.
  const parsed = new Map<string, HexString>(
    [...source.matchAll(/^\/\/\/\s+([A-Z_]+_ADDRESS) = (0x[0-9a-fA-F]{40})$/gm)].map((match: RegExpExecArray) => [
      match[1] ?? '',
      (match[2] ?? '') as HexString,
    ]),
  );

  const declared = {} as Record<AddressName, HexString>;
  for (const name of ADDRESS_NAMES) {
    const value = parsed.get(name);
    assert.ok(value !== undefined, `${name} missing from the LocalHostBytecode.sol header`);
    declared[name] = value;
  }
  return declared;
}

/**
 * Reads every `bytes constant NAME_(CREATION|RUNTIME)_CODE = hex"…";` declaration.
 */
function _declaredBlobs(source: string): Map<
  string,
  {
    readonly suffix: string;
    readonly hex: HexString;
  }
> {
  const blobs = new Map<
    string,
    {
      readonly suffix: string;
      readonly hex: HexString;
    }
  >();
  for (const match of source.matchAll(/bytes constant ([A-Z0-9_]+)_(CREATION|RUNTIME)_CODE\s*=\s*hex"([0-9a-f]*)";/g)) {
    blobs.set(match[1] ?? '', {
      suffix: match[2] ?? '',
      hex: (match[3] ?? '') as HexString,
    });
  }
  return blobs;
}

void test('LocalHostBytecode.sol declares the ZamaConfig localhost addresses', () => {
  // Rules 15 and 17. The generator asserts this too, but the committed file is what ships: if it were
  // produced with a different mnemonic or start nonce, every ZamaConfig consumer would talk to nothing.
  const declared = _declaredAddresses(readFileSync(LOCAL_HOST_BYTECODE_PATH, 'utf8'));

  assert.equal(declared.ACL_ADDRESS.toLowerCase(), ZAMA_LOCAL_CONFIG.aclAddress.toLowerCase());
  assert.equal(declared.FHEVM_EXECUTOR_ADDRESS.toLowerCase(), ZAMA_LOCAL_CONFIG.fhevmExecutorAddress.toLowerCase());
  assert.equal(declared.KMS_VERIFIER_ADDRESS.toLowerCase(), ZAMA_LOCAL_CONFIG.kmsVerifierAddress.toLowerCase());

  // The whole set, not just the three anchors: a wrong deployer index shifts every address at once.
  const { byName } = localHostAddresses();
  for (const name of ADDRESS_NAMES) {
    assert.equal(declared[name].toLowerCase(), byName[name].toLowerCase(), `${name} in the header`);
  }
});

/**
 * The cheatcode-calling cleartext variants, which LocalHostBytecode.sol carries ALONGSIDE the standard
 * blobs so `ForgeFhevmDeploy.sol` can use them while `DeployLocalStack.s.sol` keeps the plain ones.
 *
 * They have no committed template, and should not: `TARGET_CONTRACTS` drives `pkg/ts/artifacts`, and a
 * contract that reverts outside forge has no business shipping to a TypeScript consumer. So they are
 * checked for what CAN be checked here — present, creation code, and NOT equal to the standard blob,
 * which is what proves the generator read a different artifact instead of silently duplicating one.
 * That they are marker-free is covered by the sweep over every blob at the end of this test.
 */
const FORGE_BLOBS: ReadonlyArray<{
  readonly constantName: string;
  readonly standardOf: string;
}> = [
  {
    constantName: 'CLEARTEXT_FORGE_ARITHMETIC',
    standardOf: 'CLEARTEXT_ARITHMETIC',
  },
  {
    constantName: 'CLEARTEXT_FORGE_FHEVM_EXECUTOR',
    standardOf: 'CLEARTEXT_FHEVM_EXECUTOR',
  },
  {
    constantName: 'CLEARTEXT_FORGE_ACL',
    standardOf: 'CLEARTEXT_ACL',
  },
  {
    constantName: 'CLEARTEXT_FORGE_HCU_LIMIT',
    standardOf: 'CLEARTEXT_HCU_LIMIT',
  },
];

void test('LocalHostBytecode.sol carries the Forge cleartext variants alongside the standard blobs', () => {
  const blobs = _declaredBlobs(readFileSync(LOCAL_HOST_BYTECODE_PATH, 'utf8'));

  for (const { constantName, standardOf } of FORGE_BLOBS) {
    const forgeBlob = blobs.get(constantName);
    const standardBlob = blobs.get(standardOf);

    assert.ok(forgeBlob !== undefined, `${constantName} missing from LocalHostBytecode.sol`);
    assert.ok(standardBlob !== undefined, `${standardOf} missing from LocalHostBytecode.sol`);
    assert.equal(forgeBlob.suffix, 'CREATION', `${constantName} code kind`);
    assert.notEqual(
      forgeBlob.hex,
      standardBlob.hex,
      `${constantName} is identical to ${standardOf} — the generator did not read the Forge artifact`,
    );
  }
});

// The bytecode-layout constraint these three tests defend is explained, with pictures, in
// internal/pooledAddressSites.ts. Read that first; it is the only place the knowledge lives.
void test('address patch sites are inline operands, except the committed pooled ones', () => {
  const measured: Record<string, Partial<Record<AddressName, number>>> = {};

  for (const target of TARGET_CONTRACTS) {
    const template = _readTemplate(target.contractName);
    const field = CODE_KIND[target.contractName] === 'runtime' ? 'deployedBytecode' : 'bytecode';
    const offsetField = field === 'bytecode' ? 'bytecodeOffsets' : 'deployedBytecodeOffsets';
    const hex = normalizeHex(template[field], `${target.contractName}.${field}`);

    for (const name of ADDRESS_NAMES) {
      const { pooled } = classifyAddressSites(hex, _getAddressReference(template, name)[offsetField]);
      if (pooled > 0) (measured[target.contractName] ??= {})[name] = pooled;
    }
  }

  assert.deepEqual(
    measured,
    EXPECTED_POOLED_SITES,
    'the set of POOLED address sites moved. An address stored in the shared constant table instead of\n' +
      'inline is what makes patched bytecode diverge from a direct compile — see\n' +
      'internal/pooledAddressSites.ts. Two or more pooled addresses in ONE contract is the case that\n' +
      'actually breaks; update the table there, and the exemption list with it, once understood.',
  );
});

void test('only the exempted contracts can have their constant table reordered', () => {
  const canReorder = Object.entries(EXPECTED_POOLED_SITES)
    .filter(([, counts]: [string, Readonly<Partial<Record<AddressName, number>>>]) => canPoolReorder(counts))
    .map(([contractName]: [string, Readonly<Partial<Record<AddressName, number>>>]) => contractName)
    .sort();

  assert.deepEqual(
    canReorder,
    Object.keys(POOL_REORDER_EXEMPT).sort(),
    'the exemption list must be EXACTLY the contracts with two or more pooled addresses — derived from\n' +
      'the rule, never hand-extended, so it cannot quietly grow to hide a new divergence.',
  );
});

void test('LocalHostBytecode.sol blobs equal the committed templates patched with those addresses', () => {
  // Ties the two pipelines together. The generated file is compiled against real addresses; the
  // templates are compiled against markers and patched. Test 5 above proves those are equivalent, so
  // these must agree exactly — and if the sources moved without regenerating, they will not.
  //
  // Skips the contracts whose constant table can be reordered by substitution, where byte-identity is
  // not achievable at all; the test below covers those with the strongest property that still holds.
  const source = readFileSync(LOCAL_HOST_BYTECODE_PATH, 'utf8');
  const declared = _declaredAddresses(source);
  const blobs = _declaredBlobs(source);

  assert.equal(
    blobs.size,
    TARGET_CONTRACTS.length + FORGE_BLOBS.length + UPGRADE_IMPLEMENTATIONS.length,
    'one blob per target contract, plus the Forge cleartext variants, plus the upgrade implementations',
  );

  // The upgrade implementations are VENDORED host contracts, deployed only to re-point a remote stack's
  // proxies. They have no committed template, so the loop below cannot reach them and this file is not
  // where they are checked: the generator measures their patch sites in the very bytes it emits and
  // refuses a count the placeholder build disagrees with, and `test/forge/LocalHostUpgradeTables.t.sol`
  // reads every address back out of the emitted bytecode.
  for (const target of UPGRADE_IMPLEMENTATIONS) {
    const blob = blobs.get(`${target.enumMember.toUpperCase()}_UPGRADE`);
    assert.ok(blob !== undefined, `${target.contractName} missing its upgrade blob in LocalHostBytecode.sol`);
    assert.equal(blob.suffix, 'CREATION', `${target.contractName} upgrade blob must be creation code`);
  }

  for (const target of TARGET_CONTRACTS) {
    // CONSTANT_NAMES is total over ContractName, so completeness is a compile-time property here.
    const constantName = CONSTANT_NAMES[target.contractName];
    const blob = blobs.get(constantName);
    assert.ok(blob !== undefined, `${constantName} missing from LocalHostBytecode.sol`);

    const kind = CODE_KIND[target.contractName];
    assert.equal(blob.suffix, kind === 'runtime' ? 'RUNTIME' : 'CREATION', `${target.contractName} code kind`);

    if (POOL_REORDER_EXEMPT[target.contractName] !== undefined) continue;

    const field = kind === 'runtime' ? 'deployedBytecode' : 'bytecode';
    // `hex"…"` literals carry no 0x prefix; _patchBytecode returns one.
    assert.equal(
      `0x${blob.hex}`,
      _patchBytecode(_readTemplate(target.contractName), field, declared),
      `${constantName}_${blob.suffix}_CODE must equal its template patched with the localhost addresses`,
    );
  }

  // A surviving marker would mean the config injection silently failed.
  for (const name of ADDRESS_NAMES) {
    const marker = derivePlaceholder(`fhevm.placeholder.${name}`).slice(2).toLowerCase();
    for (const [constantName, blob] of blobs) {
      assert.ok(!blob.hex.includes(marker), `${constantName} still contains the ${name} placeholder`);
    }
  }
});

void test('an exempted contract carries exactly the same address constants as a direct compile', () => {
  // What survives when byte-identity cannot: the patched artifact must be the same LENGTH and must
  // contain each address exactly as many times as the compiled one. Only the slots the two sit in may
  // differ. That still catches an address dropped, duplicated, or written with the wrong value —
  // everything except the permutation the compiler is entitled to choose.
  const source = readFileSync(LOCAL_HOST_BYTECODE_PATH, 'utf8');
  const declared = _declaredAddresses(source);
  const blobs = _declaredBlobs(source);

  for (const contractName of Object.keys(POOL_REORDER_EXEMPT)) {
    const target = TARGET_CONTRACTS.find((candidate: TargetContract) => candidate.contractName === contractName);
    assert.ok(target, `${contractName} is exempted but is not a target contract`);

    const blob = blobs.get(CONSTANT_NAMES[target.contractName]);
    assert.ok(blob !== undefined, `${contractName} missing from LocalHostBytecode.sol`);

    const field = CODE_KIND[target.contractName] === 'runtime' ? 'deployedBytecode' : 'bytecode';
    const patched = normalizeHex(_patchBytecode(_readTemplate(contractName), field, declared), 'patched');

    assert.equal(blob.hex.length, patched.length, `${contractName}: patched and compiled differ in LENGTH`);

    for (const name of ADDRESS_NAMES) {
      const address = normalizeHex(declared[name], name).toLowerCase();
      assert.equal(
        _occurrences(blob.hex, address),
        _occurrences(patched, address),
        `${contractName}: ${name} appears a different number of times in the patched and compiled code`,
      );
    }
  }
});

/**
 * Non-overlapping occurrences of `needle` in `haystack`.
 */
function _occurrences(haystack: string, needle: string): number {
  let count = 0;
  for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + needle.length)) count++;
  return count;
}

void test('generated interfaces cover every target and share one FheType', () => {
  const interfaceDir = join(PKG_DIR_ABS_PATH, 'forge', 'src', '_internal', 'interfaces');

  for (const target of [...TARGET_CONTRACTS, ...AUTHENTIC_CONTRACTS]) {
    const path = join(interfaceDir, `I${target.contractName}.sol`);
    const source = readFileSync(path, 'utf8');

    assert.match(source, /^\/\/ SPDX-License-Identifier: BSD-3-Clause-Clear\n/, `${path}: SPDX`);
    // ^0.8.24: the payload's own floor, and what the harness pins so test/forge/ForgeFhevmDeploy.t.sol can compile
    // these files. It also accepts every consumer a ^0.8.27 pragma would.
    assert.match(source, /^pragma solidity \^0\.8\.24;$/m, `${path}: pragma`);
    assert.match(source, new RegExp(`interface I${target.contractName} \\{`), `${path}: interface name`);

    // cast emits `type FheType is uint8;` inside each interface, which makes a distinct type per file.
    // The generator rewrites it to the shared enum; if that ever stops firing the types stop unifying.
    assert.doesNotMatch(source, /type FheType is uint8;/, `${path}: local FheType must be rewritten`);
    if (/\bFheType\b/.test(source)) {
      // The PAYLOAD's copy, reached through LibFheType, not the vendored original. pkg/forge/src ships
      // self-contained — generate:forge-shared puts FheType under shared/ — so an interface importing
      // the vendored file would put a SECOND declaration in the same compilation, and two FheType
      // enums do not convert. Every payload-facing test fails loudly when that happens.
      assert.match(source, /import \{FheType\} from "\.\.\/\.\.\/shared\/LibFheType\.sol";/, `${path}: import`);
    }
  }

  assert.equal(
    readdirSync(interfaceDir).filter((name: string) => name.endsWith('.sol')).length,
    TARGET_CONTRACTS.length + AUTHENTIC_CONTRACTS.length,
    'no stale interfaces left behind',
  );
});

/**
 * The two hand-written files in the forge payload, and the reason it needs no forge-std.
 *
 * Both sit directly under `src/`, beside `ForgeFhevmDeploy.sol`, rather than in `_internal/`: that directory
 * is for generated files, and the generator wipes `_internal/interfaces/` on every run. Nothing re-derives
 * either of these, so their shape is checked here.
 */
void test('the vendored forge cheatcode files are hand-written and cover what ForgeFhevmDeploy calls', () => {
  const forgeSrc = join(PKG_DIR_ABS_PATH, 'forge', 'src');
  const iface = readFileSync(join(forgeSrc, 'IForgeVm.sol'), 'utf8');
  const base = readFileSync(join(forgeSrc, 'ForgeVmBase.sol'), 'utf8');

  for (const [label, source] of [
    ['IForgeVm.sol', iface],
    ['ForgeVmBase.sol', base],
  ] as const) {
    assert.match(source, /^\/\/ SPDX-License-Identifier: BSD-3-Clause-Clear\n/, `${label}: SPDX`);
    assert.match(source, /^pragma solidity \^0\.8\.24;$/m, `${label}: pragma`);
    assert.doesNotMatch(source, /AUTOGENERATED/, `${label}: must not claim to be generated`);
  }

  assert.match(iface, /interface IForgeVm \{/, 'IForgeVm.sol: interface');
  assert.doesNotMatch(iface, /abstract contract/, 'IForgeVm.sol: declarations only, the binder moved out');
  assert.match(base, /abstract contract ForgeVmBase \{/, 'ForgeVmBase.sol: binder');
  // Allows extra named imports: the cheatcode address is a file-level constant in IForgeVm.sol so a
  // library can bind it too, and ForgeVmBase pulls it in alongside the interface.
  assert.match(base, /import \{[^}]*\bIForgeVm\b[^}]*\} from "\.\/IForgeVm\.sol";/, 'ForgeVmBase.sol: import');

  // Every cheatcode ForgeFhevmDeploy and the emulation libraries reach for. A missing one is a compile error
  // there, but this names them.
  for (const cheatcode of [
    'getNonce',
    'load',
    'etch',
    'setNonce',
    'prank',
    'startPrank',
    'stopPrank',
    'pauseGasMetering',
    'resumeGasMetering',
    // The fork upgrade's four: three to read a `getVersion()` string apart, and the grant without which a
    // forge-only implementation behind a FORKED proxy is refused its cheatcodes.
    'split',
    'parseUint',
    'toString',
    'allowCheatcodes',
  ]) {
    assert.match(iface, new RegExp(`function ${cheatcode}\\(`), `IForgeVm.sol declares ${cheatcode}`);
  }
});

/**
 * `pkg/forge/src` is the half a consumer imports, and it must stand alone: forge-std is the consumer's
 * dependency to pin, not ours, and a consumer's own `lib/forge-std` wins the remapping anyway. The scripts
 * under `pkg/forge/script/` are run by path rather than imported, so they keep using it.
 */
void test('pkg/forge/src carries no forge-std dependency', () => {
  const root = join(PKG_DIR_ABS_PATH, 'forge', 'src');

  const offenders: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      // An IMPORT, not the word: IForgeVm.sol names forge-std in prose to say what it mirrors.
      else if (entry.name.endsWith('.sol') && /^\s*import\b[^;]*forge-std/m.test(readFileSync(path, 'utf8'))) {
        offenders.push(relative(root, path));
      }
    }
  };
  walk(root);

  assert.deepEqual(offenders, [], 'these files still reference forge-std');
});

void test('LocalHostAddresses.sol agrees with the derivation and with LocalHostBytecode.sol', () => {
  // The two files are halves of one artifact: the bytecode is compiled against these addresses. If they
  // ever disagree, a consumer deploys code that points somewhere the addresses say nothing about.
  const source = readFileSync(LOCAL_HOST_ADDRESSES_PATH, 'utf8');
  const { deployer, byName, nonceSequence } = localHostAddresses();

  assert.match(source, new RegExp(`address constant DEPLOYER_ADDRESS = ${deployer};`), 'deployer constant');
  assert.match(source, /uint64 constant DEPLOYER_START_NONCE = 0;/, 'start nonce');
  assert.match(source, /uint32 constant DEPLOYER_ADDRESS_INDEX = \d+;/, 'deployer index');
  // `forge fmt` wraps the value onto its own line, hence the \s* rather than a single space.
  assert.match(source, /string constant MNEMONIC =\s*"(?:[a-z]+ ){11,}[a-z]+";/, 'mnemonic');

  for (const name of ADDRESS_NAMES) {
    assert.match(source, new RegExp(`address constant ${name} = ${byName[name]};`), `${name} constant`);
  }

  // Every nonce of the sequence is documented, and each named row carries that address.
  nonceSequence.forEach((address: string, nonce: number) => {
    assert.ok(source.includes(address), `nonce ${String(nonce)} address ${address} missing from the order table`);
  });
  for (const name of ADDRESS_NAMES) {
    assert.match(source, new RegExp(`nonce\\s+\\d+\\s+${byName[name]}\\s+${name}`), `${name} in the order table`);
  }

  // Same address set as the bytecode file's header — the halves must not drift apart.
  const fromBytecode = _declaredAddresses(readFileSync(LOCAL_HOST_BYTECODE_PATH, 'utf8'));
  for (const name of ADDRESS_NAMES) {
    assert.equal(fromBytecode[name].toLowerCase(), byName[name].toLowerCase(), `${name} across the two files`);
  }
});

void test('ComputeAddresses.s.sol matches its template rendered with the current nonce offsets', () => {
  // The forge deploy script is the third copy of the deploy layout, and the only one Solidity cannot
  // derive — so it is generated. A stale committed copy would compute addresses from the OLD offsets
  // while the templates and pkg/forge bytecode use the new ones, and the mismatch would only surface as
  // a deploy landing somewhere nothing was compiled for.
  assert.equal(
    readFileSync(COMPUTE_ADDRESSES_PATH, 'utf8'),
    computeAddressesScript(),
    `${basename(COMPUTE_ADDRESSES_PATH)} is stale — run \`npm run generate:compute-addresses\``,
  );
});

/**
 * `DEFAULT_MAY_CHANGE`'s version exemptions are exactly the proxies `updateV13ToV14` re-points, minus the
 * ones it CREATES.
 *
 * The list in `pkg/ts/verify.ts` is a copy of a decision made in `pkg/ts/upgrade.ts`, and a copy nothing
 * compares is the failure mode this repository keeps finding. Deriving it instead is not possible without
 * restructuring `upgrade.ts` — its target table carries a template, an ABI and an initializer per entry, so
 * it cannot be generated from names — so the copy stays and this checks it.
 *
 * Created proxies are excluded for a reason worth keeping straight: before the upgrade they do not exist,
 * so they produce no reading to compare. They are NEW, not changed, and exempting them would mean claiming
 * a reading moved when there was never a first one. The `<vN-1>` → `<vN>` upgrade creates none, so the set is
 * empty here.
 */
void test('verify DEFAULT_MAY_CHANGE matches the proxies updateV13ToV14 re-points', () => {
  const upgradeSrc = readFileSync(join(PACKAGE_ROOT_ABS_PATH, 'pkg', 'ts', 'upgrade.ts'), 'utf8');
  const verifySrc = readFileSync(join(PACKAGE_ROOT_ABS_PATH, 'pkg', 'ts', 'verify.ts'), 'utf8');

  const repointed = [...upgradeSrc.matchAll(/^\s+contractName: '([A-Za-z]+)',$/gm)].map(
    (m: RegExpExecArray) => m[1] ?? '',
  );
  assert.ok(repointed.length >= 5, `parsed only ${repointed.length} upgrade targets — the parser is broken`);

  // The proxies the upgrade CREATES rather than re-points. Named here rather than inferred, because the
  // distinction is the whole point of the check and inferring it would just move the assumption.
  const created = new Set<string>([]);

  const block = verifySrc.slice(verifySrc.indexOf('DEFAULT_MAY_CHANGE'));
  const exempted = [...block.slice(0, block.indexOf('];')).matchAll(/'([A-Za-z]+)\.getVersion'/g)].map(
    (m: RegExpExecArray) => m[1] ?? '',
  );
  assert.ok(exempted.length > 0, 'parsed no getVersion exemptions out of DEFAULT_MAY_CHANGE');

  assert.deepEqual(
    [...exempted].sort(),
    repointed.filter((name: string) => !created.has(name)).sort(),
    'DEFAULT_MAY_CHANGE and upgrade.ts disagree about which proxies get re-pointed.\n' +
      'A proxy re-pointed without being exempted makes verify fail on a correct upgrade; one exempted\n' +
      'without being re-pointed makes verify fail its own "exemptions were used" check.',
  );
});
