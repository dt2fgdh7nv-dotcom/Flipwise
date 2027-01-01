// Keeps the 3D model small in memory. A texture goes to the graphics chip the moment it is drawn and the drawing is
// reused for the next one; textures and materials that nothing shows any more are thrown away.
let renderer = null;
const textures = [], materials = [], resets = [];
const canvases = new Map();

const cacheIn = (list) => {
  const map = new Map();
  list.push(map);
  return map;
};
export const textureCache = () => cacheIn(textures);
export const materialCache = () => cacheIn(materials);
/** Something else to forget when the graphics chip starts over. */
export const onReset = (forget) => resets.push(forget);

/** Called with a new renderer: whatever was on the previous one is gone. */
export function startOver(next) {
  for (const map of [...textures, ...materials]) map.clear();
  for (const forget of resets) forget();
  renderer = next;
}

/** An empty canvas that is only valid until the next texture is drawn. */
export function scratch(width, height = width, { read = false } = {}) {
  const key = `${width}:${height}:${read}`;
  let c = renderer && canvases.get(key);
  if (!c) {
    c = document.createElement("canvas");
    canvases.set(key, c);
  }
  c.width = width; // setting the size also clears it
  c.height = height;
  c.getContext("2d", { willReadFrequently: read });
  return c;
}

/** Send a texture to the graphics chip now and let go of its picture. */
export function ship(texture) {
  if (!renderer) return texture;
  const { width, height } = texture.image;
  renderer.initTexture(texture);
  texture.source.data = { width, height };
  return texture;
}

const SLOTS = ["map", "bumpMap", "normalMap", "roughnessMap"];
/** Forget what none of `roots` shows, except what was in use a moment ago. */
export function sweep(roots, patience = 1) {
  const live = new Set(), used = new Set();
  for (const root of roots) root?.traverse((o) => { for (const m of [o.material].flat()) if (m) live.add(m); });
  for (const m of live) for (const slot of SLOTS) if (m[slot]) used.add(m[slot]);
  for (const map of materials)
    for (const [key, m] of map) {
      m.userData.idle = live.has(m) ? 0 : (m.userData.idle ?? 0) + 1;
      if (m.userData.idle > patience) {
        m.dispose();
        map.delete(key);
      } else for (const slot of SLOTS) if (m[slot]) used.add(m[slot]);
    }
  for (const map of textures)
    for (const [key, t] of map) {
      if (used.has(t)) continue;
      t.userData.bump?.dispose();
      t.dispose();
      map.delete(key);
    }
  // Give the drawing surfaces back too: phones count them against a small limit of their own.
  for (const c of canvases.values()) c.width = c.height = 0;
  canvases.clear();
}
