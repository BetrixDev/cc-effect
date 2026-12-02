import * as Effect from "effect/Effect";

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCodePoint(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");

/** 256-bit random token, base64url. */
export const generateSecret = Effect.sync(() => toBase64Url(crypto.getRandomValues(new Uint8Array(32))));

/** Short, URL-friendly session id (not a secret). */
export const generateSessionId = Effect.sync(() => toBase64Url(crypto.getRandomValues(new Uint8Array(9))));

/** Constant-time string comparison for tokens; uses only Web Crypto-era APIs so it runs in Bun and Workers. */
export const secretsEqual = (a: string, b: string) => {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = left.length ^ right.length;

  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    diff |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }

  return diff === 0;
};
