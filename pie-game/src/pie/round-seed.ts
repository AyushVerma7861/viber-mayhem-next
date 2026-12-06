export type CoverLayout = 'classic' | 'shifted';

export function mixSeed(value: number): number {
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return (value ^ (value >>> 16)) >>> 0;
}

export function coverLayoutForSeed(seed: number): CoverLayout {
  return (seed & 1) === 1 ? 'classic' : 'shifted';
}

export function mixNextCoverSeed(seed: number, previous: number, consecutive: number): number {
  if (consecutive >= 2 && coverLayoutForSeed(seed) === coverLayoutForSeed(previous)) {
    return (seed ^ 1) >>> 0;
  }
  return seed >>> 0;
}
