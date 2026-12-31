// `sdk/cleartext-config.json` is the source of truth for the cleartext stack's shared values;
// `pkg/ts/cleartext-config.ts` (generated from the JSON, synced from common-vendored/src) and
// `pkg/src/cleartext/shared/LibFhevmCleartextConfig.sol` (generated directly) are faces of it — same names,
// same order, equal values. A face is only safe because it is CHECKED — generated or not, this file is
// what proves the committed copies match the JSON and the JSON matches its own formulas.
//
// Four things are checked, and the last two could not exist before the JSON did:
//
//   1. the TypeScript face agrees with the JSON, name for name and value for value;
//   2. the Solidity face agrees with the JSON likewise;
//   3. every value that carries a `formula` is RECOMPUTED by evaluating that formula;
//   4. every entry carries a `note`.
//
// (3) matters more than it looks. Three of these values are keccak-derived, and a hex string is
// unverifiable by reading: a mistyped digit looks exactly like a correct one, survives review, and then
// every copy of it agrees with every other. Evaluating is the only way a wrong one is ever noticed.
//
// Both faces are read as TEXT rather than imported. Importing the TypeScript would give real values but
// leave the Solidity to parse anyway, and — more to the point — an import can only see the names it was
// written to look for, so a NAME that drifted would be invisible.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import test from 'node:test';
import { HDNodeWallet, getAddress, getCreateAddress, keccak256, toUtf8Bytes } from 'ethers';
import { fhevmConfigRemappingPrefix } from '../internal/configRemapping.ts';
import { PACKAGE_ROOT_ABS_PATH, ZAMA_LOCAL_CONFIG } from '../internal/constants.ts';

/**
 * The JSON sits ABOVE every generation, at the `sdk/` root — it is shared by `<vN-1>` and `<vN>`, so it cannot
 * live inside either. A generation extracted on its own therefore cannot run this test, and that is the
 * correct outcome rather than a gap to paper over: without the source of truth there is nothing to check
 * the faces against, and a test that quietly passed in that case would be worse than one that fails.
 */
const JSON_PATH = join(PACKAGE_ROOT_ABS_PATH, '..', '..', 'cleartext-config.json');
const TS_PATH = join(PACKAGE_ROOT_ABS_PATH, 'pkg', 'ts', 'cleartext-config.ts');
const SOL_PATH = join(PACKAGE_ROOT_ABS_PATH, 'pkg', 'src', 'cleartext', 'shared', 'LibFhevmCleartextConfig.sol');
const LOCAL_HOST_ADDRESSES_PATH = join(
  PACKAGE_ROOT_ABS_PATH,
  'pkg',
  'forge',
  'src',
  '_internal',
  'LocalHostAddresses.sol',
);
/**
 * This package's generation key, `v<N>` — the directory name, which is also its npm-manifest.json key and
 * the value a constant's `generations` list names.
 */
const GENERATION = basename(PACKAGE_ROOT_ABS_PATH);

/**
 * Which generation's `localhost` table this package is.
 *
 * Taken from the config remapping prefix — `fhevm-config-<major>.<minor>.0/` — rather than from a constant
 * added for this test. That prefix already moves with the protocol minor and is already load-bearing, so it
 * cannot be stale while the package builds; a second declaration of "which generation am I" could be.
 *
 * Reading the SIBLING generation's table would be the stronger check, but this test deliberately does not:
 * a generation must be checkable from its own checkout, and `../<vN-1>` may not be there.
 */
function _generationKey(): string {
  const m = /^fhevm-config-(\d+\.\d+\.\d+)\/$/.exec(fhevmConfigRemappingPrefix());
  assert.ok(m, `cannot read a generation out of ${fhevmConfigRemappingPrefix()}`);
  return m[1] ?? '';
}

type Entry = {
  readonly value?: string;
  readonly alias?: string;
  readonly ts: 'bigint' | 'number' | 'string';
  readonly solidity: string;
  readonly formula?: string;
  readonly note?: string;
  /** Generations whose faces carry the constant. Absent means every one of them. */
  readonly generations?: string[];
};

/**
 * Every constant the shared JSON declares, scoped or not; read through `_filterTruth`.
 */
function _readSourceOfTruth(): Map<string, Entry> {
  const parsed = JSON.parse(readFileSync(JSON_PATH, 'utf8')) as { constants: Record<string, Entry> };
  // Object key order is declaration order and the faces rely on it, so a Map (which preserves insertion
  // order) rather than a plain lookup.
  return new Map(Object.entries(parsed.constants));
}

function _filterTruth(keep: (e: Entry) => boolean): Map<string, Entry> {
  return new Map([..._readSourceOfTruth()].filter(([, e]: [string, Entry]) => keep(e)));
}

/**
 * Unscoped plus scoped-to-us, in declaration order: what every one of this generation's faces carries. A
 * constant another generation scopes to itself is not this one's to declare, and the faces omit it.
 *
 * Also what the JSON-only checks below walk, for the reason `_generationsUpToThisOne` gives: the JSON is shared,
 * so it gains constants scoped to generations newer than this one, and a frozen package must not judge them.
 * Each generation's package checks the constants it sees.
 */
function _readVisibleTruth(): Map<string, Entry> {
  return _filterTruth((e: Entry) => e.generations === undefined || e.generations.includes(GENERATION));
}

/**
 * How to compare a value, taken from its Solidity type rather than from a separate tag.
 *
 * There is no `kind` field to get out of step with the declared types, and none is needed — the Solidity
 * type already says everything: `address` compares case-insensitively, `uint*` numerically, `string`
 * exactly. Nothing in the file is fractional, every numeric value being a non-negative integer, so
 * "numeric" needs no further distinction.
 */
function _comparisonOf(solidityType: string): 'address' | 'uint' | 'string' {
  if (solidityType === 'address') return 'address';
  if (/^u?int\d*$/.test(solidityType)) return 'uint';
  return 'string';
}

/**
 * A value reduced to the one form both languages can be compared in.
 *
 * Each normalization step is a difference in how the two languages SPELL a value, never a difference in
 * the value: `100733346448153n` against `100733346448153`, `'0x6189…'` against a bare `0x6189…`, single
 * against double quotes. Trailing characters are NOT normalized — a mnemonic path ending `/` on one side
 * and not the other is the failure this guards against.
 */
function _canonical(solidityType: string, literal: string): string {
  const v = literal.trim();
  switch (_comparisonOf(solidityType)) {
    case 'uint': {
      const digits = /^(\d[\d_]*)n?$/.exec(v);
      assert.ok(digits, `not an integer literal: ${v}`);
      return BigInt((digits[1] ?? '').replaceAll('_', '')).toString();
    }
    case 'address':
      // Case-insensitive: Solidity REQUIRES the EIP-55 checksum on a hex literal containing letters
      // (error 9429) and TypeScript does not care. Digits and length still have to match.
      return _unquote(v).toLowerCase();
    case 'string':
      return _unquote(v);
  }
}

function _unquote(v: string): string {
  const m = /^(['"])([\s\S]*)\1$/.exec(v);
  return m ? (m[2] ?? '') : v;
}

/**
 * A `formula` evaluated — the Solidity expression itself, not a tag describing it.
 *
 * Parsing the expression rather than switching on some `formulaKind` is the point: a tag would be a second
 * statement about the same value, so a formula could be edited while its tag went on claiming the old
 * shape and this check would keep passing. Here there is nothing to disagree with. The grammar is tiny by
 * design — `keccak256("literal")` innermost, integer and `address` casts peeled outward, plus
 * `type(uintN).max` — and a formula outside it is a hard failure rather than a skip, so a new kind of
 * derivation cannot slip in unchecked.
 *
 * Casts MASK rather than range-check, which is what Solidity's explicit narrowing conversions do:
 * `uint48(uint256(keccak256(...)))` keeps the low 48 bits.
 */
function _evaluate(expr: string): bigint {
  const e = expr.trim();

  const max = /^type\(uint(\d+)\)\.max$/.exec(e);
  if (max) return (1n << BigInt(max[1] ?? '0')) - 1n;

  const call = /^([A-Za-z][A-Za-z0-9_]*)\(([\s\S]*)\)$/.exec(e);
  assert.ok(call, `unparsable formula: ${e}`);
  const fn = call[1] ?? '';
  const arg = (call[2] ?? '').trim();

  if (fn === 'keccak256') {
    const lit = /^"([\s\S]*)"$/.exec(arg);
    assert.ok(lit, `keccak256 of something other than a string literal: ${arg}`);
    return BigInt(keccak256(toUtf8Bytes(lit[1] ?? '')));
  }

  const inner = _evaluate(arg);
  if (fn === 'address') return inner & ((1n << 160n) - 1n);
  const uint = /^u?int(\d+)$/.exec(fn);
  assert.ok(uint, `unsupported cast in a formula: ${fn}`);
  return inner & ((1n << BigInt(uint[1] ?? '0')) - 1n);
}

/**
 * What a formula produces, in the same canonical form the recorded value normalizes to.
 */
function _evaluateAs(solidityType: string, formula: string): string {
  const n = _evaluate(formula);
  if (_comparisonOf(solidityType) === 'address') {
    return getAddress(`0x${n.toString(16).padStart(40, '0')}`).toLowerCase();
  }
  return n.toString();
}

/**
 * `export const NAME = VALUE;` from the TypeScript face, in declaration order.
 */
function _readTsFace(path: string = TS_PATH): Map<string, string> {
  const src = readFileSync(path, 'utf8');
  const out = new Map<string, string>();
  for (const [, name, value] of src.matchAll(/^export const ([A-Za-z_][A-Za-z0-9_]*) = ([^\n]+?);?$/gm)) {
    if (name === undefined || value === undefined) continue;
    out.set(name, value.trim());
  }
  return out;
}

/**
 * `<type> internal constant NAME = VALUE;` from the Solidity face, in declaration order.
 *
 * A value may wrap onto following lines — prettier does that to the mnemonic — so this reads to the
 * terminating semicolon rather than to end of line. A regex suffices where a parser would not be worth it:
 * the file is a flat library of constants by construction.
 */
function _readSolFace(): Map<
  string,
  {
    type: string;
    value: string;
  }
> {
  const src = readFileSync(SOL_PATH, 'utf8');
  const out = new Map<
    string,
    {
      type: string;
      value: string;
    }
  >();
  for (const m of src.matchAll(
    /\b(string|address|bytes32|uint\d*|int\d*|bool)\s+internal\s+constant\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([\s\S]*?);/g,
  )) {
    const [, type, name, value] = m;
    if (type === undefined || name === undefined || value === undefined) continue;
    out.set(name, {
      type,
      value: value.replaceAll(/\s+/g, ' ').trim(),
    });
  }
  return out;
}

void test('the source of truth parses and is not vacuous', () => {
  const truth = _readVisibleTruth();
  // A parser that silently matched nothing would make every assertion below pass trivially. The floor is
  // deliberately loose but non-zero.
  assert.ok(truth.size >= 15, `parsed only ${truth.size} constants from ${JSON_PATH}`);
  for (const [name, e] of truth) {
    assert.ok(
      (e.value === undefined) !== (e.alias === undefined),
      `${name}: exactly one of "value" or "alias" must be present`,
    );
    if (e.alias !== undefined) {
      assert.ok(truth.has(e.alias), `${name}: aliases ${e.alias}, which is not declared`);
    }
  }
});

void test('every entry says why', () => {
  // A value nobody explained is a value nobody can safely change: the next person cannot tell a deliberate
  // choice from an arbitrary one, so they either leave a wrong value alone or edit a load-bearing one.
  // Required, therefore, rather than encouraged.
  const missing = [..._readVisibleTruth()]
    .filter(([, e]: [string, Entry]) => (e.note ?? '').trim().length === 0)
    .map(([name]: [string, Entry]) => name);
  assert.deepEqual(missing, [], 'these entries have no "note" explaining the value');
});

void test('the declared TypeScript type is the minimal exact one', () => {
  // `ts` is a FLOOR that a face may widen, so it has to be the narrowest type that still holds the value
  // exactly. A uint that fits a double may be declared `number` and emitted as either; one that does not
  // must be declared `bigint`, because narrowing it to a `number` would silently drop digits.
  for (const [name, e] of _readVisibleTruth()) {
    if (e.value === undefined || _comparisonOf(e.solidity) !== 'uint') continue;
    const fits = BigInt(e.value) <= BigInt(Number.MAX_SAFE_INTEGER);
    assert.equal(
      e.ts,
      fits ? 'number' : 'bigint',
      `${name}: value ${e.value} ${fits ? 'fits' : 'does not fit'} a JS number exactly, so "ts" should be ` +
        (fits ? '"number"' : '"bigint"'),
    );
  }
});

void test('every recorded formula reproduces its value', () => {
  const truth = _readVisibleTruth();
  const withFormula = [...truth].filter(([, e]: [string, Entry]) => e.formula !== undefined);
  // The formula-derived values are the only ones checkable at all; if this filter ever matched nothing the
  // test would be a no-op that reads like coverage.
  assert.ok(withFormula.length >= 3, `expected at least 3 formula-derived values, found ${withFormula.length}`);
  for (const [name, e] of withFormula) {
    assert.equal(
      _evaluateAs(e.solidity, e.formula ?? ''),
      _canonical(e.solidity, e.value ?? ''),
      `${name}: the recorded value is not what its formula produces.\n  formula: ${e.formula ?? ''}`,
    );
  }
});

void test('addresses are EIP-55 checksummed', () => {
  // Not cosmetic: Solidity REJECTS a hex address literal containing letters unless it is checksummed
  // (error 9429), so an un-checksummed value in the JSON cannot be emitted into the Solidity face at all.
  for (const [name, e] of _readVisibleTruth()) {
    if (e.solidity !== 'address' || e.value === undefined) continue;
    assert.equal(e.value, getAddress(e.value), `${name}: not EIP-55 checksummed`);
  }
});

void test('the TypeScript face matches the source of truth', () => {
  // Complete for this generation, like the Solidity face: `sync vendored` copies common-vendored's
  // `cleartext-config-<gen>.ts` here under the stable name, so the file is judged against visible truth.
  _checkTsFace('pkg/ts/cleartext-config.ts', _readVisibleTruth(), _readTsFace());
});

function _checkTsFace(label: string, truth: Map<string, Entry>, face: Map<string, string>): void {
  assert.deepEqual(
    [...face.keys()],
    [...truth.keys()],
    `${label} declares a different set of constants, or in a different order, than\n` +
      `its source of truth. Names are verbatim and order is declaration order — an alias must follow\n` +
      `the constant it aliases. The shared file is generated: rerun \`make generate\`, never edit it.`,
  );

  const diffs: string[] = [];
  for (const [name, e] of truth) {
    const got = face.get(name);
    if (got === undefined) continue; // reported above, with a better message
    if (e.alias !== undefined) {
      if (got !== e.alias) diffs.push(`${name}\n    want alias of ${e.alias}\n    got   ${got}`);
      continue;
    }
    // A `bigint` floor may be widened to, never narrowed from: a value declared `bigint` must carry the
    // `n` suffix here, while one declared `number` may be spelled either way.
    if (e.ts === 'bigint' && !got.endsWith('n')) {
      diffs.push(`${name}: declared bigint (the value needs one), literal is ${got}`);
    }
    const want = _canonical(e.solidity, e.value ?? '');
    const have = _canonical(e.solidity, got);
    if (have !== want) diffs.push(`${name}\n    json: ${want}\n    ts:   ${have}`);
  }
  assert.deepEqual(diffs, [], `value drift between the source of truth and ${label}`);
}

void test('the Solidity face matches the source of truth', () => {
  // Per-generation file, so it carries the shared set AND what is scoped to this generation.
  const truth = _readVisibleTruth();
  const face = _readSolFace();

  assert.deepEqual(
    [...face.keys()],
    [...truth.keys()],
    `pkg/src/cleartext/shared/LibFhevmCleartextConfig.sol declares a different set of constants, or in a\n` +
      `different order, than sdk/cleartext-config.json. The file is generated: rerun \`make generate\`,\n` +
      `never edit it. The mirror is COMPLETE, not trimmed to what today's scripts use — and a\n` +
      `Solidity-only value (a role name, an artifact path) does not belong in the JSON at all.`,
  );

  const diffs: string[] = [];
  for (const [name, e] of truth) {
    const got = face.get(name);
    if (got === undefined) continue; // reported above
    if (got.type !== e.solidity) diffs.push(`${name}: declared ${e.solidity} in JSON, ${got.type} in Solidity`);
    if (e.alias !== undefined) {
      if (got.value !== e.alias) diffs.push(`${name}\n    want alias of ${e.alias}\n    got   ${got.value}`);
      continue;
    }
    const want = _canonical(e.solidity, e.value ?? '');
    const have = _canonical(e.solidity, got.value);
    if (have !== want) diffs.push(`${name}\n    json: ${want}\n    sol:  ${have}`);
  }
  assert.deepEqual(
    diffs,
    [],
    `value drift between sdk/cleartext-config.json and LibFhevmCleartextConfig.sol.\n` +
      `A trailing "/" on a mnemonic path is compared exactly and is load-bearing: vm.deriveKey derives at\n` +
      `{path}{index}, so dropping it derives a real key at the wrong path.`,
  );
});

////////////////////////////////////////////////////////////////////////////////
// The localhost address set
////////////////////////////////////////////////////////////////////////////////

// A different kind of check from the ones above. Those compare a value against two copies of it; these
// RE-DERIVE the value from the recipe and compare the copies against the result. That is possible here and
// not there, and it is the stronger form: nothing in this section is trusted, not even the JSON.
//
// Why it matters more than a normal transcription: `ZamaConfig.sol` is a library dApps INHERIT, so three
// of these addresses are compiled into consumer bytecode and cannot be reconfigured afterwards. A local
// deploy that lands anywhere else leaves every such dApp calling addresses that hold no code — and the
// deploy itself looks fine, because it verifies against whatever it produced.

type NonceEntry = {
  readonly nonce: number;
  readonly address: string;
  readonly role: string;
};

/**
 * A generation's deploy layout, in the two categories the code already distinguishes.
 *
 *   primary    the protocol stack — the two empty-proxy implementations plus everything in the
 *              `FhevmAddresses` type, i.e. exactly what `HOST_NONCE_OFFSET` covers in pkg/ts/addresses.ts
 *   secondary  what is positioned AFTER it, against `HOST_NONCE_COUNT`: the two cleartext-only contracts
 *              and `PauserSet`
 *
 * Splitting them is what makes the `<vN-1>`/`<vN>` divergence legible rather than a coincidence of numbering: the
 * primary block is what grows between generations, and the secondary block carries the previous generation's
 * roles in the same order, merely starting later, plus any it declares in APPENDED_SECONDARY_ROLES. The checks
 * below assert both halves of that.
 */
type NonceTable = {
  readonly PROXY_COUNT: string;
  readonly ADDRESSED_NONCE_COUNT: string;
  readonly nonces: {
    primary: NonceEntry[];
    secondary: NonceEntry[];
  };
};

type Localhost = {
  readonly chainId: { value: string };
  readonly MNEMONIC: { value: string };
  readonly DEPLOYER_ADDRESS_INDEX: { value: string };
  readonly DEPLOYER_ADDRESS: { value: string };
  readonly DEPLOYER_START_NONCE: { value: string };
  readonly zamaConfigLocal: Record<string, string>;
  readonly generations: Record<string, NonceTable>;
};

function _readLocalhost(): Localhost {
  return (JSON.parse(readFileSync(JSON_PATH, 'utf8')) as { localhost: Localhost }).localhost;
}

/**
 * Both categories in deploy order — primary first, which is the only order the nonces allow.
 */
function _allNonces(t: NonceTable): NonceEntry[] {
  return [...t.nonces.primary, ...t.nonces.secondary];
}

/**
 * This generation's table, or a failure naming what the JSON does hold.
 */
function _thisGeneration(l: Localhost): NonceTable {
  const key = _generationKey();
  const table = l.generations[key];
  assert.ok(
    table,
    `sdk/cleartext-config.json has no localhost.generations["${key}"]. It holds: ` +
      `${Object.keys(l.generations).join(', ')}. A new generation must add its own nonce table — the ` +
      `addresses are positional, so borrowing another generation's would name the wrong contracts.`,
  );
  return table;
}

type GenerationVersion = readonly [major: number, minor: number, patch: number];

/**
 * `0.14.0` -> `[0, 14, 0]`, so generations order numerically rather than as strings. `undefined` for anything
 * else: a key in another shape cannot be this generation's (`_generationKey()` only reads `x.y.z`), so it is not
 * this package's to reject — refusing it would be the forward assertion `_generationsUpToThisOne` exists to avoid.
 */
function _parseGeneration(key: string): GenerationVersion | undefined {
  const m = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(key);
  return m === null ? undefined : [Number(m[1]), Number(m[2]), Number(m[3])];
}

function _compareGenerations(a: GenerationVersion, b: GenerationVersion): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

type ListedGeneration = {
  readonly gen: string;
  readonly table: NonceTable;
  readonly version: GenerationVersion | undefined;
};

type KnownGeneration = ListedGeneration & { readonly version: GenerationVersion };

/**
 * The nonce tables this generation may judge, oldest first: its own and every OLDER one, never a newer one.
 *
 * The JSON is shared, so it also carries generations that did not exist when this one was written. Once this
 * package is the previous generation it is frozen — a byte-identical copy of its release branch — and a check
 * here that read a newer table would assert, from the past, what the future may look like: the first change
 * it did not foresee would break a package nobody may edit. Looking only backward keeps every check here true
 * for as long as the JSON's history holds, and a newer generation is judged by its own package, which knows it.
 * A key that does not parse as `x.y.z` is skipped for the same reason: it is not provably older.
 */
function _generationsUpToThisOne(l: Localhost): Array<readonly [string, NonceTable]> {
  _thisGeneration(l);
  const own = _parseGeneration(_generationKey());
  assert.ok(own, `this generation's key ${_generationKey()} is not x.y.z`);
  return Object.entries(l.generations)
    .map(([gen, table]: [string, NonceTable]) => ({
      gen,
      table,
      version: _parseGeneration(gen),
    }))
    .filter((g: ListedGeneration): g is KnownGeneration => g.version !== undefined)
    .filter((g: KnownGeneration) => _compareGenerations(g.version, own) <= 0)
    .sort((a: KnownGeneration, b: KnownGeneration) => _compareGenerations(a.version, b.version))
    .map((g: KnownGeneration) => [g.gen, g.table] as const);
}

/**
 * `<type> constant NAME = VALUE;` from the generated LocalHostAddresses.sol.
 */
function _readGeneratedLocalHost(): Map<string, string> {
  const src = readFileSync(LOCAL_HOST_ADDRESSES_PATH, 'utf8');
  const out = new Map<string, string>();
  for (const m of src.matchAll(
    /\b(?:address|uint\d*|int\d*|bool)\s+constant\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^;]*);/g,
  )) {
    const [, name, value] = m;
    if (name === undefined || value === undefined) continue;
    out.set(name, value.trim());
  }
  return out;
}

void test('the deployer is the account the mnemonic and index name', () => {
  const l = _readLocalhost();
  const path = `m/44'/60'/0'/0/${l.DEPLOYER_ADDRESS_INDEX.value}`;
  const derived = HDNodeWallet.fromPhrase(l.MNEMONIC.value, undefined, path).address;
  assert.equal(
    derived,
    getAddress(l.DEPLOYER_ADDRESS.value),
    `the recorded DEPLOYER_ADDRESS is not what MNEMONIC produces at ${path}`,
  );
});

void test('every recorded address is CREATE(deployer, its nonce)', () => {
  const l = _readLocalhost();
  const from = getAddress(l.DEPLOYER_ADDRESS.value);
  const start = BigInt(l.DEPLOYER_START_NONCE.value);

  for (const [gen, table] of _generationsUpToThisOne(l)) {
    // Every table up to this generation's is re-derived, not just its own. The derivation needs nothing from
    // the generation itself — only the deployer and a nonce — so there is no reason to check less.
    const entries = _allNonces(table);
    assert.equal(
      entries.length,
      Number(table.ADDRESSED_NONCE_COUNT),
      `generation ${gen}: ADDRESSED_NONCE_COUNT says ${table.ADDRESSED_NONCE_COUNT} but the two categories ` +
        `hold ${entries.length} entries between them. The count is "one past the last pinned nonce", so it ` +
        `must equal the total exactly — a short table would leave a pinned address unchecked.`,
    );
    entries.forEach((e: NonceEntry, i: number) => {
      assert.equal(e.nonce, i, `generation ${gen}: nonce table is out of order at index ${i}`);
      assert.equal(
        getAddress(e.address),
        getCreateAddress({
          from,
          nonce: start + BigInt(e.nonce),
        }),
        `generation ${gen}, nonce ${e.nonce} (${e.role}): not CREATE(deployer, nonce)`,
      );
    });
  }
});

/**
 * `ZamaConfig`'s `CoprocessorConfig` field names, mapped to the role names the nonce table uses.
 *
 * `CoprocessorAddress` **is** the FHEVMExecutor address — the two names describe one contract, and reading
 * it as some other component is the easiest way to get this wrong. `@fhevm/sdk-common-dev` carries the
 * same mapping against its own key names, and says the same thing.
 */
const ZAMA_FIELD_TO_ROLE: Readonly<Record<string, string>> = {
  ACLAddress: 'ACL_ADDRESS',
  CoprocessorAddress: 'FHEVM_EXECUTOR_ADDRESS',
  KMSVerifierAddress: 'KMS_VERIFIER_ADDRESS',
};

/** The same three fields, mapped to `ZAMA_LOCAL_CONFIG`'s keys. */
const ZAMA_HARNESS_KEY: Readonly<Record<string, string>> = {
  ACLAddress: 'aclAddress',
  CoprocessorAddress: 'fhevmExecutorAddress',
  KMSVerifierAddress: 'kmsVerifierAddress',
};

void test('the ZamaConfig subset agrees with the nonce table and with the harness', () => {
  const l = _readLocalhost();
  const byRole = new Map(_allNonces(_thisGeneration(l)).map((e: NonceEntry) => [e.role, e.address]));

  // Every field, not just the ones that happen to be present: a missing key here would otherwise read as
  // "nothing to compare" and pass.
  assert.deepEqual(
    Object.keys(l.zamaConfigLocal)
      .filter((k: string) => !k.startsWith('_'))
      .sort(),
    Object.keys(ZAMA_FIELD_TO_ROLE).sort(),
    "localhost.zamaConfigLocal does not hold exactly ZamaConfig's three CoprocessorConfig fields",
  );

  for (const [field, role] of Object.entries(ZAMA_FIELD_TO_ROLE)) {
    const recorded = l.zamaConfigLocal[field];
    assert.ok(recorded !== undefined, `localhost.zamaConfigLocal has no ${field}`);

    const fromTable = byRole.get(role);
    assert.ok(fromTable !== undefined, `this generation's nonce table has no ${role}`);
    assert.equal(
      getAddress(recorded),
      getAddress(fromTable),
      `zamaConfigLocal.${field} does not match ${role} in the nonce table it is a subset of`,
    );

    // And the same value as the harness's own transcription of ZamaConfig.sol. That closes the loop:
    // `npm run check:zama-config` compares ZAMA_LOCAL_CONFIG against the upstream file by parsing
    // `_getLocalConfig()`, so agreeing with it means agreeing with the library dApps actually inherit —
    // which is the only reason these three addresses are not ours to choose.
    const harness = ZAMA_LOCAL_CONFIG[ZAMA_HARNESS_KEY[field] as keyof typeof ZAMA_LOCAL_CONFIG];
    assert.equal(
      getAddress(recorded),
      getAddress(harness),
      `zamaConfigLocal.${field} disagrees with internal/constants.ts ZAMA_LOCAL_CONFIG`,
    );
  }
});

void test('the generated LocalHostAddresses.sol matches the source of truth', () => {
  const l = _readLocalhost();
  const table = _thisGeneration(l);
  const gen = _readGeneratedLocalHost();

  // Non-vacuity first: a regex that matched nothing would make every comparison below trivially true, and
  // this file is generated, so it is exactly the kind of input that can change shape underneath a parser.
  assert.ok(gen.size >= 10, `parsed only ${gen.size} constants from ${LOCAL_HOST_ADDRESSES_PATH}`);

  const diffs: string[] = [];
  const cmp = (name: string, want: string, isAddress: boolean) => {
    const got = gen.get(name);
    if (got === undefined) {
      diffs.push(`${name}: absent from the generated file`);
      return;
    }
    const a = isAddress ? getAddress(got) : BigInt(got).toString();
    const b = isAddress ? getAddress(want) : BigInt(want).toString();
    if (a !== b) diffs.push(`${name}\n    json:      ${b}\n    generated: ${a}`);
  };

  cmp('DEPLOYER_ADDRESS', l.DEPLOYER_ADDRESS.value, true);
  cmp('DEPLOYER_ADDRESS_INDEX', l.DEPLOYER_ADDRESS_INDEX.value, false);
  cmp('DEPLOYER_START_NONCE', l.DEPLOYER_START_NONCE.value, false);
  cmp('PROXY_COUNT', table.PROXY_COUNT, false);
  cmp('ADDRESSED_NONCE_COUNT', table.ADDRESSED_NONCE_COUNT, false);

  // Only the named roles. The two empty-proxy implementations occupy nonces but are not constants there —
  // nothing bakes their addresses in, which is why they have no name in the generated file either.
  for (const e of _allNonces(table)) {
    if (!e.role.endsWith('_ADDRESS')) continue;
    cmp(e.role, e.address, true);
  }

  assert.deepEqual(
    diffs,
    [],
    `sdk/cleartext-config.json and the generated LocalHostAddresses.sol disagree.\n` +
      `The generated file is rebuilt by \`npm run generate:local-host-bytecode\`; if it is the JSON that is\n` +
      `wrong, note that every address is re-derived by the test above, so a value can only be wrong here by\n` +
      `being attached to the wrong ROLE — check the nonce, not the hex.`,
  );
});

void test('secondary starts exactly where primary ends', () => {
  // The categories are POSITIONAL, not labels: `secondary` means "positioned after the primary block", so
  // its first nonce must be the primary block's length. Anything else would mean a gap or an overlap, and
  // in a CREATE(deployer, nonce) layout both are silent — every address stays a valid address, just of a
  // different contract than the role says.
  for (const [gen, table] of _generationsUpToThisOne(_readLocalhost())) {
    const first = table.nonces.secondary[0];
    assert.ok(first, `generation ${gen}: no secondary entries`);
    assert.equal(
      first.nonce,
      table.nonces.primary.length,
      `generation ${gen}: primary holds ${table.nonces.primary.length} nonces, so secondary must start at ` +
        `that index. This boundary is HOST_NONCE_COUNT in pkg/ts/addresses.ts.`,
    );
  }
});

void test('the categories hold what their definitions say', () => {
  for (const [gen, table] of _generationsUpToThisOne(_readLocalhost())) {
    // The two empty-proxy implementations are the only entries with no baked-in address, and they belong to
    // the primary block by construction — they are what its proxies are constructed over.
    const unnamed = _allNonces(table).filter((e: NonceEntry) => !e.role.endsWith('_ADDRESS'));
    assert.deepEqual(
      unnamed.map((e: NonceEntry) => e.role),
      ['EmptyUUPSProxyACL', 'EmptyUUPSProxy'],
      `generation ${gen}: expected exactly the two empty-proxy implementations to be unnamed`,
    );
    assert.deepEqual(
      table.nonces.secondary.filter((e: NonceEntry) => !e.role.endsWith('_ADDRESS')),
      [],
      `generation ${gen}: every secondary entry is a named contract`,
    );
  }
});

/**
 * The roles a generation APPENDS to the secondary block, relative to the generation before it, keyed by the
 * generation that appends them. Said out loud here, by the package of that generation, because a gained
 * secondary role is a layout change nothing else would name. A generation is only ever compared with OLDER
 * ones, so this table names nothing that did not exist when its package was written. Entries are cumulative:
 * a newer package keeps every older one for as long as it checks that step.
 *
 * None up to this generation: every secondary block so far carries the same roles in the same order.
 */
const APPENDED_SECONDARY_ROLES: Readonly<Record<string, readonly string[]>> = {};

void test('each generation keeps the secondary roles of the one before it, in order', () => {
  // The invariant the split exists to make visible: the PRIMARY block is what changes shape between
  // generations. The secondary block carries over unchanged and merely starts later, so a generation whose
  // secondary list is not its predecessor's has either gained a contract — which must be declared in
  // APPENDED_SECONDARY_ROLES — or miss-assigned a role across the boundary.
  const tables = _generationsUpToThisOne(_readLocalhost());
  assert.ok(tables.length > 0, 'no generations declared');
  for (const [i, [gen, table]] of tables.entries()) {
    const previous = tables[i - 1];
    if (previous === undefined) continue; // the oldest table has nothing to carry over
    const [older, olderTable] = previous;
    assert.deepEqual(
      table.nonces.secondary.map((e: NonceEntry) => e.role),
      [...olderTable.nonces.secondary.map((e: NonceEntry) => e.role), ...(APPENDED_SECONDARY_ROLES[gen] ?? [])],
      `generation ${gen}'s secondary roles are not ${older}'s plus the ones it declares appending. If it ` +
        `genuinely gained one, declare it in APPENDED_SECONDARY_ROLES rather than relaxing the check.`,
    );
  }

  // A declaration nothing compares is silently ignored, so each one must name a generation this check reaches
  // with a predecessor: a typo, a stale entry or one for the oldest table would otherwise read as coverage.
  const compared = tables.slice(1).map(([gen]: readonly [string, NonceTable]) => gen);
  for (const gen of Object.keys(APPENDED_SECONDARY_ROLES)) {
    assert.ok(
      compared.includes(gen),
      `APPENDED_SECONDARY_ROLES declares ${gen}, but the generations compared with a predecessor are ` +
        (compared.length === 0 ? '(none)' : compared.join(', ')),
    );
  }
});

////////////////////////////////////////////////////////////////////////////////
// The vitest suite's bootstrap fixture — a third face, checked like the other two
////////////////////////////////////////////////////////////////////////////////

// `test/ts/utils/expectedBootstrap.ts` holds the HCU triple that a default deploy must produce. It cannot
// import the constants: `test/ts/tsconfig.json` sets `rootDir: "."` so nothing there may reach the source
// tree, which is what stops a test in that suite from exercising our source when its purpose is to
// exercise the PUBLISHED package. Honoring that boundary costs one hand-written copy, and this is what
// makes the copy safe — the same trade the other two faces make.

const EXPECTED_BOOTSTRAP_PATH = join(PACKAGE_ROOT_ABS_PATH, 'test', 'ts', 'utils', 'expectedBootstrap.ts');

void test('the vitest bootstrap fixture matches the source of truth', () => {
  const truth = _readSourceOfTruth();
  const src = readFileSync(EXPECTED_BOOTSTRAP_PATH, 'utf8');

  // Found by the trailing `// CLEARTEXT_…` comment naming the constant, which is why that comment is
  // required rather than decorative. Only lines inside the returned object are considered, so the
  // explanatory header — which quotes the old duplicated literal on purpose — cannot satisfy the check.
  const body = src.slice(src.indexOf('return {'));
  const found = new Map<string, string>();
  for (const [, literal, name] of body.matchAll(/:\s*(\d[\d_]*n?),\s*\/\/\s*([A-Z][A-Z0-9_]*)/g)) {
    if (literal === undefined || name === undefined) continue;
    found.set(name, literal);
  }

  const want = ['CLEARTEXT_HCU_CAP_PER_BLOCK', 'CLEARTEXT_MAX_HCU_DEPTH_PER_TX', 'CLEARTEXT_MAX_HCU_PER_TX'];
  assert.deepEqual(
    [...found.keys()].sort(),
    [...want].sort(),
    `expectedBootstrap.ts must annotate each value with the constant it copies — that annotation is how\n` +
      `this check locates it. Found: ${found.size === 0 ? '(none)' : [...found.keys()].join(', ')}`,
  );

  const diffs: string[] = [];
  for (const [name, literal] of found) {
    const entry = truth.get(name);
    assert.ok(entry, `${name} is not declared in the source of truth`);
    const have = _canonical(entry.solidity, literal);
    const wanted = _canonical(entry.solidity, entry.value ?? '');
    if (have !== wanted) diffs.push(`${name}\n    json:    ${wanted}\n    fixture: ${have}`);
    // These reach `deploy()` as bigints, so the fixture must spell them that way whatever the JSON's
    // minimal type says — a `number` here would change the call, not just the literal.
    if (!literal.endsWith('n')) diffs.push(`${name}: must be a bigint literal, found ${literal}`);
  }
  assert.deepEqual(diffs, [], 'test/ts/utils/expectedBootstrap.ts disagrees with sdk/cleartext-config.json');
});
