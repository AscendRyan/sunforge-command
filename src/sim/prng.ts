export type RngState = {
  readonly state: number;
};

export const createRng = (seed: number): RngState => ({
  state: seed >>> 0
});

export const nextRng = (rng: RngState): { readonly rng: RngState; readonly value: number } => {
  let x = rng.state >>> 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return {
    rng: { state: x >>> 0 },
    value: x >>> 0
  };
};

export const randomInt = (
  rng: RngState,
  exclusiveMax: number
): { readonly rng: RngState; readonly value: number } => {
  const next = nextRng(rng);
  return {
    rng: next.rng,
    value: exclusiveMax <= 0 ? 0 : next.value % exclusiveMax
  };
};
