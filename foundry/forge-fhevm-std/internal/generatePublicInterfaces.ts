// Generates pkg/src/interfaces/: the public subset of the host interfaces.
//
// A test catches a revert of the host contracts with `vm.expectRevert(IInputVerifier.InvalidSigner.selector)`.
// The full interfaces live in pkg/src/_host/_internal/interfaces/, which is private: generated from
// upstream, they change with it, and every element of a public file is API (FR-44). So the public file
// declares only the errors a test can meet, listed in PUBLIC_ERRORS below.
//
// Each public error is COPIED from the host interface, never written by hand: an error selector is the
// hash of its signature, so a hand-written copy would stop matching the revert it names once the host
// changes. The host only changes when the vendored fhevm commit is bumped (host-contracts-cleartext's
// `fhevm.vendoredFrom`); the `generate` that follows the bump copies the new declarations, and
// `check-generated` shows them in the diff. An allowlisted error that the bumped host no longer declares
// fails the generator.
//
// Must run AFTER generate:forge-payload, which writes the host interfaces this reads.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

////////////////////////////////////////////////////////////////////////////////

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HOST_INTERFACES_DIR = join(ROOT, 'pkg', 'src', '_host', '_internal', 'interfaces');
const DEST_DIR = join(ROOT, 'pkg', 'src', 'interfaces');

/** The public errors and events of one host interface. */
export interface PublicInterface {
  /** The host interface they are copied from, in pkg/src/_host/_internal/interfaces/. */
  readonly from: string;
  /** The names of its errors, in the order of the public file. */
  readonly errors: readonly string[];
  /** The names of its events, written after the errors. A test names an event in `vm.expectEmit`. */
  readonly events?: readonly string[];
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
type DeclarationKind = 'error' | 'event';

/** Every `<kind> Name(...);` of a host interface, by name, as written there. */
function _hostDeclarations(source: string, kind: DeclarationKind): Map<string, string> {
  const declarations = new Map<string, string>();
  const pattern = new RegExp(`^\\s*(?<declaration>${kind}\\s+(?<name>\\w+)\\s*\\([^)]*\\)\\s*;)`, 'gm');
  for (const match of source.matchAll(pattern)) {
    const { declaration, name } = match.groups ?? {};
    if (declaration === undefined || name === undefined) continue;
    declarations.set(name, declaration.replace(/\s+/g, ' '));
  }
  return declarations;
}

/** One public error or event: its name and its declaration, as the host interface writes it. */
interface PublicError {
  readonly name: string;
  readonly declaration: string;
}

/** The declarations of `names`, in their order; throws on any name the host interface does not declare. */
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
    else picked.push({ name, declaration });
  }
  if (missing.length > 0) {
    throw new Error(`${input.hostPath}: no longer declares ${input.kind} ${missing.join(', ')}; update PUBLIC_ERRORS`);
  }
  return picked;
}

function _render(interfaceName: string, from: string, declarations: readonly PublicError[]): string {
  const group = _group(interfaceName);
  const body = declarations
    .map(({ name, declaration }) => `    /// @custom:api ${group}.${name}\n    ${declaration}`)
    .join('\n\n');
  return `// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

// AUTOGENERATED by \`npm run generate:public-interfaces\` from pkg/src/_host/_internal/interfaces/${from}.sol.
// DO NOT EDIT — your changes will be overwritten. The list of errors and events is in internal/generatePublicInterfaces.ts.

interface ${interfaceName} {
${body}
}
`;
}

////////////////////////////////////////////////////////////////////////////////

export interface PublicInterfacesResult {
  readonly interfaces: number;
  /** The errors and events written, together. */
  readonly errors: number;
}

/** Wipes and rewrites pkg/src/interfaces. */
export function writePublicInterfaces(): PublicInterfacesResult {
  const rendered = new Map<string, string>();
  let errors = 0;

  for (const [interfaceName, publicInterface] of Object.entries(PUBLIC_ERRORS)) {
    const hostPath = join(HOST_INTERFACES_DIR, `${publicInterface.from}.sol`);
    const source = readFileSync(hostPath, 'utf8');
    const declarations: PublicError[] = [
      ..._pick({ hostPath, source, kind: 'error', names: publicInterface.errors }),
      ..._pick({ hostPath, source, kind: 'event', names: publicInterface.events ?? [] }),
    ];

    rendered.set(interfaceName, _render(interfaceName, publicInterface.from, declarations));
    errors += declarations.length;
  }

  // Rendered in full before anything is wiped, so a failing allowlist leaves the committed files alone.
  rmSync(DEST_DIR, { recursive: true, force: true });
  mkdirSync(DEST_DIR, { recursive: true });
  for (const [interfaceName, source] of rendered) {
    writeFileSync(join(DEST_DIR, `${interfaceName}.sol`), source, 'utf8');
  }
  return { interfaces: rendered.size, errors };
}
