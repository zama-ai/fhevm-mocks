// Generates pkg/src/interfaces/, the public subset of the host interfaces, and pkg/src/ICleartextErrors.sol, the
// errors of the cleartext stack that a test can meet.
//
// A test catches a revert of the host contracts with `vm.expectRevert(IInputVerifier.InvalidSigner.selector)`.
// The full interfaces live in pkg/src/_host/_internal/interfaces/, which is private: generated from
// upstream, they change with it, and every element of a public file is API (FR-44). So the public file
// declares only the errors a test can meet, listed in PUBLIC_ERRORS below, the events and view functions a
// test reads, and the functions an account calls on the host contract directly in production.
//
// Each public error is COPIED from the host interface, never written by hand: an error selector is the
// hash of its signature, so a hand-written copy would stop matching the revert it names once the host
// changes. The host only changes when the vendored fhevm commit is bumped (host-contracts-cleartext's
// `fhevm.vendoredFrom`); the `generate` that follows the bump copies the new declarations, and
// `check-generated` shows them in the diff. An allowlisted error that the bumped host no longer declares
// fails the generator.
//
// The errors of ICleartextErrors are declared in several private files: one is copied, and every other private
// declaration of the same name must take the same parameter types, so that the copy has the selector of the code
// that raises the error. A mismatch fails the generator.
//
// Must run AFTER generate:forge-payload, which writes the host interfaces this reads.

import type { Dirent } from 'node:fs';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

////////////////////////////////////////////////////////////////////////////////

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HOST_INTERFACES_DIR = join(ROOT, 'pkg', 'src', '_host', '_internal', 'interfaces');
const SRC_DIR = join(ROOT, 'pkg', 'src');
const HOST_DIR = join(SRC_DIR, '_host');
const DEST_DIR = join(SRC_DIR, 'interfaces');

/** The public errors and events of one host interface. */
export interface PublicInterface {
  /** The host interface they are copied from, in pkg/src/_host/_internal/interfaces/. */
  readonly from: string;
  /** The names of its errors, in the order of the public file. */
  readonly errors: readonly string[];
  /** The names of its events, written after the errors. A test names an event in `vm.expectEmit`. */
  readonly events?: readonly string[];
  /**
   * The names of its functions, written after the events. Two kinds only: a `view` function, with which a test
   * reads the state of the host contract, as the permissions of the ACL; and a function that an account, an EOA
   * included, calls on the host contract directly in production, as `allow`. Any other write goes through the
   * dApp or the FHE library.
   */
  readonly functions?: readonly string[];
  /**
   * The file it is written to, relative to pkg/src/. Absent: `interfaces/<Name>.sol`, the folder of the host
   * interfaces. An interface that mirrors no host contract lives at the top level, with the other files of the
   * library itself.
   */
  readonly output?: string;
  /** The prefix every name of its errors starts with. Absent: no rule. */
  readonly errorPrefix?: string;
}

/**
 * The public interfaces, by name. An error belongs here when the test of a dApp can meet it, not because
 * the host contract declares it. A dApp reaches the host three ways: through the FHE library, by a direct
 * call to a host contract (as `FHEVMExecutor.verifyInput`), and with a raw handle wrapped as another type
 * (as `euint64.wrap(h)`), which the types of the FHE library cannot check. Each error is reached by an
 * example of test/examples/<group>/.
 */
export const PUBLIC_ERRORS: Readonly<Record<string, PublicInterface>> = {
  // Reached by `FHE.fromExternal(handle, proof)`, or by a direct `FHEVMExecutor.verifyInput`, into
  // `InputVerifier.verifyInput`.
  IInputVerifier: {
    from: 'IInputVerifier',
    errors: [
      // The proof is used for another contract or user than the one it was encrypted for.
      'InvalidSigner',
      // The handle was encrypted on another chain.
      'InvalidChainId',
      // The handle is not one of the proof's handles.
      'InvalidInputHandle',
      // The handle's index is past the proof's handle count.
      'InvalidIndex',
      // The proof is shorter than its header says.
      'DeserializingInputProofFail',
      // The proof is empty. Not through `FHE.fromExternal`, which checks the ACL instead of the proof on an
      // empty proof; through a direct `FHEVMExecutor.verifyInput`.
      'EmptyInputProof',
    ],
  },
  // Reached by every FHE operation. Not yet seen in a dApp test, so not listed: `UpperBoundAboveMaxTypeValue`,
  // `IsNotScalar`, `UnsupportedType`. A direct call to the executor can reach each of them; add one when a
  // dApp test meets it.
  IFHEVMExecutor: {
    from: 'IFHEVMExecutor',
    errors: [
      // An operand is a handle the calling contract is not allowed to use.
      'ACLNotAllowed',
      // `FHE.div` or `FHE.rem` by the scalar 0.
      'DivisionByZero',
      // `FHE.randEuintX(upperBound)` with a bound that is not a power of two.
      'NotPowerOfTwo',
      // `FHE.fromExternal` of a handle wrapped as another encrypted type.
      'InvalidType',
      // The operands of one operation are of two types. Through a direct call to the executor, or through a
      // handle wrapped as another type with an FHE library older than 0.13.4; from 0.13.4, the library checks
      // the type of a handle first, and the same wrap reverts with `InvalidType`.
      'IncompatibleTypes',
    ],
  },
  // Reached by every FHE operation, through `FHEVMExecutor`. The host interface is the cleartext one: no
  // `IHCULimit` is generated, and the cleartext HCULimit declares the errors of HCULimit unchanged. Not
  // `HCUBlockLimitExceeded`: the local stack caps a block at type(uint48).max, and no public cheat lowers it.
  IHCULimit: {
    from: 'ICleartextHCULimit',
    errors: [
      // The HCU of one transaction passes the cap per transaction.
      'HCUTransactionLimitExceeded',
      // A chain of dependent operations passes the depth cap of one transaction.
      'HCUTransactionDepthLimitExceeded',
    ],
  },
  // Reached by `FHE.allow` and the delegation functions of the FHE library. Not `SenderDenied`,
  // `HandlesListIsEmpty`, `EnforcedPause`: they need the owner, a pauser, or an empty list the FHE library
  // never sends.
  IACL: {
    from: 'IACL',
    errors: [
      // `FHE.allow` of a handle the calling contract is not allowed to use.
      'SenderNotAllowed',
      // `FHE.delegateUserDecryption` with the calling contract as the contract.
      'SenderCannotBeContractAddress',
      // The delegate is the contract.
      'DelegateCannotBeContractAddress',
      // The delegate is the calling contract.
      'SenderCannotBeDelegate',
      // The delegate is `WILDCARD_DELEGATION_ADDRESS`.
      'DelegateCannotBeWildcard',
      // The expiration date is in the past.
      'ExpirationDateInThePast',
      // A second delegation or revocation of the same triple in one block.
      'AlreadyDelegatedOrRevokedInSameBlock',
      // A delegation with the expiration date it already has.
      'ExpirationDateAlreadySetToSameValue',
      // `FHE.revokeUserDecryptionDelegation` of a delegation that does not exist.
      'NotDelegatedYet',
    ],
    events: [
      // Emitted by `FHE.delegateUserDecryption`.
      'DelegatedForUserDecryption',
      // Emitted by `FHE.revokeUserDecryptionDelegation`.
      'RevokedDelegationForUserDecryption',
    ],
    // The permissions a dApp leaves behind, read in a test on `IACL(fhevm.protocol().acl)`: the output of the
    // dApp's access control, which `FHE.isAllowed` cannot read from a test (it takes the ACL from the calling
    // contract's own config) and which tells nothing of persistent against transient.
    functions: [
      // A permission that outlives the transaction: `FHE.allow`, `FHE.allowThis`.
      'persistAllowed',
      // A persistent or a transient permission: `FHE.allowTransient` too.
      'isAllowed',
      // The value is publicly decryptable: `FHE.makePubliclyDecryptable`.
      'isAllowedForDecryption',
      // The expiration date of a user-decryption delegation: `FHE.delegateUserDecryption`.
      'getUserDecryptionDelegationExpirationDate',
      // Not a view: an account that holds a permission on a handle shares it, as a holder lets an operator spend
      // their balance. In production the holder calls the ACL directly. Refused with `SenderNotAllowed`.
      'allow',
      // Not a view: an account lets a delegate decrypt, through one contract, what the account may decrypt itself,
      // until an expiration date. The account calls the ACL directly, as `FHE.delegateUserDecryption` does for a
      // contract. Refused with the delegation errors above.
      'delegateForUserDecryption',
    ],
  },
  // The errors of the cleartext stack: forge-fhevm-std's own emulation of the KMS and the gateway, which a
  // decryption meets inside the test, in memory and on a fork alike. Not a host contract, so not in interfaces/.
  // Only names that start with `CleartextError`: an error belongs here by its name. Each one is reached by a test of
  // test/examples/cleartextErrors/UserDecryptionErrors.t.sol or PublicDecryptionErrors.t.sol. Not listed:
  // `CleartextErrorUserAddressEqualsContractAddress`, which the contract list always refuses first, and the errors
  // of the V2 permit, which no public function builds.
  ICleartextErrors: {
    from: 'ICleartextKMSVerifier',
    output: 'ICleartextErrors.sol',
    errorPrefix: 'CleartextError',
    errors: [
      // The contract list of the permit: empty, too long, or naming the user (or the delegator).
      'CleartextErrorEmptyContractAddresses',
      'CleartextErrorContractAddressesMaxLengthExceeded',
      'CleartextErrorAccountInContractAddresses',
      // The window of the permit: no whole day, too long, not started, or over.
      'CleartextErrorInvalidNullDurationDays',
      'CleartextErrorMaxDurationDaysExceeded',
      'CleartextErrorStartTimestampInFuture',
      'CleartextErrorUserDecryptionRequestExpired',
      // The handles of the request: none, the zero handle, another chain, a type that does not decrypt, too many
      // bits. `HandleUninitialized` and `HandleChainIdMismatch` are raised outside a decryption too, as by
      // `plaintextOf` and the conversions.
      'CleartextErrorEmptyCtHandles',
      'CleartextErrorHandleUninitialized',
      'CleartextErrorHandleChainIdMismatch',
      'CleartextErrorUnsupportedFheType',
      'CleartextErrorMaxDecryptionRequestBitSizeExceeded',
      // The signature of the permit is not the signer's.
      'CleartextErrorInvalidUserDecryptSignature',
      // A handle is read through a contract the permit does not list.
      'CleartextErrorContractAddressNotAuthorized',
      // The ACL: the user, the contract or the delegation holds no permission, or the value is not public.
      'CleartextErrorUserNotAuthorizedForDecrypt',
      'CleartextErrorContractNotAuthorizedForDecrypt',
      'CleartextErrorHandleNotDelegatedForUserDecryption',
      'CleartextErrorHandleNotAllowedForPublicDecryption',
    ],
  },
};

////////////////////////////////////////////////////////////////////////////////

/**
 * The FR-44 group of an interface: its name without the `I`, its leading word in lower case. A leading
 * acronym is one word: `IInputVerifier` -> `inputVerifier`, `IFHEVMExecutor` -> `fhevmExecutor`,
 * `IACL` -> `acl`, `IHCULimit` -> `hcuLimit`.
 */
function _group(interfaceName: string): string {
  const bare = interfaceName.replace(/^I(?=[A-Z])/, '');
  const acronym = /^[A-Z]+(?=[A-Z][a-z]|$)/.exec(bare)?.[0];
  if (acronym !== undefined && acronym.length > 1) return acronym.toLowerCase() + bare.slice(acronym.length);
  return bare.charAt(0).toLowerCase() + bare.slice(1);
}

/** The kind of a declaration this generator copies. */
type DeclarationKind = 'error' | 'event' | 'function';

/**
 * Every `<kind> Name(...);` of a host interface, by name, as written there, on one line. A function keeps what
 * follows its parameters (`external view returns (...)`).
 */
function _hostDeclarations(source: string, kind: DeclarationKind): Map<string, string> {
  const declarations = new Map<string, string>();
  const tail = kind === 'function' ? '[^;{]*' : '\\s*';
  const pattern = new RegExp(`^\\s*(?<declaration>${kind}\\s+(?<name>\\w+)\\s*\\([^)]*\\)${tail};)`, 'gm');
  for (const match of source.matchAll(pattern)) {
    const { declaration, name } = match.groups ?? {};
    if (declaration === undefined || name === undefined) continue;
    const oneLine = declaration.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')');
    declarations.set(name, oneLine);
  }
  return declarations;
}

/** One public error or event: its name and its declaration, as the host interface writes it. */
export interface PublicError {
  readonly name: string;
  readonly declaration: string;
}

/**
 * The declarations of `names`, in their order; throws on any name the host interface does not declare.
 */
function _pick(input: {
  readonly hostPath: string;
  readonly source: string;
  readonly kind: DeclarationKind;
  readonly names: readonly string[];
}): PublicError[] {
  const host = _hostDeclarations(input.source, input.kind);
  const picked: PublicError[] = [];
  const missing: string[] = [];
  for (const name of input.names) {
    const declaration = host.get(name);
    if (declaration === undefined) missing.push(name);
    else
      picked.push({
        name,
        declaration,
      });
  }
  if (missing.length > 0) {
    throw new Error(`${input.hostPath}: no longer declares ${input.kind} ${missing.join(', ')}; update PUBLIC_ERRORS`);
  }
  return picked;
}

/**
 * Throws on any error whose name does not start with the prefix of its interface.
 */
export function requirePrefix(input: {
  readonly interfaceName: string;
  readonly prefix: string | undefined;
  readonly names: readonly string[];
}): void {
  const { interfaceName, prefix, names } = input;
  if (prefix === undefined) return;
  const misnamed = names.filter((name: string) => !name.startsWith(prefix));
  if (misnamed.length > 0) {
    throw new Error(
      `${interfaceName}: ${misnamed.join(', ')} does not start with '${prefix}'; every error of ${interfaceName} must`,
    );
  }
}

/**
 * Every .sol file under a folder, recursively.
 */
function _solidityFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry: Dirent) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return _solidityFiles(path);
    return entry.name.endsWith('.sol') ? [path] : [];
  });
}

/**
 * The parameter types of a one-line declaration: `error E(bytes32 handle, uint64 id);` -> `bytes32,uint64`.
 */
function _parameterTypes(declaration: string): string {
  const list = /\((?<list>[^)]*)\)/.exec(declaration)?.groups?.list ?? '';
  return list
    .split(',')
    .map((parameter: string) => parameter.trim().split(/\s+/)[0] ?? '')
    .filter((type: string) => type !== '')
    .join(',');
}

/**
 * Throws when a private file under `hostDir` (default: pkg/src/_host) declares one of `errors` with other parameter
 * types: the copy would not have the selector of the code that raises the error.
 */
export function requireSameSelectors(input: {
  readonly errors: readonly PublicError[];
  readonly hostDir?: string;
}): void {
  const expected = new Map(
    input.errors.map(({ name, declaration }: PublicError) => [name, _parameterTypes(declaration)]),
  );
  const conflicts: string[] = [];
  for (const path of _solidityFiles(input.hostDir ?? HOST_DIR)) {
    for (const [name, declaration] of _hostDeclarations(readFileSync(path, 'utf8'), 'error')) {
      const types = expected.get(name);
      if (types !== undefined && _parameterTypes(declaration) !== types) {
        conflicts.push(`${path}: ${name}(${_parameterTypes(declaration)}), not (${types})`);
      }
    }
  }
  if (conflicts.length > 0) throw new Error(`the private declarations disagree:\n  ${conflicts.join('\n  ')}`);
}

function _render(interfaceName: string, from: string, declarations: readonly PublicError[]): string {
  const group = _group(interfaceName);
  const body = declarations
    .map(({ name, declaration }: PublicError) => `    /// @custom:api ${group}.${name}\n    ${declaration}`)
    .join('\n\n');
  return `// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

// AUTOGENERATED by \`npm run generate:public-interfaces\` from pkg/src/_host/_internal/interfaces/${from}.sol.
// DO NOT EDIT — your changes will be overwritten. The list of errors, events and functions is in internal/generatePublicInterfaces.ts.

interface ${interfaceName} {
${body}
}
`;
}

////////////////////////////////////////////////////////////////////////////////

export interface PublicInterfacesResult {
  readonly interfaces: number;
  /** The errors, events and functions written, together. */
  readonly declarations: number;
}

/**
 * Wipes and rewrites pkg/src/interfaces, and rewrites the public interfaces written elsewhere.
 */
export function writePublicInterfaces(): PublicInterfacesResult {
  const rendered = new Map<string, string>();
  let declarations = 0;

  for (const [interfaceName, publicInterface] of Object.entries(PUBLIC_ERRORS)) {
    requirePrefix({
      interfaceName,
      prefix: publicInterface.errorPrefix,
      names: publicInterface.errors,
    });
    const hostPath = join(HOST_INTERFACES_DIR, `${publicInterface.from}.sol`);
    const source = readFileSync(hostPath, 'utf8');
    const errors = _pick({
      hostPath,
      source,
      kind: 'error',
      names: publicInterface.errors,
    });
    if (publicInterface.output !== undefined) requireSameSelectors({ errors });
    const picked: PublicError[] = [
      ...errors,
      ..._pick({
        hostPath,
        source,
        kind: 'event',
        names: publicInterface.events ?? [],
      }),
      ..._pick({
        hostPath,
        source,
        kind: 'function',
        names: publicInterface.functions ?? [],
      }),
    ];

    const output = join(SRC_DIR, publicInterface.output ?? join('interfaces', `${interfaceName}.sol`));
    rendered.set(output, _render(interfaceName, publicInterface.from, picked));
    declarations += picked.length;
  }

  // Rendered in full before anything is wiped, so a failing allowlist leaves the committed files alone.
  rmSync(DEST_DIR, {
    recursive: true,
    force: true,
  });
  mkdirSync(DEST_DIR, { recursive: true });
  for (const [output, source] of rendered) writeFileSync(output, source, 'utf8');
  return {
    interfaces: rendered.size,
    declarations,
  };
}
