/** How long a step takes: 350 ms, 10 ms quicker for each food eaten, never under 200 ms. */
export const stepMillis = (score: number) => Math.max(200, 350 - score * 10);
