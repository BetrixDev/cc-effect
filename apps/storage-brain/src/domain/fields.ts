type Mutable<A> = { -readonly [K in keyof A]: A[K] };

/**
 * A copy of `value` with `key` set to `field`. Use it, not a spread, when `field` may be
 * `undefined`: Lua tables hold no nil, so `{ ...value, key: undefined }` keeps the old value on CC,
 * while assigning nil here removes it.
 */
export const withField = <A extends object, K extends keyof A>(value: A, key: K, field: A[K]): A => {
  const copy: Mutable<A> = { ...value };

  copy[key] = field;

  return copy;
};
