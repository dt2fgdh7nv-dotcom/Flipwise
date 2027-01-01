// Materials and geometry building blocks for the 3D model.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
import { blob, edgeShade } from "./textures.js";

const materials = new Map();

export function mat(color, { map = null, rough = 0.8, metal = 0, opacity = 1, emissive = null, bump = 1, env = 1, side = THREE.FrontSide } = {}) {
  const key = `${color}|${map?.uuid}|${rough}|${metal}|${opacity}|${emissive}|${bump}|${env}|${side}`;
  if (!materials.has(key))
    materials.set(
      key,
      new THREE.MeshStandardMaterial({
        color: map ? "#ffffff" : color,
        map,
        bumpMap: map?.userData.bump || null,
        bumpScale: bump,
        normalMap: map?.userData.normal || null,
        roughness: rough,
        metalness: metal,
        envMapIntensity: env,
        side,
        transparent: opacity < 1,
        opacity,
        depthWrite: opacity >= 1,
        emissive: emissive || "#000000",
      }),
    );
  return materials.get(key);
}

/** Textured material: the texture supplies colour and relief. */
export const surface = (map, options) => mat("#fff", { map, ...options });

function scaleUv(geometry, w, h, d, metres) {
  const uv = geometry.attributes.uv;
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  const perFace = uv.count / 6;
  for (let f = 0; f < 6; f++)
    for (let v = 0; v < perFace; v++) {
      const i = f * perFace + v;
      uv.setXY(i, (uv.getX(i) * faces[f][0]) / metres, (uv.getY(i) * faces[f][1]) / metres);
    }
}

export function boxGeometry(w, h, d, metres) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (metres) scaleUv(g, w, h, d, metres);
  return g;
}

/** A box with rounded edges, so that light catches them the way it does on real furniture. */
export function roundedGeometry(w, h, d, radius, metres) {
  const r = Math.min(radius, w / 2.02, h / 2.02, d / 2.02);
  const k = 3, n = 2 * k + 1;
  const g = new THREE.BoxGeometry(w, h, d, n, n, n);
  const size = [w, h, d];
  const pos = g.attributes.position, normal = g.attributes.normal;
  const p = [0, 0, 0], inner = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    p[0] = pos.getX(i);
    p[1] = pos.getY(i);
    p[2] = pos.getZ(i);
    for (let a = 0; a < 3; a++) {
      const half = size[a] / 2;
      const step = Math.round((p[a] / size[a] + 0.5) * n);
      p[a] = step <= k ? -half + r * (step / k) : half - r * ((n - step) / k);
      inner[a] = Math.max(-half + r, Math.min(half - r, p[a]));
    }
    const off = new THREE.Vector3(p[0] - inner[0], p[1] - inner[1], p[2] - inner[2]);
    if (off.lengthSq() > 1e-10) {
      off.normalize();
      normal.setXYZ(i, off.x, off.y, off.z);
      pos.setXYZ(i, inner[0] + off.x * r, inner[1] + off.y * r, inner[2] + off.z * r);
    } else pos.setXYZ(i, p[0], p[1], p[2]);
  }
  if (metres) scaleUv(g, w, h, d, metres);
  return g;
}

function add(parent, geometry, material, x, y, z, { cast = true, receive = true, rx = 0, ry = 0, rz = 0 } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

export const box = (parent, w, h, d, x, y, z, material, options) => add(parent, boxGeometry(w, h, d, material.map?.userData.metres), material, x, y, z, options);

export const soft = (parent, w, h, d, x, y, z, material, radius = 0.02, options) =>
  add(parent, roundedGeometry(w, h, d, radius, material.map?.userData.metres), material, x, y, z, options);

export const cylinder = (parent, rTop, rBottom, h, x, y, z, material, options = {}) =>
  add(parent, new THREE.CylinderGeometry(rTop, rBottom, h, options.segments || 20), material, x, y, z, options);

export const ball = (parent, r, x, y, z, material, options = {}) => {
  const mesh = add(parent, new THREE.SphereGeometry(r, 18, 12), material, x, y, z, options);
  if (options.scale) mesh.scale.set(...options.scale);
  return mesh;
};

/** Turned shapes: vases, lamp shades, basins, toilet bowls, pots. */
export const lathe = (parent, profile, x, y, z, material, options = {}) => {
  const mesh = add(parent, new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 28), material, x, y, z, options);
  if (options.scale) mesh.scale.set(...options.scale);
  return mesh;
};

export const tube = (parent, points, radius, material) =>
  add(parent, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 24, radius, 10), material, 0, 0, 0);

export const ring = (parent, r, thickness, x, y, z, material, options = {}) => {
  const mesh = add(parent, new THREE.TorusGeometry(r, thickness, 10, 28), material, x, y, z, options);
  if (options.scale) mesh.scale.set(...options.scale);
  return mesh;
};

export const plane = (parent, w, d, x, y, z, material, options = {}) => add(parent, new THREE.PlaneGeometry(w, d), material, x, y, z, options);

const flat = new Map();
function shadowMaterial(map, opacity) {
  const key = `${map.uuid}|${opacity}`;
  if (!flat.has(key)) flat.set(key, new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
  return flat.get(key);
}

/** Contact shadow under an object standing on the floor. */
export const contact = (parent, w, d, x, z, opacity = 0.55, y = 0.006) =>
  add(parent, new THREE.PlaneGeometry(w, d), shadowMaterial(blob(), opacity), x, y, z, { cast: false, receive: false, rx: -Math.PI / 2 });

/** Shaded strip on the floor along a wall. `turn` points the dark side at the wall. */
export const wallShade = (parent, length, x, z, turn) => {
  const mesh = add(parent, new THREE.PlaneGeometry(length, 0.45), shadowMaterial(edgeShade(), 0.75), x, 0.004, z, { cast: false, receive: false });
  mesh.rotation.set(-Math.PI / 2, 0, turn);
  return mesh;
};

/** A plane pushed into folds: curtains, duvets, throws. */
export function cloth(parent, w, h, segW, segH, shape, material, options) {
  const g = new THREE.PlaneGeometry(w, h, segW, segH);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = shape(pos.getX(i), pos.getY(i));
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return add(parent, g, material, 0, 0, 0, options);
}

/** Merge everything that never moves into one mesh per material, so phones stay smooth. */
export function bake(group) {
  group.updateMatrixWorld(true);
  const buckets = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const key = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}`;
    if (!buckets.has(key)) buckets.set(key, { mesh: o, parts: [] });
    const geometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    geometry.applyMatrix4(o.matrixWorld);
    buckets.get(key).parts.push(geometry);
    o.geometry.dispose();
  });
  const out = new THREE.Group();
  for (const { mesh, parts } of buckets.values()) {
    const merged = new THREE.BufferGeometry();
    for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2]]) {
      const array = new Float32Array(parts.reduce((sum, p) => sum + p.attributes.position.count * size, 0));
      let offset = 0;
      for (const p of parts) {
        array.set(p.attributes[name].array, offset);
        offset += p.attributes.position.count * size;
      }
      merged.setAttribute(name, new THREE.BufferAttribute(array, size));
    }
    parts.forEach((p) => p.dispose());
    const result = new THREE.Mesh(merged, mesh.material);
    result.castShadow = mesh.castShadow;
    result.receiveShadow = mesh.receiveShadow;
    out.add(result);
  }
  return out;
}
