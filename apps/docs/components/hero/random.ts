/** A seeded random number generator: the same seed always gives the same sequence in [0, 1). */
export const seededRandom = (seed: number) => {
  let state = seed;

  return () => {
    state = (state + 0x6d_2b_79_f5) | 0;

    let t = state;

    t = Math.imul(t ^ (t >>> 15), t | 1);

    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
};
