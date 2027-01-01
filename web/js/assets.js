// Photographed materials and real furniture models (CC0, Poly Haven), downloaded in groups as a home needs them.
// Until a group is in, or if it can't be fetched, the app draws its own simpler versions.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
import { assetUrl } from "./asset-files.js";
import { lean } from "./device.js";
import { materialCache, onReset, scratch, ship, textureCache } from "./gpu.js";
import { again, attempt } from "./retry.js";

const sheets = new Map(), models = {}, loads = new Map(), ready = new Set();
let surfaces = null, reflections = null;

const memo = (cache, key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};
const textures = textureCache(), materials = materialCache(), shapes = new Map(), others = new Map();
onReset(() => others.clear());

const picture = (name) => attempt((n) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`Could not load ${name}`));
  image.src = again(assetUrl(name), n);
}));
const json = (name) => attempt(async (n) => {
  const response = await fetch(again(assetUrl(name), n));
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return response.json();
});

async function fetchGroup(group) {
  const [image, found] = await Promise.all([picture(`${group}.jpg`), group === "view" ? {} : json(`${group}.json`)]);
  sheets.set(group, image);
  if (found.surfaces) ({ surfaces, reflections } = found);
  for (const [name, model] of Object.entries(found.models || {})) models[name] = { ...model, group };
  ready.add(group);
}

export const groupReady = (group) => ready.has(group);
/** Resolves to true once the group is in, or false when it could not be fetched. A later call tries again. */
export function loadGroup(group) {
  if (!loads.has(group))
    loads.set(group, fetchGroup(group).then(() => true, (error) => {
      console.warn("Using drawn versions instead.", error);
      loads.delete(group);
      return false;
    }));
  return loads.get(group);
}
export const assetsReady = () => ready.has("surfaces");

function texture(source, { color = false, flip = false } = {}) {
  const t = new THREE.Texture(source);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = flip;
  t.anisotropy = lean ? 4 : 8;
  t.needsUpdate = true;
  return t;
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** One picture cut from a sheet, drawn on `c`. `paint` may change its pixels. */
function cut(c, group, [x, y, size], paint) {
  const g = c.getContext("2d");
  g.drawImage(sheets.get(group), x, y, size, size, 0, 0, c.width, c.height);
  if (paint) {
    const pixels = g.getImageData(0, 0, c.width, c.height);
    paint(pixels.data);
    g.putImageData(pixels, 0, 0);
  }
  return c;
}
const colourful = (size) => (lean ? Math.min(512, size) : size);
const plain = (size) => (lean ? Math.min(256, size) : size);

const inColour = (hex, strength) => (d) => {
  const base = rgb(hex);
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) d[i + k] = base[k] * (1 + (d[i + k] / 128 - 1) * strength);
};

// The last two sheets of wood and stone that boards and tiles are being cut from.
const patches = new Map();
/** How many metres such a canvas shows, or undefined before the photos are in. */
export const patchMetres = (name) => surfaces?.[name].metres;

/** A photographed surface in any colour, as a canvas to draw from: { canvas, metres }. Null until loaded. */
export function patch(name, hex, strength = 1) {
  if (!surfaces) return null;
  const key = `${name}:${hex}:${strength}`;
  if (!patches.has(key)) {
    const oldest = patches.size >= 2 ? patches.entries().next().value : null;
    if (oldest) patches.delete(oldest[0]);
    const canvas = oldest?.[1] || document.createElement("canvas");
    canvas.width = canvas.height = surfaces[name].map[2] * (lean ? 0.5 : 1);
    canvas.getContext("2d", { willReadFrequently: true });
    patches.set(key, cut(canvas, "surfaces", surfaces[name].map, inColour(hex, strength)));
  }
  return { canvas: patches.get(key), metres: surfaces[name].metres };
}
export function dropPatches() {
  for (const canvas of patches.values()) canvas.width = canvas.height = 0;
  patches.clear();
}

/** The same as a ready texture with its relief. `scale` enlarges the pattern. */
export function photoSurface(name, hex, { strength = 1, scale = 1 } = {}) {
  if (!surfaces) return null;
  const { map, metres } = surfaces[name];
  return memo(textures, `surface:${name}:${hex}:${strength}:${scale}`, () => {
    const t = ship(texture(cut(scratch(colourful(map[2]), undefined, { read: true }), "surfaces", map, inColour(hex, strength)), { color: true }));
    t.userData.metres = metres * scale;
    t.userData.normal = relief(name);
    return t;
  });
}

/** Only the relief of a surface; repeat it `times` across something that is not measured in metres. */
export const relief = (name, times = null) =>
  !surfaces?.[name].normal ? null : memo(textures, `relief:${name}:${times}`, () => {
    const t = ship(texture(cut(scratch(plain(surfaces[name].normal[2])), "surfaces", surfaces[name].normal)));
    if (times) t.repeat.set(...times);
    return t;
  });

/* ------------------------------------------------------------ models */

/** Recolour the parts of a photographed texture that are wood, fabric or ceramic, keeping grain, creases and wear. */
const tinted = (hex, where) => (d) => {
  const counts = (i) => {
    const hi = Math.max(d[i], d[i + 1], d[i + 2]), lo = Math.min(d[i], d[i + 1], d[i + 2]);
    return hi > 10 && (where !== "saturated" || (hi > 60 && (hi - lo) / hi > 0.27));
  };
  const light = (i) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
  let sum = 0, n = 0;
  for (let i = 0; i < d.length; i += 16) if (counts(i)) { sum += light(i); n++; }
  const mean = sum / (n || 1), base = rgb(hex);
  // Near-black originals are mostly noise, so their contrast is held back.
  const strength = Math.min(1, mean / 60);
  for (let i = 0; i < d.length; i += 4) {
    if (!counts(i)) continue;
    const f = Math.max(0.35, Math.min(1.5, 1 + (light(i) / mean - 1) * strength));
    for (let k = 0; k < 3; k++) d[i + k] = base[k] * f;
  }
};

function partMaterial(name, index, colours) {
  const { group, parts } = models[name], part = parts[index];
  const tint = (part.tint && colours[part.tint]) || "";
  return memo(materials, `${name}:${index}:${tint}`, () => {
    if (part.color) return new THREE.MeshStandardMaterial({ color: part.color, roughness: part.rough });
    const own = (kind, spot, size, options, paint) => memo(textures, `${name}:${index}:${kind}`, () => ship(texture(cut(scratch(size(spot[2]), undefined, { read: !!paint }), group, spot, paint), options)));
    const arm = part.arm && own("arm", part.arm, plain);
    return new THREE.MeshStandardMaterial({
      map: own(`map${tint}`, part.map, colourful, { color: true }, tint && tinted(tint, part.where)),
      normalMap: part.normal ? own("normal", part.normal, plain) : null,
      roughnessMap: arm || null,
      metalnessMap: arm || null,
      roughness: arm ? 1 : 0.7,
      metalness: arm ? 1 : 0,
      side: THREE.DoubleSide,
    });
  });
}

/** Unpack a model: one geometry per material, standing on y = 0 and centred on x and z. */
function geometries(name) {
  return memo(shapes, name, () => {
    const { min, size, parts, data } = models[name];
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    models[name].data = null;
    let at = 0;
    const take = (Type, count) => {
      const length = count * Type.BYTES_PER_ELEMENT;
      const array = new Type(bytes.buffer.slice(at, at + length));
      at += length + (length % 2);
      return array;
    };
    return parts.map(({ vertices, indices, uv }) => {
      const p = take(Uint16Array, vertices * 3), t = take(Uint16Array, vertices * 2), index = take(Uint16Array, indices), n = take(Int8Array, vertices * 3);
      const start = [-size[0] / 2, 0, -size[2] / 2];
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(p, (v, i) => start[i % 3] + (v / 65535) * size[i % 3]), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(n, (v) => v / 127), 3));
      g.setAttribute("uv", new THREE.BufferAttribute(Float32Array.from(t, (v, i) => uv[i % 2] + (v / 65535) * (uv[(i % 2) + 2] - uv[i % 2])), 2));
      g.setIndex(new THREE.BufferAttribute(index, 1));
      return g;
    });
  });
}

/**
 * Put a furniture model in `parent`, standing at (x, y, z). Give `h`, or `w` and `d`, to size it in metres; with
 * `stretch` it fills w × h × d exactly. Returns false when the model isn't available, so the caller draws its own.
 */
export function place(parent, name, { x = 0, y = 0, z = 0, turn = 0, w, h, d, stretch = false, colours = {} } = {}) {
  if (!models[name]) return false;
  const [sx, sy, sz] = models[name].size;
  const sideways = Math.round((turn / Math.PI) * 2) % 2 !== 0;
  const [along, deep] = sideways ? [d, w] : [w, d];
  const ratios = [along / sx, h / sy, deep / sz].filter((r) => r > 0);
  const k = ratios.length ? Math.min(...ratios) : 1;
  const group = new THREE.Group();
  group.scale.set(stretch && along ? along / sx : k, stretch && h ? h / sy : k, stretch && deep ? deep / sz : k);
  group.position.set(x, y, z);
  group.rotation.y = turn;
  models[name].parts.forEach((part, i) => {
    const mesh = new THREE.Mesh(geometries(name)[i], partMaterial(name, i, colours));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.shared = true;
    group.add(mesh);
  });
  parent.add(group);
  return true;
}

/* ------------------------------------------------------------ surroundings */

const BRIGHTNESS = 0.78;

/** Light of a real room, for reflections: an equirectangular texture evened out to a fixed brightness. */
export function roomLight() {
  if (!reflections) return null;
  const { width, height, data } = reflections;
  const bytes = atob(data), out = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4, to = ((height - 1 - y) * width + x) * 4, f = 2 ** (bytes.charCodeAt(from + 3) - 128) / 255 * BRIGHTNESS;
      for (let k = 0; k < 3; k++) out[to + k] = bytes.charCodeAt(from + k) * f;
      out[to + 3] = 1;
    }
  const t = new THREE.DataTexture(out, width, height, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

// The view photo covers this band of a full panorama, measured from straight up.
const BAND = { top: 0.24, height: 0.38 };

/** What is outside the windows, painted on the inside of a large ball around the home. */
export const outsideView = () =>
  sheets.has("view") ? memo(others, "view", () => {
    const image = sheets.get("view"), c = scratch(lean ? 2048 : 4096, lean ? 389 : 778);
    c.getContext("2d").drawImage(image, 0, 0, c.width, c.height);
    const geometry = new THREE.SphereGeometry(16, 64, 24, 0, Math.PI * 2, BAND.top * Math.PI, BAND.height * Math.PI);
    return { geometry, map: ship(texture(c, { color: true, flip: true })) };
  }) : null;

/** The same view as a whole panorama with sky above and grass below, for the ray-traced photo. */
export const panorama = () =>
  sheets.has("view") ? memo(others, "panorama", () => {
    const c = scratch(2048, 1024), g = c.getContext("2d");
    g.fillStyle = "#d9e9f2";
    g.fillRect(0, 0, 2048, 512);
    g.fillStyle = "#8ea365";
    g.fillRect(0, 512, 2048, 512);
    g.drawImage(sheets.get("view"), 0, BAND.top * 1024, 2048, BAND.height * 1024);
    const t = texture(c, { color: true, flip: true });
    t.mapping = THREE.EquirectangularReflectionMapping;
    return ship(t);
  }) : null;
