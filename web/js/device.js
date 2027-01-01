// Phones and tablets stop a page that uses too much memory, so they get smaller textures.
const media = (query) => !!globalThis.matchMedia?.(query).matches;
export const lean = media("(pointer: coarse)") || (globalThis.navigator?.deviceMemory ?? 8) <= 4;
export const calm = media("(prefers-reduced-motion: reduce)");
