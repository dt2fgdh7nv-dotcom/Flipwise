// 3D model of a floor plan: "today" and "after renovation" built from the same geometry.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
import { WALL_H } from "./layout.js";
import { planks, herringbone, speckle, wallpaper, tiles } from "./textures.js";

const T = 0.06; // wall thickness per room side
const INTERIOR_CUT = 1.15;
const STUB = 0.14;

export const STYLES = {
  nordic: { label: "Scandinavian", wall: "#f4f2ec", accent: "#aebfb2", cabinet: "#f7f5f0", counter: "#c7a877", door: "#f5f3ee", fabric: "#a7b3af", wood: "#c9a374", metal: "#2d3131", floor: () => planks("#caa97c"), tile: () => tiles("#d5d8d5", "#a9aeab", { n: 2, metres: 1.2, jitter: 4 }) },
  modern: { label: "Modern dark", wall: "#dcdedc", accent: "#36474d", cabinet: "#2e393c", counter: "#dedbd3", door: "#3a3f41", fabric: "#505c66", wood: "#6f5138", metal: "#17191a", floor: () => planks("#6d4f37", { rows: 8 }), tile: () => tiles("#6f7578", "#54595b", { n: 2, metres: 1.2, jitter: 5 }) },
  classic: { label: "Classic Finnish", wall: "#efe7d3", accent: "#5d7b69", cabinet: "#e9e2cd", counter: "#7a5236", door: "#f6f1e2", fabric: "#8a4638", wood: "#a9774a", metal: "#b08d4f", floor: () => herringbone("#ac7c4e"), tile: () => tiles("#eae7de", "#b9b4a6", { n: 6, metres: 0.9, jitter: 5 }) },
};

const OLD = { wall: "#d9cca2", cabinet: "#8b6440", counter: "#b3a58a", door: "#b48a5c", fabric: "#86685a", wood: "#8a6038", metal: "#9b9a93", white: "#e6dfca" };

const materials = new Map();
function mat(color, { map = null, rough = 0.85, metal = 0, opacity = 1, emissive = null } = {}) {
  const key = `${color}|${map?.uuid}|${rough}|${metal}|${opacity}|${emissive}`;
  if (!materials.has(key))
    materials.set(key, new THREE.MeshStandardMaterial({ color: map ? "#ffffff" : color, map, roughness: rough, metalness: metal, transparent: opacity < 1, opacity, emissive: emissive || "#000000", emissiveIntensity: emissive ? 1 : 0 }));
  return materials.get(key);
}

/** Box whose texture keeps a real-world size regardless of the box dimensions. */
function boxGeometry(w, h, d, metres) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (metres) {
    const uv = g.attributes.uv;
    const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++)
      for (let v = 0; v < 4; v++) uv.setXY(f * 4 + v, (uv.getX(f * 4 + v) * faces[f][0]) / metres, (uv.getY(f * 4 + v) * faces[f][1]) / metres);
  }
  return g;
}

function box(parent, w, h, d, x, y, z, material, { shadow = true } = {}) {
  const mesh = new THREE.Mesh(boxGeometry(w, h, d, material.map?.userData.metres), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cylinder(parent, r, h, x, y, z, material) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

/* ---------------------------------------------------------------- rooms */

function surfaces(room, has, style) {
  const s = STYLES[style];
  const wet = room.type === "bathroom";
  const dry = !wet && room.type !== "sauna";
  let floor;
  if (wet) floor = has("bathroom") ? mat("#fff", { map: s.tile(), rough: 0.5 }) : mat("#fff", { map: tiles("#c3a983", "#8f7c5e", { n: 9 }), rough: 0.6 });
  else if (room.type === "sauna") floor = mat("#fff", { map: tiles(has("sauna") ? "#6d7173" : "#a08a6b", "#5c5344", { n: 6 }) });
  else if (room.type === "balcony") floor = has("balcony") ? mat("#fff", { map: planks(s.wood, { rows: 12 }) }) : mat("#fff", { map: speckle("#9a9a92") });
  else if (has("floor")) floor = mat("#fff", { map: s.floor(), rough: 0.6 });
  else if (room.type === "kitchen" || room.type === "hall") floor = mat("#fff", { map: speckle("#b59f72") });
  else floor = mat("#fff", { map: planks("#8f5f33", { spread: 26, rows: 14, worn: true }), rough: 0.9 });

  let wall;
  if (wet) wall = has("bathroom") ? mat("#fff", { map: s.tile(), rough: 0.4 }) : mat("#fff", { map: tiles("#dcc9a2", "#a8956f", { n: 8 }), rough: 0.5 });
  else if (room.type === "sauna") wall = mat("#fff", { map: planks(has("sauna") ? "#d2a96f" : "#7d5733", { rows: 12, worn: !has("sauna") }) });
  else if (dry && has("paint")) wall = mat(s.wall);
  else if (room.type === "living" || room.type === "bedroom") wall = mat("#fff", { map: wallpaper("#d8c99b", "rgba(140,105,60,0.35)") });
  else wall = mat(OLD.wall);
  const accent = dry && has("paint") && (room.type === "living" || room.type === "bedroom") ? mat(s.accent) : wall;
  return { floor, wall, accent };
}

function sides(room) {
  return [
    { side: "back", axis: "x", from: room.x, to: room.x + room.w, at: room.z + T / 2, normal: [0, -1], edge: room.z },
    { side: "front", axis: "x", from: room.x, to: room.x + room.w, at: room.z + room.d - T / 2, normal: [0, 1], edge: room.z + room.d },
    { side: "left", axis: "z", from: room.z, to: room.z + room.d, at: room.x + T / 2, normal: [-1, 0], edge: room.x },
    { side: "right", axis: "z", from: room.z, to: room.z + room.d, at: room.x + room.w - T / 2, normal: [1, 0], edge: room.x + room.w },
  ];
}

const isExterior = (s, plan) =>
  (s.side === "back" && s.edge < 0.01) || (s.side === "left" && s.edge < 0.01) || (s.side === "front" && Math.abs(s.edge - plan.depth) < 0.01) || (s.side === "right" && Math.abs(s.edge - plan.width) < 0.01);

/** Walls are split around doors and windows. Each piece remembers its height range so it can be cut away. */
function buildWalls(group, room, plan, look, pieces) {
  for (const s of sides(room)) {
    const exterior = isExterior(s, plan);
    const material = s.side === "back" ? look.accent : look.wall;
    const openings = [
      ...room.doors.filter((d) => d.side === s.side).map((d) => ({ a: d.at - d.width / 2, b: d.at + d.width / 2, kind: "door", door: d })),
      ...room.windows.filter((w) => w.side === s.side).map((w) => ({ a: w.at - w.width / 2, b: w.at + w.width / 2, kind: "window" })),
    ].sort((p, q) => p.a - q.a);
    const piece = (a, b, y0, y1, m, thickness = T, offset = 0) => {
      if (b - a < 0.005 || y1 - y0 < 0.005) return;
      const len = b - a, mid = (a + b) / 2, h = y1 - y0;
      const mesh = s.axis === "x" ? box(group, len, h, thickness, mid, y0 + h / 2, s.at + offset, m) : box(group, thickness, h, len, s.at + offset, y0 + h / 2, mid, m);
      pieces.push({ mesh, y0, y1, h, exterior, normal: s.normal });
    };
    let cursor = s.from;
    for (const o of openings) {
      piece(cursor, o.a, 0, WALL_H, material);
      if (o.kind === "door") piece(o.a, o.b, 2.1, WALL_H, material);
      else {
        piece(o.a, o.b, 0, 0.85, material);
        piece(o.a, o.b, 2.15, WALL_H, material);
        piece(o.a, o.b, 0.85, 2.15, mat("#bfe0ee", { opacity: 0.35, rough: 0.1 }), 0.02);
        const frame = mat("#f4f2ec");
        piece(o.a, o.b, 0.83, 0.9, frame, 0.1);
        piece(o.a, o.b, 2.1, 2.16, frame, 0.1);
        for (const x of [o.a, (o.a + o.b) / 2 - 0.02, o.b - 0.04]) piece(x, x + 0.04, 0.9, 2.1, frame, 0.08);
      }
      cursor = o.b;
    }
    piece(cursor, s.to, 0, WALL_H, material);
  }
}

function buildDoors(group, room, has, style, pieces) {
  const s = STYLES[style];
  for (const d of room.doors) {
    if (d.noLeaf || d.width > 1.2) continue;
    const side = sides(room).find((x) => x.side === d.side);
    const renewed = has("door") && d.to !== "entry";
    const material = mat(d.to === "entry" ? (renewed ? s.door : "#6f4c30") : renewed ? s.door : OLD.door, { rough: 0.6 });
    const hinge = new THREE.Group();
    const inward = side.side === "back" || side.side === "left" ? 1 : -1;
    const start = d.at - d.width / 2;
    if (side.axis === "x") hinge.position.set(start, 0, side.at);
    else {
      hinge.position.set(side.at, 0, start);
      hinge.rotation.y = -Math.PI / 2;
    }
    const leaf = box(hinge, d.width - 0.04, 2.05, 0.045, d.width / 2, 1.025, 0, material);
    box(hinge, 0.09, 0.03, 0.09, d.width - 0.14, 1.0, 0, mat(renewed ? s.metal : OLD.metal, { metal: 0.6, rough: 0.35 }));
    if (d.to !== "entry") hinge.rotation.y += (side.axis === "x" ? -inward : inward) * 1.25;
    group.add(hinge);
    pieces.push({ mesh: leaf, y0: 0, y1: 2.05, h: 2.05, door: true });
  }
}

/* ---------------------------------------------------------------- furniture */

// Furniture is illustrative (for scale and atmosphere). Fixtures change with the renovation.
function furnish(group, room, has, style, after) {
  const s = STYLES[style];
  const { x, z, w, d } = room;
  const cx = x + w / 2, cz = z + d / 2;
  const fabric = mat(after ? s.fabric : OLD.fabric);
  const wood = mat(after ? s.wood : OLD.wood, { rough: 0.6 });
  const metal = mat(after ? s.metal : OLD.metal, { metal: 0.5, rough: 0.4 });
  const linen = mat(after ? "#f3f0e8" : "#cfc3a8");

  if (room.type === "living") {
    const len = Math.min(2.3, d * 0.62);
    const sx = x + 0.55;
    box(group, 0.9, 0.22, len, sx, 0.31, cz, fabric);
    box(group, 0.22, 0.42, len, x + 0.21, 0.62, cz, fabric);
    for (const e of [-1, 1]) box(group, 0.9, 0.34, 0.18, sx, 0.46, cz + (e * len) / 2, fabric);
    for (const e of [-0.28, 0.28]) box(group, 0.62, 0.13, len * 0.44, sx + 0.06, 0.48, cz + e * len, mat(after ? "#d8d3c6" : "#9b7f63"));
    box(group, w * 0.46, 0.012, Math.min(2.2, d * 0.66), x + w * 0.4, 0.012, cz, mat(after ? "#d9d2c2" : "#7b4334"), { shadow: false });
    box(group, 0.6, 0.06, 1.0, x + 1.55, 0.4, cz, wood);
    for (const [ox, oz] of [[-0.24, -0.42], [0.24, -0.42], [-0.24, 0.42], [0.24, 0.42]]) box(group, 0.05, 0.37, 0.05, x + 1.55 + ox, 0.19, cz + oz, metal);
    if (w > 3.2) {
      box(group, 0.4, 0.45, Math.min(1.7, d * 0.5), x + w - 0.28, 0.23, cz, wood);
      box(group, 0.05, 0.62, Math.min(1.2, d * 0.36), x + w - 0.2, 0.9, cz, after ? mat("#111416", { rough: 0.25 }) : mat("#3a352f"));
    }
    cylinder(group, 0.16, 0.3, x + w - 0.35, 0.15, z + d - 0.4, mat(after ? "#e7e3da" : "#a2683f"));
    const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), mat("#4f7453"));
    leaves.position.set(x + w - 0.35, 0.65, z + d - 0.4);
    leaves.castShadow = true;
    group.add(leaves);
  }

  if (room.type === "bedroom") {
    const bw = Math.min(1.6, w - 0.7), bl = Math.min(2.0, d - 1.1);
    const bz = z + 0.15 + bl / 2;
    box(group, bw, 0.3, bl, cx, 0.22, bz, wood);
    box(group, bw - 0.06, 0.2, bl - 0.06, cx, 0.47, bz, linen);
    box(group, bw - 0.04, 0.05, bl * 0.62, cx, 0.59, bz + bl * 0.18, mat(after ? s.accent : "#9a5d4a"));
    for (const e of [-0.24, 0.24]) box(group, bw * 0.38, 0.12, 0.34, cx + e * bw, 0.62, z + 0.42, linen);
    box(group, bw + 0.08, 0.9, 0.07, cx, 0.5, z + 0.14, wood);
    box(group, Math.min(1.2, w - 0.4), 2.1, 0.55, x + w - 0.1 - Math.min(1.2, w - 0.4) / 2, 1.05, z + d - 0.36, mat(after ? s.cabinet : OLD.cabinet, { rough: 0.6 }));
  }

  if (room.type === "kitchen") {
    const renewed = has("kitchen") || has("refresh");
    const front = mat(renewed ? s.cabinet : OLD.cabinet, { rough: 0.55 });
    const counter = mat(renewed ? s.counter : OLD.counter, { rough: 0.4 });
    const handle = mat(renewed ? s.metal : OLD.metal, { metal: 0.7, rough: 0.3 });
    const appliance = mat(has("kitchen") ? "#c9ccce" : OLD.white, has("kitchen") ? { metal: 0.75, rough: 0.3 } : {});
    const run = Math.min(3.6, Math.max(1.8, w - 0.3));
    const fw = 0.6;
    const cw = Math.max(0.8, run - fw);
    const left = x + T + 0.02;
    const zc = z + T + 0.31;
    box(group, cw, 0.82, 0.6, left + cw / 2, 0.45, zc, front);
    box(group, cw + 0.02, 0.04, 0.64, left + cw / 2, 0.88, zc + 0.01, counter);
    const doors = Math.max(2, Math.round(cw / 0.55));
    for (let i = 0; i < doors; i++) {
      const dx = left + (cw / doors) * (i + 0.5);
      box(group, cw / doors - 0.03, 0.74, 0.015, dx, 0.45, zc + 0.305, front);
      box(group, renewed ? 0.2 : 0.07, 0.022, 0.025, dx, 0.76, zc + 0.325, handle);
      box(group, cw / doors - 0.02, 0.68, 0.35, dx, 1.76, z + T + 0.18, front);
    }
    box(group, cw, 0.5, 0.012, left + cw / 2, 1.16, z + T + 0.008, renewed ? mat("#fff", { map: s.tile(), rough: 0.35 }) : mat("#fff", { map: tiles("#cbb07c", "#8b7750", { n: 5, metres: 0.6 }) }), { shadow: false });
    box(group, 0.5, 0.012, 0.42, left + cw * 0.28, 0.907, zc, mat("#9ea3a5", { metal: 0.8, rough: 0.3 }));
    cylinder(group, 0.018, 0.28, left + cw * 0.28, 1.04, zc - 0.22, handle);
    box(group, 0.56, 0.012, 0.5, left + cw * 0.72, 0.906, zc, mat(has("kitchen") ? "#141617" : "#d8d2bf", { rough: 0.2 }));
    for (const [ox, oz] of [[-0.14, -0.11], [0.14, -0.11], [-0.14, 0.11], [0.14, 0.11]]) cylinder(group, 0.085, 0.008, left + cw * 0.72 + ox, 0.916, zc + oz, mat("#2a2d2f"));
    box(group, fw, has("kitchen") ? 2.1 : 1.55, 0.62, left + cw + fw / 2, has("kitchen") ? 1.05 : 0.78, zc, appliance);
    box(group, 0.025, 0.45, 0.04, left + cw + 0.07, 1.15, zc + 0.33, handle);
    if (d > 1.9) {
      const tx = x + w - 0.75, tz = z + d - 0.55;
      cylinder(group, 0.4, 0.035, tx, 0.74, tz, wood);
      cylinder(group, 0.04, 0.72, tx, 0.36, tz, metal);
      for (const e of [-0.52, 0.42]) {
        box(group, 0.38, 0.05, 0.38, tx + e, 0.45, tz, wood);
        box(group, 0.04, 0.4, 0.38, tx + e + (e < 0 ? -0.18 : 0.18), 0.66, tz, wood);
        box(group, 0.3, 0.42, 0.3, tx + e, 0.21, tz, metal);
      }
    }
  }

  if (room.type === "bathroom") {
    const renewed = has("bathroom") || has("fixtures");
    const porcelain = mat(renewed ? "#fbfbf9" : "#e4dab8", { rough: 0.25 });
    const chrome = mat(renewed ? s.metal : OLD.metal, { metal: 0.8, rough: 0.25 });
    box(group, 0.4, 0.4, 0.5, x + 0.4, 0.22, z + 0.42, porcelain);
    box(group, 0.42, 0.42, 0.18, x + 0.4, 0.62, z + 0.17, porcelain);
    const vx = x + Math.min(w - 0.4, 1.05);
    box(group, 0.6, renewed ? 0.4 : 0.14, 0.45, vx, renewed ? 0.6 : 0.8, z + 0.29, renewed ? mat(s.wood, { rough: 0.6 }) : porcelain);
    box(group, 0.62, 0.08, 0.47, vx, 0.86, z + 0.3, porcelain);
    box(group, renewed ? 0.62 : 0.4, renewed ? 0.8 : 0.5, 0.02, vx, 1.5, z + T + 0.02, mat("#b8d3da", { metal: 0.9, rough: 0.08 }), { shadow: false });
    cylinder(group, 0.015, 0.16, vx, 0.98, z + 0.13, chrome);
    if (renewed) {
      box(group, 0.02, 1.95, 0.8, x + w - 0.85, 0.98, z + d - 0.46, mat("#cfe7ee", { opacity: 0.22, rough: 0.05 }), { shadow: false });
      box(group, 0.03, 1.95, 0.03, x + w - 0.85, 0.98, z + d - 0.86, chrome);
      cylinder(group, 0.012, 1.1, x + w - 0.12, 1.45, z + d - 0.45, chrome);
      cylinder(group, 0.1, 0.02, x + w - 0.2, 2.02, z + d - 0.45, chrome);
    } else {
      box(group, 0.72, 0.5, Math.min(1.5, d - 0.2), x + w - 0.43, 0.27, cz, porcelain);
      box(group, 0.58, 0.02, Math.min(1.34, d - 0.36), x + w - 0.43, 0.53, cz, mat("#c9bd97"));
      box(group, 0.02, 1.3, 0.9, x + w - 0.8, 1.35, cz, mat("#c88d74", { opacity: 0.55 }), { shadow: false });
    }
  }

  if (room.type === "sauna") {
    const bench = mat("#fff", { map: planks(has("sauna") ? "#dfbd86" : "#86603a", { rows: 16, worn: !has("sauna") }) });
    box(group, w - 0.16, 0.06, 0.6, cx, 0.9, z + 0.38, bench);
    box(group, w - 0.16, 0.06, 0.45, cx, 0.46, z + 0.9, bench);
    for (const e of [-1, 1]) box(group, 0.07, 0.87, 0.55, cx + e * (w / 2 - 0.14), 0.44, z + 0.38, bench);
    box(group, 0.42, 0.62, 0.36, x + w - 0.33, 0.34, z + d - 0.34, mat(has("sauna") ? "#222526" : "#6b655c", { metal: 0.6, rough: 0.45 }));
    for (let i = 0; i < 9; i++) {
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.07), mat("#55514c", { rough: 1 }));
      stone.position.set(x + w - 0.45 + (i % 3) * 0.12, 0.7, z + d - 0.44 + Math.floor(i / 3) * 0.1);
      group.add(stone);
    }
  }

  if (room.type === "hall") {
    box(group, Math.min(0.9, w * 0.35), 0.45, 0.35, x + w - 0.6, 0.23, z + 0.26, wood);
    box(group, Math.min(1.0, w * 0.4), 0.05, 0.28, x + w - 0.6, 1.7, z + 0.22, wood);
    for (const e of [-0.25, 0.05, 0.3]) box(group, 0.16, 0.6, 0.1, x + w - 0.6 + e, 1.38, z + 0.18, mat(e > 0 ? "#3d5563" : "#8a6f55"));
  }

  if (room.type === "balcony") {
    const rail = mat(has("balcony") ? "#2d3131" : "#8d8c84", { metal: 0.5, rough: 0.5 });
    box(group, w, 0.06, 0.05, cx, 1.05, z + d - 0.03, rail);
    for (const e of [x + 0.03, x + w - 0.03]) box(group, 0.05, 0.06, d, e, 1.05, cz, rail);
    for (let px = x + 0.1; px < x + w; px += 0.22) box(group, 0.03, 1.0, 0.03, px, 0.52, z + d - 0.03, rail);
    cylinder(group, 0.28, 0.03, x + w - 0.55, 0.62, cz, wood);
    cylinder(group, 0.03, 0.6, x + w - 0.55, 0.31, cz, rail);
    box(group, 0.4, 0.05, 0.4, x + w - 1.15, 0.43, cz, wood);
  }

  if (has("lights")) {
    const glow = mat("#fff4d6", { emissive: "#a8926a" });
    cylinder(group, 0.01, 0.22, cx, WALL_H - 0.11, cz, mat(s.metal));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 14), glow);
    lamp.position.set(cx, WALL_H - 0.3, cz);
    group.add(lamp);
    const light = new THREE.PointLight("#ffd9a0", 1.2, 4.5, 1.6);
    light.position.set(cx, WALL_H - 0.5, cz);
    group.add(light);
  }
}

function buildModel(plan, scope, style, after) {
  const group = new THREE.Group();
  const pieces = [];
  const floors = [];
  const ceilings = [];
  for (const room of plan.rooms) {
    const has = (pkg) => after && !!scope[room.id]?.[pkg];
    const look = surfaces(room, has, style);
    const floor = box(group, room.w, 0.08, room.d, room.x + room.w / 2, -0.04, room.z + room.d / 2, look.floor, { shadow: false });
    floor.userData.roomId = room.id;
    floors.push(floor);
    if (!room.outdoor) {
      buildWalls(group, room, plan, look, pieces);
      buildDoors(group, room, has, style, pieces);
    }
    furnish(group, room, has, style, after);
    if (!room.outdoor) {
      const color = has("paint") || has("bathroom") ? "#f6f5f0" : "#d9d1b6";
      const ceiling = box(group, room.w, 0.04, room.d, room.x + room.w / 2, WALL_H + 0.02, room.z + room.d / 2, mat(color, { emissive: color === "#f6f5f0" ? "#4a4944" : "#3a362b" }), { shadow: false });
      ceiling.receiveShadow = false;
      ceilings.push(ceiling);
    }
  }
  box(group, plan.width + 0.14, 0.18, plan.depth + 0.14, plan.width / 2, -0.17, plan.depth / 2, mat("#8c928d"), { shadow: false });
  group.position.set(-plan.width / 2, 0, -plan.depth / 2);
  return { group, pieces, floors, ceilings };
}

const disposeModel = (model) => model?.group.traverse((o) => o.geometry?.dispose());

/* ---------------------------------------------------------------- viewer */

export class Studio3D {
  constructor(container, { onSelect, onFrame, width, height } = {}) {
    this.container = container;
    this.onSelect = onSelect;
    this.onFrame = onFrame;
    this.fixed = width ? { width, height } : null;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(this.fixed ? 1 : Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.05, 200);
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#8b8f86", 2.1));
    const sun = (this.sun = new THREE.DirectionalLight("#fff3df", 2.0));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun, sun.target);

    this.view = "dollhouse";
    this.mode = "after";
    this.split = 0.5;
    this.orbit = { azimuth: 0.42, polar: 0.82, zoom: 1 };
    this.look = { yaw: 0, pitch: -0.12 };
    this.walkRoom = null;
    this.selected = null;
    this.position = new THREE.Vector3(6, 8, 10);
    this.target = new THREE.Vector3();
    this.reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    this.bindPointer();
    if (!this.fixed) {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(container);
    }
    this.resize();
  }

  setModel(plan, project) {
    const first = !this.plan || this.plan.width !== plan.width || this.plan.depth !== plan.depth;
    this.plan = plan;
    for (const m of [this.before, this.after]) {
      if (m) this.scene.remove(m.group);
      disposeModel(m);
    }
    this.before = buildModel(plan, project.scope, project.style, false);
    this.after = buildModel(plan, project.scope, project.style, true);
    this.scene.add(this.before.group, this.after.group);
    const r = Math.hypot(plan.width, plan.depth) / 2 + 1;
    Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 40 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.position.set(r * 0.5, 11, r * 0.9);
    this.setSelected(this.selected);
    if (first) this.jump();
    this.invalidate();
  }

  setView(view, roomId) {
    this.view = view;
    if (view === "walk") {
      const room = this.plan.rooms.find((r) => r.id === (roomId || this.selected) && !r.outdoor) || this.plan.rooms.find((r) => r.type === "kitchen");
      this.walkRoom = room.id;
      this.look = { yaw: room.type === "kitchen" ? 0.35 : room.w > room.d ? Math.PI / 2 : 0, pitch: -0.2 };
    }
    this.invalidate();
  }
  setMode(mode) { this.mode = mode; this.invalidate(); }
  setSplit(split) { this.split = split; this.invalidate(); }

  setSelected(id) {
    this.selected = id;
    if (this.outline) {
      this.scene.remove(this.outline);
      this.outline.geometry.dispose();
      this.outline = null;
    }
    const room = this.plan?.rooms.find((r) => r.id === id);
    if (room) {
      const geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(room.w - 0.14, 0.04, room.d - 0.14));
      this.outline = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: "#0d9488", depthTest: false }));
      this.outline.position.set(room.x + room.w / 2 - this.plan.width / 2, 0.05, room.z + room.d / 2 - this.plan.depth / 2);
      this.outline.renderOrder = 5;
      this.scene.add(this.outline);
    }
    this.invalidate();
  }

  resize() {
    const width = this.fixed?.width || this.container.clientWidth;
    const height = this.fixed?.height || this.container.clientHeight;
    if (!width || !height) return;
    this.size = { width, height };
    this.renderer.setSize(width, height, !this.fixed);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  goal() {
    const p = this.plan;
    if (this.view === "walk") {
      const room = p.rooms.find((r) => r.id === this.walkRoom);
      const cx = room.x + room.w / 2 - p.width / 2, cz = room.z + room.d / 2 - p.depth / 2;
      const back = Math.min(room.w, room.d) * 0.34;
      const dir = new THREE.Vector3(-Math.sin(this.look.yaw) * Math.cos(this.look.pitch), Math.sin(this.look.pitch), -Math.cos(this.look.yaw) * Math.cos(this.look.pitch));
      const position = new THREE.Vector3(cx - dir.x * back, 1.6, cz - dir.z * back);
      return { position, target: position.clone().add(dir), fov: 82 };
    }
    const fov = 34;
    const radius = Math.hypot(p.width, p.depth) / 2;
    const half = (fov * Math.PI) / 360;
    const fit = radius / Math.sin(Math.atan(Math.tan(half) * Math.min(1, this.camera.aspect * 0.92)));
    const distance = fit * (this.view === "plan" ? 1.02 : 0.9) * this.orbit.zoom;
    const polar = this.view === "plan" ? 0.001 : this.orbit.polar;
    const azimuth = this.view === "plan" ? 0 : this.orbit.azimuth;
    const target = new THREE.Vector3(0, 0.2, 0.15);
    const position = new THREE.Vector3(Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)).multiplyScalar(distance).add(target);
    return { position, target, fov };
  }

  wallHeight(piece) {
    if (this.view === "walk") return WALL_H;
    if (this.view === "plan") return INTERIOR_CUT;
    if (!piece.exterior) return INTERIOR_CUT;
    const a = this.orbit.azimuth;
    return piece.normal[0] * Math.sin(a) + piece.normal[1] * Math.cos(a) > 0.2 ? STUB : WALL_H;
  }

  applyCut(model) {
    for (const piece of model.pieces) {
      const limit = piece.door ? (this.view === "walk" ? WALL_H : INTERIOR_CUT) : this.wallHeight(piece);
      const visible = limit - piece.y0;
      piece.mesh.visible = visible > 0.01;
      if (!piece.mesh.visible) continue;
      const scale = Math.min(1, visible / piece.h);
      piece.mesh.scale.y = scale;
      piece.mesh.position.y = piece.y0 + (piece.h * scale) / 2;
    }
  }

  jump() {
    const g = this.goal();
    this.position.copy(g.position);
    this.target.copy(g.target);
    this.camera.fov = g.fov;
    this.camera.updateProjectionMatrix();
  }

  invalidate() {
    if (this.frame || this.disposed || !this.plan) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = null;
      const g = this.goal();
      const elapsed = this.last ? now - this.last : 16;
      this.last = now;
      const k = this.reducedMotion || this.dragging ? 1 : 1 - Math.exp(-elapsed / 70);
      this.position.lerp(g.position, k);
      this.target.lerp(g.target, k);
      this.camera.fov += (g.fov - this.camera.fov) * k;
      const settled = this.position.distanceTo(g.position) < 0.02 && this.target.distanceTo(g.target) < 0.02;
      // Land exactly: looking straight down, a tiny offset would show as a rotated plan.
      if (settled) this.jump();
      this.render();
      if (settled) this.last = null;
      else this.invalidate();
    });
  }

  render() {
    if (!this.size || !this.plan) return;
    const { width, height } = this.size;
    this.camera.position.copy(this.position);
    this.camera.lookAt(this.target);
    this.camera.updateProjectionMatrix();
    const draw = (model, x, w) => {
      this.before.group.visible = model === this.before;
      this.after.group.visible = model === this.after;
      this.applyCut(model);
      for (const ceiling of model.ceilings) ceiling.visible = this.view === "walk";
      if (this.outline) this.outline.visible = this.view !== "walk";
      this.renderer.setScissor(x, 0, w, height);
      this.renderer.render(this.scene, this.camera);
    };
    this.renderer.setScissorTest(true);
    if (this.mode === "compare") {
      const cut = Math.round(width * this.split);
      draw(this.before, 0, cut);
      draw(this.after, cut, width - cut);
    } else draw(this.mode === "before" ? this.before : this.after, 0, width);
    this.renderer.setScissorTest(false);
    this.onFrame?.(this.labels());
  }

  /** Screen positions for room labels. */
  labels() {
    if (this.view === "walk") return [];
    const v = new THREE.Vector3();
    return this.plan.rooms.map((r) => {
      v.set(r.x + r.w / 2 - this.plan.width / 2, 0.75, r.z + r.d / 2 - this.plan.depth / 2).project(this.camera);
      return { id: r.id, x: ((v.x + 1) / 2) * this.size.width, y: ((1 - v.y) / 2) * this.size.height };
    });
  }

  bindPointer() {
    const el = this.renderer.domElement;
    el.style.touchAction = "none";
    const pointers = new Map();
    let moved = 0;
    let pinch = 0;
    el.addEventListener("pointerdown", (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { el.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
      moved = 0;
      this.dragging = true;
    });
    el.addEventListener("pointermove", (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved += Math.abs(dx) + Math.abs(dy);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) this.zoom(pinch / dist);
        pinch = dist;
        return;
      }
      if (this.view === "walk") {
        this.look.yaw += dx * 0.006;
        this.look.pitch = Math.max(-0.9, Math.min(0.7, this.look.pitch + dy * 0.004));
      } else if (this.view === "dollhouse") {
        this.orbit.azimuth -= dx * 0.007;
        this.orbit.polar = Math.max(0.15, Math.min(1.3, this.orbit.polar - dy * 0.005));
      }
      this.invalidate();
    });
    const end = (e) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size < 2) pinch = 0;
      if (pointers.size) return;
      this.dragging = false;
      if (moved < 6 && e.type === "pointerup") this.pick(e);
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("wheel", (e) => {
      if (this.view === "walk") return;
      e.preventDefault();
      this.zoom(Math.exp(e.deltaY * 0.0012));
    }, { passive: false });
  }

  zoom(factor) {
    this.orbit.zoom = Math.max(0.45, Math.min(1.7, this.orbit.zoom * factor));
    this.invalidate();
  }

  pick(e) {
    if (this.view === "walk" || !this.plan) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(pointer, this.camera);
    const hit = ray.intersectObjects(this.after.floors, false)[0];
    if (hit) this.onSelect?.(hit.object.userData.roomId);
  }

  snapshot(mode) {
    const previous = this.mode;
    this.mode = mode;
    this.renderer.setClearColor("#f1f4f2", 1);
    this.jump();
    this.render();
    const url = this.renderer.domElement.toDataURL("image/jpeg", 0.9);
    this.renderer.setClearColor("#000000", 0);
    this.mode = previous;
    return url;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
    disposeModel(this.before);
    disposeModel(this.after);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

/** Off-screen "today" and "after" pictures for the client report. */
export function snapshots(plan, project) {
  const host = document.createElement("div");
  const viewer = new Studio3D(host, { width: 1200, height: 780 });
  viewer.setModel(plan, project);
  const result = { before: viewer.snapshot("before"), after: viewer.snapshot("after") };
  viewer.dispose();
  return result;
}
