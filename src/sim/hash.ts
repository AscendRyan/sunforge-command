const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;

export type HashState = number;

export const startHash = (): HashState => FNV_OFFSET >>> 0;

export const mixHash = (hash: HashState, value: number): HashState => {
  let next = hash >>> 0;
  next ^= value >>> 0;
  next = Math.imul(next, FNV_PRIME) >>> 0;
  return next;
};

export const mixString = (hash: HashState, value: string): HashState => {
  let next = hash;
  for (let i = 0; i < value.length; i += 1) {
    next = mixHash(next, value.charCodeAt(i));
  }
  return next;
};

export const hashToHex = (hash: HashState): string => hash.toString(16).padStart(8, "0");
