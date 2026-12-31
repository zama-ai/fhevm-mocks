import { expect } from 'chai';

/**
 * Expects the promise to reject with a message that matches `pattern`, and returns that message.
 */
export async function expectRejectedWith(promise: Promise<unknown>, pattern: RegExp): Promise<string> {
  // chai-as-promised is not typed in this suite; the rejection assertion is spelled out instead.
  let message: string | undefined;
  try {
    await promise;
  } catch (e) {
    message = e instanceof Error ? e.message : String(e);
  }
  if (message === undefined) throw new Error('expected the promise to reject');
  expect(message).to.match(pattern);
  return message;
}
