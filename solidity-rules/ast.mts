/** A node of the syntax tree that solc writes. Only the fields that the rules read are typed. */
export type AstNode = {
  readonly nodeType: string;
  readonly id: number;
  /** `<first byte>:<length>:<file number>` */
  readonly src: string;
};

export type SourceUnit = AstNode & {
  readonly absolutePath: string;
  readonly nodes: readonly AstNode[];
};

export type ImportDirective = AstNode & {
  readonly absolutePath: string;
  /** The id of the tree of the imported file. */
  readonly sourceUnit: number;
};

export type ContractDefinition = AstNode & {
  readonly name: string;
  readonly abstract: boolean;
  readonly contractKind: 'contract' | 'interface' | 'library';
  readonly nodes: readonly AstNode[];
  /** The contract itself, then its bases, the closest first. */
  readonly linearizedBaseContracts: readonly number[];
};

export type Visibility = 'external' | 'public' | 'internal' | 'private';
export type StateMutability = 'pure' | 'view' | 'nonpayable' | 'payable';

export type VariableDeclaration = AstNode & {
  readonly name: string;
  readonly constant: boolean;
  readonly mutability: 'mutable' | 'immutable' | 'constant';
  readonly visibility: Visibility;
  readonly typeDescriptions: { readonly typeString: string };
  readonly value?: AstNode;
};

export type StructDefinition = AstNode & {
  readonly name: string;
  /** Its NatSpec, without `///`. */
  readonly documentation?: { readonly text: string };
};

export type ModifierInvocation = AstNode & {
  readonly modifierName: { readonly name: string };
};

export type FunctionDefinition = AstNode & {
  readonly name: string;
  readonly kind: 'function' | 'constructor' | 'receive' | 'fallback' | 'freeFunction';
  readonly visibility: Visibility;
  readonly stateMutability: StateMutability;
  readonly virtual: boolean;
  /** Present only when the source says `override`. */
  readonly overrides?: AstNode;
  /** The functions of the bases that this one overrides. */
  readonly baseFunctions?: readonly number[];
  readonly modifiers: readonly ModifierInvocation[];
  readonly parameters: { readonly parameters: readonly VariableDeclaration[] };
  readonly returnParameters: { readonly parameters: readonly VariableDeclaration[] };
  /** Absent when the function is only declared, as in an interface. */
  readonly body?: AstNode & { readonly statements: readonly AstNode[] };
};

export type Literal = AstNode & {
  readonly kind: string;
  readonly value: string;
};

export type FunctionCall = AstNode & {
  readonly expression: AstNode & { readonly name?: string };
  readonly arguments: readonly AstNode[];
};

export type MemberAccess = AstNode & {
  readonly memberName: string;
  readonly expression: AstNode & { readonly name?: string };
};

const _isNode = (value: unknown): value is AstNode =>
  typeof value === 'object' && value !== null && 'nodeType' in value && 'src' in value;

export const isImport = (node: AstNode): node is ImportDirective => node.nodeType === 'ImportDirective';
export const isContract = (node: AstNode): node is ContractDefinition => node.nodeType === 'ContractDefinition';
export const isFunction = (node: AstNode): node is FunctionDefinition => node.nodeType === 'FunctionDefinition';
export const isVariable = (node: AstNode): node is VariableDeclaration => node.nodeType === 'VariableDeclaration';
export const isStruct = (node: AstNode): node is StructDefinition => node.nodeType === 'StructDefinition';
export const isCall = (node: AstNode): node is FunctionCall => node.nodeType === 'FunctionCall';
export const isMemberAccess = (node: AstNode): node is MemberAccess => node.nodeType === 'MemberAccess';
export const isText = (node: AstNode | undefined): node is Literal =>
  node?.nodeType === 'Literal' && (node as Literal).kind === 'string';

/**
 * The node and everything inside it.
 */
export function* walk(node: AstNode): Generator<AstNode> {
  yield node;

  for (const value of Object.values(node).flat()) {
    if (_isNode(value)) yield* walk(value);
  }
}

/**
 * The type as the source writes it, without `memory`, `calldata` or `storage`.
 */
export function typeName(variable: VariableDeclaration): string {
  return variable.typeDescriptions.typeString.replace(/ (?:memory|calldata|storage ref|storage pointer)$/, '');
}
