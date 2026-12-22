// Small deterministic lorem ipsum generator for test data.
const WORDS = (
  "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore " +
  "et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip " +
  "ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla " +
  "pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum"
).split(" ");

// Mulberry32: same seed, same sequence
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Rand = ReturnType<typeof rng>;
export const int = (r: Rand, min: number, max: number) => min + Math.floor(r() * (max - min + 1));
export const pick = <T,>(r: Rand, items: readonly T[]) => items[Math.floor(r() * items.length)];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const words = (r: Rand, n: number) => Array.from({ length: n }, () => pick(r, WORDS)).join(" ");
export const title = (r: Rand, min = 2, max = 4) => words(r, int(r, min, max)).split(" ").map(cap).join(" ");
export const sentence = (r: Rand) => cap(words(r, int(r, 8, 16))) + ".";
export const paragraph = (r: Rand, min = 3, max = 6) =>
  Array.from({ length: int(r, min, max) }, () => sentence(r)).join(" ");
