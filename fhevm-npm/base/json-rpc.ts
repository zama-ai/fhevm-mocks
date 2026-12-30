import { applyEnvFile } from './test-engine/env-file.ts';
import { isPlainObject } from './test-engine/json.ts';

/** How long one call to an RPC may take. An archive lookup is slower than a call at the head. */
const CALL_LIMIT_MILLISECONDS = 30_000;

export type JsonRpcInput = {
  readonly url: string;
  readonly method: string;
  readonly params: readonly unknown[];
};

/** Sends one JSON-RPC request and returns its `result`. Throws on a transport error or an RPC error. */
export type JsonRpc = (input: JsonRpcInput) => Promise<unknown>;

/**
 * The error a JsonRpc throws when the node answers that the call reverted: the contract refused it, the RPC works.
 */
export class JsonRpcRevertError extends Error {}

/**
 * Sends one JSON-RPC request with fetch. The URL is never printed: it may hold an API key.
 */
export async function fetchJsonRpc(input: JsonRpcInput): Promise<unknown> {
  const response = await fetch(input.url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: input.method,
      params: input.params,
    }),
    signal: AbortSignal.timeout(CALL_LIMIT_MILLISECONDS),
  });

  if (!response.ok) throw new Error(`${input.method}: HTTP ${String(response.status)}`);

  const answer: unknown = await response.json();

  if (!isPlainObject(answer)) throw new Error(`${input.method}: the answer is not a JSON object`);

  if (answer.error !== undefined) {
    const message = String(isPlainObject(answer.error) ? answer.error.message : answer.error);
    const code = isPlainObject(answer.error) ? answer.error.code : undefined;

    // Code 3 is the revert of the execution API; many nodes answer -32000 with "execution reverted" instead.
    if (code === 3 || /execution reverted/i.test(message)) throw new JsonRpcRevertError(`${input.method}: ${message}`);

    throw new Error(`${input.method}: ${message}`);
  }

  return answer.result;
}

/**
 * The environment of the process, completed by `<root>/.env` when it exists, as the test engine does. A copy:
 * the process environment does not change.
 */
export function environmentWithEnvFile(workspaceRoot: string): Readonly<Record<string, string | undefined>> {
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
  };

  applyEnvFile({
    root: workspaceRoot,
    file: undefined,
    environment,
  });

  return environment;
}

export type RpcUrlOfInput = {
  readonly environment: Readonly<Record<string, string | undefined>>;
  /** The name of the variable that holds the RPC URL of a chain id, or undefined when there is none. */
  readonly variableOf: (chainId: number) => string | undefined;
  readonly chainId: number;
};

/**
 * The RPC URL of a chain id from the environment, or undefined when its variable is unknown, unset, or blank.
 */
export function rpcUrlOf(input: RpcUrlOfInput): string | undefined {
  const variable = input.variableOf(input.chainId);
  const url = variable === undefined ? undefined : (input.environment[variable] ?? '').trim();

  return url === undefined || url === '' ? undefined : url;
}

////////////////////////////////////////////////////////////////////////////////
// ABI and hex
////////////////////////////////////////////////////////////////////////////////

export function blockTag(block: number): string {
  return `0x${block.toString(16)}`;
}

export function hexToNumber(value: unknown): number {
  if (typeof value !== 'string' || !/^0x[0-9a-f]+$/i.test(value)) {
    throw new Error(`expected a hex number, got ${JSON.stringify(value)}`);
  }

  return Number.parseInt(value, 16);
}

export function decodeString(value: unknown): string {
  if (typeof value !== 'string' || !/^0x([0-9a-f]{64}){2,}$/i.test(value)) {
    throw new Error(`expected an ABI-encoded string, got ${JSON.stringify(value)}`);
  }

  const bytes = Buffer.from(value.slice(2), 'hex');
  const offset = Number(BigInt(`0x${bytes.subarray(0, 32).toString('hex')}`));
  const length = Number(BigInt(`0x${bytes.subarray(offset, offset + 32).toString('hex')}`));

  return bytes.subarray(offset + 32, offset + 32 + length).toString('utf8');
}
