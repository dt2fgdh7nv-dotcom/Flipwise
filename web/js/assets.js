// Photographed materials and real furniture models (CC0, Poly Haven). Loaded once; until then, and if it
// fails, the app draws its own simpler versions.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
import { assetUrl } from "./asset-files.js";

let info = null, loading = null;
const images = new Map(), cache = new Map();

const memo = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

async function loadImage(name) {
  const image = new Image();
  image.src = assetUrl(name);
  await image.decode();
  images.set(name, image);
}

export const assetsReady = () => !!info;

/** Resolves to true when everything is in, false when it could not be loaded. */
export function loadAssets() {
  return (loading ??= (async () => {
    try {
      const response = await fetch(assetUrl("assets.json"));
      if (!response.ok) throw new Error(`Assets: ${response.status}`);
      const found = await response.json();
      const names = new Set(["view.jpg"]);
      for (const [name, s] of Object.entries(found.surfaces)) [`${name}.jpg`, s.normal && `${name}-n.jpg`].forEach((n) => n && names.add(n));
      for (const m of Object.values(found.models)) for (const p of m.parts) [p.map, p.normal, p.arm].forEach((n) => n && names.add(n));
      await Promise.all([...names].map(loadImage));
      info = found;
      return true;
    } catch (e) {
      console.warn("Photographed materials did not load; using drawn ones.", e);
      return false;
    }
  })());
}

function texture(source, { color = false, flip = false, repeat = true } = {}) {
  const t = new THREE.Texture(source);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = flip;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function repaint(image, paint) {
  const c = document.createElement("canvas");
  c.width = image.naturalWidth;
  c.height = image.naturalHeight;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  const pixels = g.getImageData(0, 0, c.width, c.height);
  paint(pixels.data);
  g.putImageData(pixels, 0, 0);
  return c;
}

/** A photographed surface in any colour, as a canvas: { canvas, metres }. Null until loaded. */
export function patch(name, hex, strength = 1) {
  if (!info) return null;
  const canvas = memo(`patch:${name}:${hex}:${strength}`, () => repaint(images.get(`${name}.jpg`), (d) => {
    const base = rgb(hex);
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) d[i + k] = base[k] * (1 + (d[i + k] / 128 - 1) * strength);
  }));
  return { canvas, metres: info.surfaces[name].metres };
}

/** The same as a ready texture with its relief. `scale` enlarges the pattern. */
export function photoSurface(name, hex, { strength = 1, scale = 1 } = {}) {
  const found = patch(name, hex, strength);
  return found && memo(`surface:${name}:${hex}:${strength}:${scale}`, () => {
    const t = texture(found.canvas, { color: true });
    t.userData.metres = found.metres * scale;
    t.userData.normal = relief(name);
    return t;
  });
}

/** Only the relief of a surface; repeat it `times` across something that is not measured in metres. */
export const relief = (name, times = null) =>
  !info?.surfaces[name].normal ? null : memo(`relief:${name}:${times}`, () => {
    const t = texture(images.get(`${name}-n.jpg`));
    if (times) t.repeat.set(...times);
    return t;
  });

/* ------------------------------------------------------------ models */

/** Recolour the parts of a photographed texture that are wood, fabric or ceramic, keeping grain, creases and wear. */
function tinted(name, hex, where) {
  return repaint(images.get(name), (d) => {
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
  });
}

function partMaterial(part, colours) {
  const tint = part.tint && colours[part.tint];
  return memo(`part:${part.map || part.color}:${tint || ""}`, () => {
    if (part.color) return new THREE.MeshStandardMaterial({ color: part.color, roughness: part.rough });
    const arm = part.arm && memo(`image:${part.arm}`, () => texture(images.get(part.arm)));
    return new THREE.MeshStandardMaterial({
      map: memo(`map:${part.map}:${tint || ""}`, () => texture(tint ? tinted(part.map, tint, part.where) : images.get(part.map), { color: true })),
      normalMap: part.normal ? memo(`image:${part.normal}`, () => texture(images.get(part.normal))) : null,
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
  return memo(`model:${name}`, () => {
    const { min, size, parts, data } = info.models[name];
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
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
 * `stretch` it fills w × h × d exactly. Returns false when models aren't available, so the caller draws its own.
 */
export function place(parent, name, { x = 0, y = 0, z = 0, turn = 0, w, h, d, stretch = false, colours = {} } = {}) {
  if (!info) return false;
  const [sx, sy, sz] = info.models[name].size;
  const sideways = Math.round((turn / Math.PI) * 2) % 2 !== 0;
  const [along, deep] = sideways ? [d, w] : [w, d];
  const ratios = [along / sx, h / sy, deep / sz].filter((r) => r > 0);
  const k = ratios.length ? Math.min(...ratios) : 1;
  const group = new THREE.Group();
  group.scale.set(stretch && along ? along / sx : k, stretch && h ? h / sy : k, stretch && deep ? deep / sz : k);
  group.position.set(x, y, z);
  group.rotation.y = turn;
  info.models[name].parts.forEach((part, i) => {
    const mesh = new THREE.Mesh(geometries(name)[i], partMaterial(part, colours));
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  });
  parent.add(group);
  return true;
}

/* ------------------------------------------------------------ surroundings */

const BRIGHTNESS = 0.78;

/** Light of a real room, for reflections: an equirectangular texture evened out to a fixed brightness. */
export const roomLight = () =>
  info && memo("light", () => {
    const { width, height, data } = info.reflections;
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
  });

// The view photo covers this band of a full panorama, measured from straight up.
const BAND = { top: 0.24, height: 0.38 };

/** What is outside the windows, painted on the inside of a large ball around the home. */
export const outsideView = () =>
  info && memo("view", () => {
    const geometry = new THREE.SphereGeometry(16, 64, 24, 0, Math.PI * 2, BAND.top * Math.PI, BAND.height * Math.PI);
    return { geometry, map: texture(images.get("view.jpg"), { color: true, flip: true }) };
  });

/** The same view as a whole panorama with sky above and grass below, for the ray-traced photo. */
export const panorama = () =>
  info && memo("panorama", () => {
    const c = document.createElement("canvas");
    c.width = 2048;
    c.height = 1024;
    const g = c.getContext("2d");
    g.fillStyle = "#d9e9f2";
    g.fillRect(0, 0, 2048, 512);
    g.fillStyle = "#8ea365";
    g.fillRect(0, 512, 2048, 512);
    g.drawImage(images.get("view.jpg"), 0, BAND.top * 1024, 2048, BAND.height * 1024);
    const t = texture(c, { color: true, flip: true });
    t.mapping = THREE.EquirectangularReflectionMapping;
    return t;
  });
