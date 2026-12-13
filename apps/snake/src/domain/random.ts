const modulus = 2_147_483_647;

/** A seed for `nextSeed`, from any number (such as the time): a whole number in 1..2^31-2. */
export const seedFrom = (value: number) => (Math.floor(Math.abs(value)) % (modulus - 1)) + 1;

/** The next seed of a Park-Miller generator; every product stays exact in a double. */
export const nextSeed = (seed: number) => (seed * 16_807) % modulus;

/** A whole number in 0..n-1 and the seed after it. */
export const pick = (seed: number, n: number): readonly [value: number, seed: number] => {
  const next = nextSeed(seed);

  return [Math.floor((next / modulus) * n), next];
};
