// Where the photographed materials and models live. The single-file build swaps this module for one with everything inside.
export const assetUrl = (name) => new URL(`../assets/${name}`, import.meta.url).href;
