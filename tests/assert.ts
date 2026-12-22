import { deepStrictEqual, match, rejects } from 'node:assert/strict';

export function assertEquals<T>(actual: T, expected: T, message?: string): void {
  deepStrictEqual(actual, expected, message);
}

export function assertMatch(actual: string, expected: RegExp, message?: string): void {
  match(actual, expected, message);
}

export async function assertRejects(
  fn: () => Promise<unknown>,
  ErrorClass: new (...args: any[]) => Error = Error,
  messageIncludes?: string,
): Promise<void> {
  await rejects(fn, (error: unknown) => {
    return error instanceof Error &&
      error instanceof ErrorClass &&
      (!messageIncludes || error.message.includes(messageIncludes));
  });
}
