// Furniture and fixtures. It is there for scale and atmosphere; renovated items change their look.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
import { mat, surface, box, soft, cylinder, ball, lathe, tube, ring, plane, contact, cloth } from "./shapes.js";
import { planks, fabric, stone, tiles, rug, art } from "./textures.js";

export const T = 0.06; // wall thickness per room side

const TAU = Math.PI * 2;

/* ------------------------------------------------------------ placing */

/** The longest stretch of a wall that has no door in it. */
function freeSpan(room, side) {
  const alongX = side === "back" || side === "front";
  const start = alongX ? room.x : room.z, end = start + (alongX ? room.w : room.d);
  const holes = room.doors.filter((d) => d.side === side).map((d) => [d.at - d.width / 2 - 0.08, d.at + d.width / 2 + 0.08]).sort((a, b) => a[0] - b[0]);
  let best = { from: start, to: start }, cursor = start;
  for (const [a, b] of [...holes, [end, end]]) {
    if (a - cursor > best.to - best.from) best = { from: cursor, to: Math.min(a, end) };
    cursor = Math.max(cursor, b);
  }
  return { side, ...best, len: best.to - best.from, mid: (best.from + best.to) / 2 };
}

/** A group whose local x runs along a wall and local +z points into the room. */
export function against(parent, room, side, along) {
  const g = new THREE.Group();
  if (side === "back") g.position.set(along, 0, room.z + T);
  if (side === "front") (g.position.set(along, 0, room.z + room.d - T), (g.rotation.y = Math.PI));
  if (side === "left") (g.position.set(room.x + T, 0, along), (g.rotation.y = Math.PI / 2));
  if (side === "right") (g.position.set(room.x + room.w - T, 0, along), (g.rotation.y = -Math.PI / 2));
  parent.add(g);
  return g;
}

function placer(room, statics) {
  // Keep the swing area in front of every door clear.
  const taken = room.doors.map((d) => {
    const half = d.width / 2 - 0.04, deep = 0.55;
    const [x0, x1, z0, z1] =
      d.side === "back" ? [d.at - half, d.at + half, room.z, room.z + deep]
      : d.side === "front" ? [d.at - half, d.at + half, room.z + room.d - deep, room.z + room.d]
      : d.side === "left" ? [room.x, room.x + deep, d.at - half, d.at + half]
      : [room.x + room.w - deep, room.x + room.w, d.at - half, d.at + half];
    return new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, 2, z1));
  });
  const inside = new THREE.Box3(new THREE.Vector3(room.x - 0.02, -1, room.z - 0.02), new THREE.Vector3(room.x + room.w + 0.02, 4, room.z + room.d + 0.02));
  return {
    /** Build something; keep it only if it fits in the room without hitting anything. */
    put(g, { solid = true, force = false } = {}) {
      g.updateWorldMatrix(true, true);
      const bounds = new THREE.Box3();
      g.traverse((o) => o.isMesh && !o.userData.flat && bounds.expandByObject(o));
      const shrunk = bounds.clone().expandByScalar(-0.035);
      if (!force && (!inside.containsBox(shrunk) || (solid && taken.some((b) => b.intersectsBox(shrunk))))) {
        g.parent.remove(g);
        g.traverse((o) => o.geometry?.dispose());
        return null;
      }
      if (solid) taken.push(shrunk);
      return g;
    },
    statics,
  };
}

const shadow = (g, w, d, x, z, opacity) => (contact(g, w, d, x, z, opacity).userData.flat = true);

/* ------------------------------------------------------------ small things */

function legs(g, xs, zs, height, radius, material) {
  for (const x of xs) for (const z of zs) cylinder(g, radius, radius * 0.7, height, x, height / 2, z, material, { segments: 10 });
}

function plant(g, x, z, scale, pot) {
  lathe(g, [[0, 0], [0.11, 0], [0.16, 0.3], [0.145, 0.31], [0.13, 0.27], [0, 0.27]], x, 0, z, pot, { scale: [scale, scale, scale] });
  const greens = [mat("#3f6a47", { rough: 0.6 }), mat("#557f52", { rough: 0.6 }), mat("#315a3d", { rough: 0.6 })];
  for (let i = 0; i < 44; i++) {
    const a = i * 2.4, h = 0.34 + (i / 44) * 0.62, r = 0.08 + Math.sin((i / 44) * Math.PI) * 0.24;
    const leaf = ball(g, 0.085, x + Math.cos(a) * r * scale, h * scale, z + Math.sin(a) * r * scale, greens[i % 3], { scale: [scale, scale * 0.16, scale * 0.55] });
    leaf.rotation.set(Math.sin(a) * 0.5, -a, 0.35);
  }
  shadow(g, 0.6 * scale, 0.6 * scale, x, z, 0.5);
}

function books(g, x, y, z, turn = 0.2) {
  const colours = ["#8a4a3c", "#d9cdb4", "#37566a"];
  colours.forEach((c, i) => box(g, 0.22 - i * 0.015, 0.028, 0.16, x, y + 0.014 + i * 0.029, z, mat(c, { rough: 0.7 }), { ry: turn - i * 0.15 }));
}

const vase = (g, x, y, z, material) => lathe(g, [[0, 0], [0.04, 0], [0.065, 0.07], [0.035, 0.17], [0.028, 0.2], [0.038, 0.22]], x, y, z, material);

function fruitBowl(g, x, y, z) {
  lathe(g, [[0, 0], [0.07, 0], [0.14, 0.07], [0.13, 0.075], [0.06, 0.02], [0, 0.02]], x, y, z, mat("#e8e2d4", { rough: 0.3 }));
  ["#d9822b", "#c93f30", "#8fae3e", "#d9822b", "#e0b13a"].forEach((c, i) => ball(g, 0.042, x + Math.cos(i * 1.4) * 0.055, y + 0.065 + (i > 3 ? 0.05 : 0), z + Math.sin(i * 1.4) * 0.055, mat(c, { rough: 0.5 })));
}

function chair(g, x, z, turn, seatMat, legMat) {
  const c = new THREE.Group();
  c.position.set(x, 0, z);
  c.rotation.y = turn;
  soft(c, 0.4, 0.045, 0.4, 0, 0.46, 0, seatMat, 0.02);
  legs(c, [-0.165, 0.165], [-0.165, 0.165], 0.44, 0.018, legMat);
  for (const e of [-0.165, 0.165]) cylinder(c, 0.017, 0.017, 0.42, e, 0.68, -0.175, legMat, { rx: -0.08 });
  soft(c, 0.4, 0.11, 0.028, 0, 0.83, -0.195, seatMat, 0.013, { rx: -0.08 });
  g.add(c);
}

function pendant(g, x, z, height, shade, glow) {
  cylinder(g, 0.006, 0.006, 2.6 - height - 0.16, x, height + 0.16 + (2.6 - height - 0.16) / 2, z, mat("#222423"), { cast: false });
  lathe(g, [[0.025, 0.17], [0.06, 0.15], [0.16, 0.06], [0.19, 0], [0.183, 0], [0.15, 0.06], [0.055, 0.14], [0.02, 0.155]], x, height, z, shade, { cast: false });
  ball(g, 0.055, x, height + 0.05, z, glow, { cast: false });
}

/** Curtains and a radiator under each window of a room. */
function windowDressing(room, decor, curtainMat) {
  for (const win of room.windows) {
    const radiator = against(decor(win.side, 0.8), room, win.side, win.at);
    const white = mat("#ecece8", { rough: 0.35, metal: 0.15 });
    const fins = Math.floor((win.width * 0.86) / 0.062);
    for (let i = 0; i < fins; i++) soft(radiator, 0.042, 0.5, 0.06, (i - (fins - 1) / 2) * 0.062, 0.42, 0.075, white, 0.018);
    for (const y of [0.2, 0.64]) box(radiator, fins * 0.062, 0.035, 0.03, 0, y, 0.07, white);
    if (!curtainMat) continue;
    const curtains = against(decor(win.side, 2.25), room, win.side, win.at);
    for (const e of [-1, 1]) {
      const cx = e * (win.width / 2 + 0.17);
      cloth(curtains, 0.4, 2.28, 40, 6, (x, y) => [cx + x * (1 - 0.18 * Math.max(0, 1 - Math.abs(y + 0.25))), 1.17 + y, 0.14 + Math.sin(x * 62) * 0.032 * (1 - y * 0.12)], curtainMat);
    }
    cylinder(curtains, 0.012, 0.012, win.width + 0.86, 0, 2.33, 0.15, mat("#35383a", { metal: 0.6, rough: 0.4 }), { rz: Math.PI / 2 });
  }
}

function picture(room, decor, side, along, height, width, seed, colours, frame) {
  const g = against(decor(side, height + 0.35), room, side, along);
  box(g, width, width * 0.72, 0.028, 0, height, 0.016, frame);
  plane(g, width - 0.06, width * 0.72 - 0.06, 0, height, 0.032, surface(art(seed, colours), { rough: 0.6 }));
}

/* ------------------------------------------------------------ rooms */

function livingRoom({ room, decor, place, m }) {
  const left = freeSpan(room, "left"), right = freeSpan(room, "right"), back = freeSpan(room, "back");
  const sofaWall = [left, right, back].sort((a, b) => b.len - a.len)[0];
  const tvWall = sofaWall.side === "left" ? right : left;
  const length = Math.max(1.4, Math.min(2.3, sofaWall.len - 0.25));

  const sofa = against(place.statics, room, sofaWall.side, sofaWall.mid);
  soft(sofa, length, 0.2, 0.9, 0, 0.25, 0.49, m.upholstery, 0.05);
  legs(sofa, [-length / 2 + 0.08, length / 2 - 0.08], [0.12, 0.86], 0.15, 0.025, m.wood);
  soft(sofa, length, 0.44, 0.2, 0, 0.55, 0.14, m.upholstery, 0.08);
  for (const e of [-1, 1]) soft(sofa, 0.17, 0.32, 0.9, e * (length / 2 - 0.085), 0.47, 0.49, m.upholstery, 0.075);
  const count = length > 1.9 ? 3 : 2, inner = length - 0.34;
  for (let i = 0; i < count; i++) {
    const x = -inner / 2 + (inner / count) * (i + 0.5);
    soft(sofa, inner / count - 0.012, 0.15, 0.68, x, 0.43, 0.58, m.upholstery, 0.06);
    soft(sofa, inner / count - 0.02, 0.4, 0.17, x, 0.67, 0.31, m.upholstery, 0.08, { rx: -0.14 });
  }
  soft(sofa, 0.4, 0.4, 0.13, -inner / 2 + 0.24, 0.69, 0.45, m.cushionA, 0.064, { rx: -0.24, ry: 0.18, rz: 0.08 });
  soft(sofa, 0.36, 0.36, 0.12, inner / 2 - 0.22, 0.67, 0.45, m.cushionB, 0.06, { rx: -0.22, ry: -0.2, rz: -0.1 });
  shadow(sofa, length + 0.35, 1.25, 0, 0.5, 0.7);
  if (!place.put(sofa)) return;

  const across = sofaWall.side === "back" ? room.d : room.w;
  box(sofa, length + 0.45, 0.018, Math.min(1.75, across - 1.1), 0, 0.009, 1.42, surface(m.rug, { rough: 1 }), { cast: false });

  const table = against(place.statics, room, sofaWall.side, sofaWall.mid);
  soft(table, 0.98, 0.045, 0.52, 0, 0.4, 1.46, m.wood, 0.018);
  box(table, 0.86, 0.02, 0.4, 0, 0.17, 1.46, m.wood);
  legs(table, [-0.43, 0.43], [1.25, 1.67], 0.39, 0.02, m.metal);
  books(table, -0.22, 0.423, 1.46);
  vase(table, 0.24, 0.423, 1.42, m.ceramic);
  shadow(table, 1.25, 0.8, 0, 1.46, 0.45);
  place.put(table);

  if (tvWall.len > 1.1 && across > 2.9) {
    const width = Math.min(1.7, tvWall.len - 0.2);
    const tv = against(place.statics, room, tvWall.side, tvWall.mid);
    soft(tv, width, 0.34, 0.4, 0, 0.32, 0.22, m.wood, 0.012);
    for (let i = 0; i < 3; i++) {
      const x = -width / 2 + (width / 3) * (i + 0.5);
      box(tv, width / 3 - 0.012, 0.3, 0.008, x, 0.32, 0.424, m.wood);
      box(tv, 0.09, 0.012, 0.012, x, 0.4, 0.434, m.metal);
    }
    legs(tv, [-width / 2 + 0.07, width / 2 - 0.07], [0.08, 0.36], 0.15, 0.018, m.metal);
    const screen = Math.min(1.2, width * 0.78);
    soft(tv, screen, screen * 0.57, 0.032, 0, 0.99, 0.09, mat("#0c0e10", { rough: 0.12, metal: 0.35 }), 0.006);
    box(tv, 0.24, 0.02, 0.14, 0, 0.5, 0.14, m.metal);
    box(tv, 0.04, 0.16, 0.025, 0, 0.57, 0.08, m.metal);
    shadow(tv, width + 0.25, 0.65, 0, 0.22, 0.5);
    place.put(tv);
  }

  const lamp = against(place.statics, room, sofaWall.side, sofaWall.mid);
  const lx = length / 2 + 0.24;
  cylinder(lamp, 0.14, 0.15, 0.025, lx, 0.012, 0.25, m.metal);
  cylinder(lamp, 0.011, 0.011, 1.45, lx, 0.74, 0.25, m.metal);
  lathe(lamp, [[0.2, 0], [0.12, 0.22], [0.115, 0.22], [0.19, 0]], lx, 1.43, 0.25, m.shade);
  ball(lamp, 0.045, lx, 1.5, 0.25, m.glow, { cast: false });
  place.put(lamp);

  for (const x of [room.x + room.w - 0.36, room.x + 0.36]) {
    const g = new THREE.Group();
    place.statics.add(g);
    plant(g, x, room.z + room.d - 0.48, 1.05, m.pot);
    if (place.put(g)) break;
  }

  picture(room, decor, sofaWall.side, sofaWall.mid, 1.52, Math.min(0.8, length * 0.4), 31, m.artColours, m.frame);
  windowDressing(room, decor, m.curtain);
  return { look: [sofa.position.x, sofa.position.z] };
}

function bedroom({ room, decor, place, m }) {
  const spans = ["left", "right", "back"].map((s) => freeSpan(room, s)).sort((a, b) => b.len - a.len);
  let bed, head, width, length;
  for (const span of spans) {
    const across = span.side === "back" ? room.d : room.w;
    width = Math.max(0.9, Math.min(1.6, span.len - 0.22));
    length = Math.max(1.75, Math.min(2.03, across - 0.35));
    const g = against(place.statics, room, span.side, span.mid);
    soft(g, width + 0.14, 0.72, 0.1, 0, 0.66, 0.07, m.headboard, 0.045);
    legs(g, [-width / 2 + 0.06, width / 2 - 0.06], [0.2, length - 0.04], 0.14, 0.028, m.wood);
    soft(g, width + 0.05, 0.18, length, 0, 0.23, length / 2 + 0.09, m.wood, 0.02);
    soft(g, width - 0.02, 0.21, length - 0.06, 0, 0.42, length / 2 + 0.09, m.linen, 0.075);
    const cover = length * 0.72;
    cloth(g, width + 0.26, cover, 36, 36, (u, v) => {
      const over = Math.max(0, Math.abs(u) - (width / 2 - 0.035));
      const y = 0.566 - Math.min(0.27, over * 2) + 0.016 * Math.sin(u * 9 + v * 7) + 0.01 * Math.sin(v * 19 - u * 6);
      return [Math.sign(u) * Math.min(Math.abs(u), width / 2 + 0.035), y, length - cover / 2 + 0.11 - v];
    }, m.duvet);
    soft(g, width + 0.04, 0.05, 0.2, 0, 0.585, length - cover + 0.17, m.linen, 0.022);
    for (const e of [-1, 1]) soft(g, width * 0.42, 0.14, 0.34, e * width * 0.235, 0.585, 0.36, m.linen, 0.068, { rx: 0.1, ry: e * 0.05 });
    shadow(g, width + 0.4, length + 0.3, 0, length / 2 + 0.08, 0.65);
    if (place.put(g)) {
      [bed, head] = [g, span];
      break;
    }
  }

  if (head) {
    for (const e of [1, -1]) {
      const stand = against(place.statics, room, head.side, head.mid);
      const x = e * (width / 2 + 0.27);
      soft(stand, 0.38, 0.4, 0.34, x, 0.27, 0.21, m.wood, 0.015);
      box(stand, 0.3, 0.008, 0.008, x, 0.33, 0.385, m.metal);
      legs(stand, [x - 0.15, x + 0.15], [0.08, 0.34], 0.07, 0.014, m.metal);
      lathe(stand, [[0, 0], [0.07, 0], [0.05, 0.14], [0.012, 0.19]], x, 0.47, 0.2, m.ceramic);
      lathe(stand, [[0.12, 0], [0.085, 0.13], [0.08, 0.13], [0.113, 0]], x, 0.65, 0.2, m.shade);
      ball(stand, 0.03, x, 0.69, 0.2, m.glow, { cast: false });
      shadow(stand, 0.55, 0.5, x, 0.21, 0.5);
      place.put(stand);
    }
    picture(room, decor, head.side, head.mid, 1.55, Math.min(0.85, width * 0.55), 47, m.artColours, m.frame);
  }

  wardrobe: for (const span of spans) {
    if (span === head || span.len < 0.85) continue;
    for (const w of [1.35, 0.9]) {
      if (w > span.len) continue;
      for (const along of [span.to - w / 2 - 0.03, span.from + w / 2 + 0.03]) {
        const g = against(place.statics, room, span.side, along);
        soft(g, w, 2.14, 0.55, 0, 1.08, 0.28, m.joinery, 0.008);
        const doors = w > 1 ? 3 : 2;
        for (let i = 0; i < doors; i++) {
          const x = -w / 2 + (w / doors) * (i + 0.5);
          soft(g, w / doors - 0.009, 2.06, 0.018, x, 1.08, 0.558, m.joinery, 0.004);
          box(g, 0.014, 0.22, 0.022, x + (w / doors) * 0.36, 1.1, 0.578, m.metal);
        }
        shadow(g, w + 0.2, 0.75, 0, 0.28, 0.55);
        if (place.put(g)) break wardrobe;
      }
    }
  }
  windowDressing(room, decor, m.curtain);
  return bed && { look: [(bed.position.x + room.x + room.w / 2) / 2, (bed.position.z + room.z + room.d / 2) / 2] };
}

function kitchen({ room, decor, place, has, m, s, after }) {
  const renewed = has("kitchen") || has("refresh");
  const front = renewed ? m.newFront : surface(planks("#7d5330", { rows: 12, spread: 6, seed: 41, vertical: true }), { rough: 0.6 });
  const counter = renewed ? m.newCounter : surface(stone("#b7a787"), { rough: 0.55 });
  const handle = mat(renewed ? s.metal : "#a7a59b", { metal: 0.8, rough: 0.3 });
  const steel = mat("#c4c8ca", { metal: 0.85, rough: 0.32 });
  const glass = mat("#111315", { rough: 0.08, metal: 0.4 });
  const run = Math.min(3.6, Math.max(1.8, room.w - 0.3));
  const fridgeW = 0.6, cw = Math.max(0.9, run - fridgeW), left = 0.04;
  const g = against(place.statics, room, "back", room.x);

  box(g, cw, 0.09, 0.5, left + cw / 2, 0.045, 0.26, mat("#262725", { rough: 0.7 }));
  box(g, cw, 0.765, 0.555, left + cw / 2, 0.475, 0.278, front);
  soft(g, cw + 0.015, 0.038, 0.63, left + cw / 2, 0.878, 0.315, counter, 0.008);

  const modules = Math.max(2, Math.round(cw / 0.55)), mw = cw / modules;
  const centre = (i) => left + mw * (i + 0.5);
  const hobAt = modules - 1 - (modules > 3 ? 1 : 0), sinkAt = modules > 2 ? 1 : 0;
  for (let i = 0; i < modules; i++) {
    const x = centre(i);
    if (i === hobAt && has("kitchen")) {
      soft(g, mw - 0.02, 0.48, 0.02, x, 0.43, 0.566, glass, 0.006);
      box(g, mw - 0.02, 0.11, 0.02, x, 0.75, 0.566, steel);
      for (const e of [-0.09, 0, 0.09]) cylinder(g, 0.016, 0.016, 0.022, x + e, 0.75, 0.586, glass, { rx: Math.PI / 2 });
      cylinder(g, 0.01, 0.01, mw * 0.7, x, 0.645, 0.6, steel, { rz: Math.PI / 2 });
    } else {
      soft(g, mw - 0.008, 0.16, 0.02, x, 0.76, 0.566, front, 0.005);
      soft(g, mw - 0.008, 0.56, 0.02, x, 0.385, 0.566, front, 0.005);
      box(g, renewed ? mw * 0.4 : 0.07, 0.016, 0.022, x, 0.8, 0.586, handle);
      box(g, renewed ? 0.016 : 0.05, renewed ? 0.18 : 0.02, 0.022, x + (renewed ? mw * 0.36 : 0), 0.56, 0.586, handle);
    }
  }

  const sx = centre(sinkAt), hx = centre(hobAt);
  soft(g, 0.46, 0.012, 0.4, sx, 0.9, 0.33, steel, 0.005);
  box(g, 0.38, 0.006, 0.3, sx, 0.908, 0.34, mat("#6e7477", { metal: 0.85, rough: 0.4 }));
  tube(g, [[sx, 0.89, 0.09], [sx, 1.14, 0.09], [sx, 1.2, 0.15], [sx, 1.18, 0.23], [sx, 1.13, 0.25]], 0.017, handle);
  box(g, 0.08, 0.012, 0.012, sx + 0.06, 0.95, 0.09, handle);
  soft(g, 0.55, 0.012, 0.48, hx, 0.902, 0.32, has("kitchen") ? glass : mat("#d9d3c0", { rough: 0.4 }), 0.005);
  for (const [ox, oz, r] of [[-0.13, -0.1, 0.085], [0.13, -0.1, 0.065], [-0.13, 0.11, 0.065], [0.13, 0.11, 0.085]]) {
    if (has("kitchen")) ring(g, r, 0.003, hx + ox, 0.91, 0.32 + oz, mat("#6a7074"), { rx: Math.PI / 2 });
    else cylinder(g, r, r, 0.014, hx + ox, 0.914, 0.32 + oz, mat("#2a2c2d", { rough: 0.7 }));
  }

  plane(g, cw, 0.55, left + cw / 2, 1.175, 0.006, renewed ? surface(m.tile, { rough: 0.25 }) : surface(tiles("#cbb07c", "#8b7750", { n: 5, metres: 0.6 }), { rough: 0.35 }), { cast: false });
  const upperH = renewed ? 0.68 : 0.58;
  for (let i = 0; i < modules; i++) {
    const x = centre(i);
    if (i === hobAt) {
      if (renewed) {
        soft(g, mw - 0.01, 0.05, 0.42, x, 1.5, 0.21, steel, 0.012);
        box(g, 0.2, 0.62, 0.18, x, 1.84, 0.09, steel);
      } else soft(g, mw - 0.02, 0.14, 0.4, x, 1.52, 0.2, mat("#ddd3b6", { rough: 0.4 }), 0.03);
      continue;
    }
    soft(g, mw - 0.006, upperH, 0.34, x, 1.48 + upperH / 2, 0.175, front, 0.007);
    box(g, 0.016, 0.12, 0.018, x + mw * 0.36, 1.58, 0.352, handle);
    if (has("lights")) box(g, mw - 0.08, 0.012, 0.04, x, 1.468, 0.24, m.strip, { cast: false });
  }

  const fx = left + cw + fridgeW / 2 + 0.01;
  const tall = has("kitchen") ? 2.04 : 1.62;
  const fridge = has("kitchen") ? mat("#c9cdd0", { metal: 0.75, rough: 0.34 }) : mat("#e4ddc8", { rough: 0.35 });
  soft(g, fridgeW - 0.012, tall - 0.03, 0.61, fx, tall / 2 + 0.01, 0.32, fridge, 0.024);
  box(g, fridgeW - 0.03, 0.007, 0.004, fx, tall * 0.4, 0.627, mat("#5f6366"));
  for (const [y, h] of [[tall * 0.4 + 0.24, 0.34], [tall * 0.4 - 0.18, 0.24]]) soft(g, 0.022, h, 0.032, fx - 0.23, y, 0.645, handle, 0.009);

  const free = centre(modules > 2 ? 0 : 1);
  if (after) {
    fruitBowl(g, modules > 3 ? centre(modules - 1) : free, 0.897, 0.34);
    soft(g, 0.34, 0.018, 0.24, free - 0.02, 0.906, 0.4, surface(planks("#b98a57", { rows: 6, seed: 12 })), 0.006, { ry: 0.12 });
    lathe(g, [[0, 0], [0.065, 0], [0.075, 0.05], [0.06, 0.15], [0.03, 0.17], [0, 0.175]], free + 0.04, 0.897, 0.17, m.ceramic);
    lathe(g, [[0, 0], [0.045, 0], [0.058, 0.09], [0, 0.085]], sx + 0.33, 0.897, 0.14, m.pot);
    for (let i = 0; i < 12; i++) ball(g, 0.026, sx + 0.33 + Math.cos(i * 2.4) * 0.04, 1.0 + (i % 4) * 0.022, 0.14 + Math.sin(i * 2.4) * 0.04, mat("#4f7f46", { rough: 0.6 }), { scale: [1, 0.6, 1] });
  } else {
    lathe(g, [[0, 0], [0.07, 0], [0.085, 0.06], [0.05, 0.13], [0, 0.14]], free + 0.04, 0.897, 0.2, mat("#c9b27b", { rough: 0.4, metal: 0.4 }));
    soft(g, 0.34, 0.17, 0.2, free - 0.04, 0.983, 0.4, mat("#a2543c", { rough: 0.5 }), 0.05);
  }
  shadow(g, run + 0.25, 0.95, left + run / 2, 0.36, 0.55);
  place.put(g, { force: true });

  let diningAt = null;
  for (const x of [room.x + room.w - 0.78, room.x + room.w * 0.5, room.x + 0.8]) {
    const dining = new THREE.Group();
    place.statics.add(dining);
    const z = room.z + room.d - 0.52;
    cylinder(dining, 0.38, 0.38, 0.032, x, 0.74, z, m.wood);
    cylinder(dining, 0.032, 0.045, 0.72, x, 0.36, z, m.metal);
    cylinder(dining, 0.22, 0.24, 0.02, x, 0.012, z, m.metal);
    chair(dining, x - 0.47, z, Math.PI / 2, m.wood, m.metal);
    chair(dining, x + 0.47, z, -Math.PI / 2, m.wood, m.metal);
    vase(dining, x + 0.05, 0.757, z - 0.05, m.ceramic);
    shadow(dining, 1.4, 0.95, x, z, 0.4);
    if (place.put(dining)) {
      diningAt = x;
      if (has("lights")) pendant(dining, x, z, 1.62, m.shade, m.glow);
      break;
    }
  }
  for (const win of room.windows) {
    const blind = against(decor(win.side, 2.2), room, win.side, win.at);
    soft(blind, win.width + 0.1, 0.34, 0.035, 0, 2.06, 0.1, m.linen, 0.012);
  }
  let eyeX = room.x + run / 2 + 0.75;
  if (diningAt !== null) eyeX = diningAt + (diningAt > room.x + room.w / 2 ? -1 : 1) * 0.95;
  eyeX = Math.max(room.x + 0.3, Math.min(room.x + room.w - 0.3, eyeX));
  return { look: [room.x + run / 2, room.z + 0.3], eye: [eyeX, room.z + room.d - 0.22] };
}

function bathroom({ room, decor, place, has, m, s }) {
  const renewed = has("bathroom") || has("fixtures");
  const porcelain = mat(renewed ? "#fbfbf8" : "#e6dcb8", { rough: 0.18 });
  const chrome = mat(renewed ? s.metal : "#b3b1a6", { metal: 0.9, rough: renewed ? 0.2 : 0.45 });
  const back = freeSpan(room, "back");

  const toilet = against(place.statics, room, "back", back.from + 0.33);
  soft(toilet, 0.39, 0.36, 0.17, 0, 0.64, 0.095, porcelain, 0.045);
  cylinder(toilet, 0.025, 0.025, 0.012, 0, 0.826, 0.095, chrome);
  lathe(toilet, [[0, 0], [0.105, 0.01], [0.11, 0.17], [0.175, 0.32], [0.19, 0.4], [0.16, 0.405], [0.12, 0.33], [0, 0.3]], 0, 0, 0.39, porcelain, { scale: [1, 1, 1.26] });
  ring(toilet, 0.155, 0.026, 0, 0.42, 0.39, porcelain, { rx: Math.PI / 2, scale: [1, 1.26, 0.6] });
  soft(toilet, 0.34, 0.36, 0.028, 0, 0.62, 0.2, porcelain, 0.013, { rx: -0.14 });
  shadow(toilet, 0.55, 0.72, 0, 0.35, 0.55);
  place.put(toilet);

  const vanityAt = Math.min(back.from + 1.05, back.to - 0.34);
  const vanity = against(place.statics, room, "back", vanityAt);
  if (renewed) {
    soft(vanity, 0.62, 0.36, 0.44, 0, 0.62, 0.23, surface(planks(s.wood, { rows: 5, seed: 8 }), { rough: 0.45 }), 0.012);
    box(vanity, 0.56, 0.006, 0.004, 0, 0.64, 0.453, mat("#3b2c1e"));
    for (const y of [0.71, 0.54]) box(vanity, 0.2, 0.012, 0.014, 0, y, 0.458, chrome);
    soft(vanity, 0.64, 0.07, 0.46, 0, 0.835, 0.235, porcelain, 0.028);
    soft(vanity, 0.44, 0.006, 0.27, 0, 0.871, 0.265, mat("#d5d9da", { rough: 0.12 }), 0.003);
  } else {
    soft(vanity, 0.5, 0.15, 0.38, 0, 0.8, 0.2, porcelain, 0.07);
    soft(vanity, 0.36, 0.006, 0.24, 0, 0.877, 0.22, mat("#c9bd97", { rough: 0.3 }), 0.003);
    cylinder(vanity, 0.028, 0.028, 0.72, 0, 0.36, 0.13, mat("#a8a596", { metal: 0.5, rough: 0.6 }));
  }
  tube(vanity, [[0, 0.86, 0.06], [0, 0.99, 0.06], [0, 1.02, 0.12], [0, 0.98, 0.17]], 0.013, chrome);
  for (const [x, c, h] of [[-0.23, "#3f6e78", 0.14], [-0.17, "#e9e4d8", 0.11], [0.23, "#b8674f", 0.09]]) cylinder(vanity, 0.028, 0.028, h, x, 0.87 + h / 2, 0.08, mat(c, { rough: 0.3 }));
  place.put(vanity);

  const mirror = against(decor("back", 1.9), room, "back", vanityAt);
  const silver = mat("#dfe6e8", { metal: 1, rough: 0.04, env: 1.3 });
  if (renewed) {
    cylinder(mirror, 0.3, 0.3, 0.016, 0, 1.46, 0.016, silver, { rx: Math.PI / 2, segments: 40 });
    ring(mirror, 0.3, 0.012, 0, 1.46, 0.026, chrome);
  } else {
    box(mirror, 0.42, 0.52, 0.018, 0, 1.45, 0.014, mat("#8d7a58"));
    box(mirror, 0.37, 0.47, 0.006, 0, 1.45, 0.028, silver);
  }
  if (has("lights")) soft(mirror, 0.42, 0.045, 0.06, 0, 1.85, 0.045, m.strip, 0.02);

  const doorLeft = room.doors.some((d) => d.side === "left");
  const wetSide = doorLeft ? "right" : "left";
  const wet = freeSpan(room, wetSide);
  if (renewed) {
    const dir = wetSide === "left" ? 1 : -1;
    const wx = wetSide === "left" ? room.x + T : room.x + room.w - T, wz = room.z + room.d - T;
    const shower = new THREE.Group();
    place.statics.add(shower);
    const pane = mat("#cfe6ec", { opacity: 0.16, rough: 0.03, metal: 0.2 });
    box(shower, 0.012, 1.96, 0.7, wx + dir * 0.86, 1.0, wz - 0.35, pane, { cast: false });
    for (const y of [2.0, 0.025]) box(shower, 0.028, 0.024, 0.72, wx + dir * 0.86, y, wz - 0.36, chrome);
    box(shower, 0.028, 2.0, 0.028, wx + dir * 0.86, 1.0, wz - 0.72, chrome);
    cylinder(shower, 0.012, 0.012, 1.15, wx + dir * 0.03, 1.5, wz - 0.4, chrome);
    tube(shower, [[wx + dir * 0.03, 2.05, wz - 0.4], [wx + dir * 0.14, 2.1, wz - 0.4], [wx + dir * 0.3, 2.07, wz - 0.4]], 0.012, chrome);
    cylinder(shower, 0.12, 0.12, 0.022, wx + dir * 0.3, 2.05, wz - 0.4, chrome);
    soft(shower, 0.06, 0.06, 0.2, wx + dir * 0.06, 1.05, wz - 0.4, chrome, 0.025);
    cylinder(shower, 0.06, 0.06, 0.004, wx + dir * 0.42, 0.006, wz - 0.4, mat("#8d9294", { metal: 0.9, rough: 0.3 }));
    place.put(shower);
  } else if (wet.len > 1.8) {
    const len = Math.min(1.5, wet.len - 0.72);
    const tub = against(place.statics, room, wetSide, wet.to - len / 2 - 0.04);
    soft(tub, len, 0.5, 0.7, 0, 0.3, 0.36, porcelain, 0.12);
    soft(tub, len - 0.16, 0.02, 0.54, 0, 0.552, 0.36, mat("#c6b98f", { rough: 0.25 }), 0.009);
    for (const e of [-1, 1]) ball(tub, 0.05, e * (len / 2 - 0.14), 0.05, 0.6, chrome);
    shadow(tub, len + 0.2, 0.95, 0, 0.36, 0.55);
    if (place.put(tub)) {
      const curtain = against(decor(wetSide, 2.1), room, wetSide, wet.to - len / 2 - 0.04);
      cloth(curtain, len * 0.46, 1.45, 44, 3, (x, y) => [x - len * 0.24, 1.3 + y, 0.76 + Math.sin(x * 55) * 0.035], mat("#c58a72", { rough: 0.5, side: THREE.DoubleSide }));
      cylinder(curtain, 0.01, 0.01, len, 0, 2.05, 0.76, chrome, { rz: Math.PI / 2 });
    }
  } else {
    // Too tight for a bathtub: an old shower corner behind a curtain.
    const dir = wetSide === "left" ? 1 : -1;
    const wx = wetSide === "left" ? room.x + T : room.x + room.w - T, wz = room.z + room.d - T;
    const old = new THREE.Group();
    place.statics.add(old);
    cloth(old, 0.68, 1.75, 36, 3, (x, y) => [wx + dir * (0.8 + Math.sin(x * 55) * 0.028), 1.1 + y, wz - 0.36 + x], mat("#c58a72", { rough: 0.5, side: THREE.DoubleSide }));
    cylinder(old, 0.01, 0.01, 0.74, wx + dir * 0.8, 2.0, wz - 0.37, chrome, { rx: Math.PI / 2 });
    cylinder(old, 0.014, 0.014, 1.0, wx + dir * 0.04, 1.45, wz - 0.36, chrome);
    cylinder(old, 0.06, 0.04, 0.05, wx + dir * 0.14, 1.95, wz - 0.36, chrome, { rz: dir * 0.7 });
    place.put(old);
  }

  for (const [side, along] of [["front", room.x + room.w - 0.4], ["front", room.x + 0.4], ["front", room.x + room.w / 2]]) {
    const washer = against(place.statics, room, side, along);
    soft(washer, 0.59, 0.84, 0.54, 0, 0.44, 0.29, mat("#eef0ef", { rough: 0.3, metal: 0.15 }), 0.025);
    ring(washer, 0.17, 0.028, 0, 0.4, 0.565, mat("#aab0b3", { metal: 0.85, rough: 0.25 }));
    cylinder(washer, 0.15, 0.15, 0.02, 0, 0.4, 0.566, mat("#141a20", { rough: 0.06, metal: 0.5 }), { rx: Math.PI / 2 });
    box(washer, 0.55, 0.11, 0.008, 0, 0.78, 0.566, mat("#d5d8d8", { rough: 0.4 }));
    cylinder(washer, 0.032, 0.032, 0.03, 0.16, 0.78, 0.575, chrome, { rx: Math.PI / 2 });
    shadow(washer, 0.75, 0.75, 0, 0.29, 0.55);
    if (place.put(washer)) break;
  }

  const towelSide = doorLeft ? "left" : wetSide;
  const span = freeSpan(room, towelSide);
  const rail = against(decor(towelSide, 1.4), room, towelSide, span.from + 0.42);
  cylinder(rail, 0.01, 0.01, 0.46, 0, 1.32, 0.07, chrome, { rz: Math.PI / 2 });
  soft(rail, 0.34, 0.52, 0.035, 0, 1.08, 0.085, renewed ? surface(fabric("#dcd8cd"), { rough: 1 }) : surface(fabric("#b4715c"), { rough: 1 }), 0.016);
  soft(place.statics, 0.58, 0.014, 0.38, Math.min(room.x + room.w - 0.6, room.x + room.w * 0.55), 0.01, room.z + room.d * 0.52, surface(fabric(renewed ? "#8f9a97" : "#a5765c", { contrast: 0.3 }), { rough: 1 }), 0.006);
  // Stand in the corner away from the shower and look across at the basin and WC.
  const away = wetSide === "left" ? room.x + room.w - 0.2 : room.x + 0.2;
  return { look: [room.x + room.w * 0.4, room.z + 0.35], eye: [away, room.z + room.d - 0.2] };
}

function sauna({ room, place, has, m }) {
  const fresh = has("sauna");
  const wood = surface(planks(fresh ? "#d9b57f" : "#8a6440", { rows: 12, worn: !fresh, seed: 33 }), { rough: 0.65 });
  const g = against(place.statics, room, "back", room.x + room.w / 2);
  const width = room.w - 0.16;
  for (let i = 0; i < 5; i++) soft(g, width, 0.035, 0.1, 0, 0.94, 0.07 + i * 0.115, wood, 0.012);
  for (let i = 0; i < 3; i++) soft(g, width, 0.035, 0.1, 0, 0.5, 0.68 + i * 0.115, wood, 0.012);
  box(g, width, 0.09, 0.025, 0, 0.89, 0.575, wood);
  box(g, width, 0.09, 0.025, 0, 0.45, 0.965, wood);
  for (const e of [-1, 1]) box(g, 0.06, 0.9, 0.52, e * (width / 2 - 0.05), 0.46, 0.3, wood);
  for (const y of [1.35, 1.53]) soft(g, width, 0.09, 0.03, 0, y, 0.03, wood, 0.01);
  place.put(g, { solid: false });

  const heater = new THREE.Group();
  place.statics.add(heater);
  const x = room.x + room.w - 0.32, z = room.z + room.d - 0.32;
  soft(heater, 0.4, 0.56, 0.36, x, 0.36, z, mat(fresh ? "#1f2223" : "#6d675d", { metal: 0.65, rough: 0.42 }), 0.035);
  for (let i = 0; i < 26; i++) {
    const stone_ = new THREE.Mesh(new THREE.DodecahedronGeometry(0.04 + ((i * 7) % 5) * 0.007), mat(["#57534d", "#6b665d", "#46433f"][i % 3], { rough: 1 }));
    stone_.position.set(x - 0.14 + ((i % 5) * 0.07), 0.66 + Math.floor(i / 15) * 0.055 + ((i * 3) % 4) * 0.008, z - 0.11 + (Math.floor(i / 5) % 3) * 0.105);
    stone_.rotation.set(i, i * 2, i * 3);
    stone_.castShadow = true;
    heater.add(stone_);
  }
  for (const y of [0.35, 0.75]) box(heater, 0.035, 0.045, 0.52, x - 0.28, y, z, wood);
  place.put(heater, { solid: false });

  const bx = room.x + room.w * 0.42, bz = room.z + 0.8;
  lathe(place.statics, [[0, 0], [0.085, 0], [0.105, 0.17], [0.095, 0.17], [0.078, 0.02], [0, 0.02]], bx, 0.52, bz, wood);
  ring(place.statics, 0.098, 0.006, bx, 0.57, bz, m.metal, { rx: Math.PI / 2 });
  cylinder(place.statics, 0.009, 0.009, 0.34, bx + 0.06, 0.72, bz, wood, { rz: -0.9 });
  return { look: [room.x + room.w * 0.85, room.z + room.d * 0.3], eye: [room.x + 0.22, room.z + room.d - 0.22] };
}

function hall({ room, decor, place, m, after }) {
  const entry = room.doors.find((d) => d.to === "entry");
  const right = room.x + room.w, doorEdge = entry.at + entry.width / 2;
  const free = right - doorEdge - 0.12;
  if (free > 0.4) {
    const width = Math.min(0.85, free - 0.04);
    const g = against(place.statics, room, "back", doorEdge + 0.08 + width / 2);
    soft(g, width, 0.07, 0.34, 0, 0.43, 0.2, m.wood, 0.02);
    legs(g, [-width / 2 + 0.05, width / 2 - 0.05], [0.08, 0.32], 0.4, 0.016, m.metal);
    for (const [x, c] of [[-0.22, "#3a332d"], [-0.09, "#3a332d"], [0.12, "#9b6a45"], [0.24, "#9b6a45"]]) if (Math.abs(x) < width / 2 - 0.05) soft(g, 0.1, 0.075, 0.24, x, 0.04, 0.22, mat(c, { rough: 0.6 }), 0.034);
    shadow(g, width + 0.2, 0.55, 0, 0.2, 0.5);
    place.put(g);
    const rack = against(decor("back", 1.85), room, "back", doorEdge + 0.08 + width / 2);
    soft(rack, width, 0.08, 0.035, 0, 1.75, 0.035, m.wood, 0.014);
    [[after ? "#c7b9a0" : "#7d6a55", -0.24], ["#33505f", 0.02], ["#5a3f3a", 0.26]].forEach(([colour, x]) => {
      if (Math.abs(x) > width / 2 - 0.08) return;
      const cloth_ = surface(fabric(colour), { rough: 1, side: THREE.DoubleSide });
      lathe(rack, [[0, 0], [0.15, 0.01], [0.115, 0.34], [0.135, 0.56], [0.15, 0.62], [0.06, 0.69], [0.035, 0.73], [0, 0.74]], x, 0.96, 0.11, cloth_, { scale: [1, 1, 0.48] });
      for (const e of [-1, 1]) cylinder(rack, 0.04, 0.032, 0.6, x + e * 0.15, 1.28, 0.11, cloth_, { rz: e * 0.08 });
      cylinder(rack, 0.008, 0.008, 0.08, x, 1.73, 0.08, m.metal, { rx: Math.PI / 2 });
    });
  }
  const left = entry.at - entry.width / 2 - room.x - 0.1;
  if (left > 0.45) {
    const mirror = against(decor("back", 1.85), room, "back", room.x + T + left / 2);
    soft(mirror, Math.min(0.5, left - 0.08), 1.2, 0.035, 0, 1.12, 0.022, m.frame, 0.012);
    box(mirror, Math.min(0.44, left - 0.14), 1.14, 0.006, 0, 1.12, 0.043, mat("#dfe6e8", { metal: 1, rough: 0.04, env: 1.3 }));
  }
  soft(place.statics, 0.72, 0.016, 0.44, entry.at, 0.012, room.z + 0.34, surface(fabric("#5b5249", { contrast: 0.35 }), { rough: 1 }), 0.007);
  return { look: [entry.at, room.z] };
}

function balcony({ room, place, has, m }) {
  const { x, z, w, d } = room;
  const rail = mat(has("balcony") ? "#2c3031" : "#8b8a82", { metal: 0.65, rough: 0.45 });
  const g = place.statics;
  soft(g, w, 0.055, 0.075, x + w / 2, 1.07, z + d - 0.04, has("balcony") ? m.wood : rail, 0.022);
  for (const e of [x + 0.035, x + w - 0.035]) soft(g, 0.06, 0.05, d, e, 1.07, z + d / 2, rail, 0.018);
  for (let px = x + 0.06; px < x + w - 0.02; px += 0.115) box(g, 0.018, 1.02, 0.018, px, 0.54, z + d - 0.04, rail);
  for (const e of [x + 0.035, x + w - 0.035]) for (let pz = z + 0.2; pz < z + d; pz += 0.23) box(g, 0.018, 1.02, 0.018, e, 0.54, pz, rail);
  cylinder(g, 0.28, 0.28, 0.024, x + w - 0.62, 0.64, z + 0.7, m.wood);
  cylinder(g, 0.022, 0.03, 0.62, x + w - 0.62, 0.32, z + 0.7, rail);
  vase(g, x + w - 0.62, 0.652, z + 0.7, m.ceramic);
  chair(g, x + w - 1.18, z + 0.7, Math.PI / 2, m.wood, rail);
  plant(g, x + 0.36, z + 0.92, 0.8, m.pot);
}

const ROOMS = { living: livingRoom, bedroom, kitchen, bathroom, sauna, hall, balcony };

/** Materials for a room's furniture: dated before renovation, styled after. */
export function furnitureMaterials(s, after, lit) {
  const cloth_ = (colour, options) => surface(fabric(colour, options), { rough: 0.95 });
  const glow = mat("#fff3d6", { emissive: lit ? "#ffd48a" : "#3c3326" });
  return {
    wood: surface(planks(after ? s.wood : "#7a4e2a", { rows: 7, spread: 10, seed: 21 }), { rough: after ? 0.42 : 0.6 }),
    upholstery: cloth_(after ? s.fabric : "#80604f", { metres: 0.3, contrast: 0.2 }),
    cushionA: cloth_(after ? s.cushion[0] : "#a2823f"),
    cushionB: cloth_(after ? s.cushion[1] : "#6d5a48"),
    headboard: cloth_(after ? s.fabric : "#7d5f48"),
    linen: cloth_(after ? "#f4f2ec" : "#d8cdb2", { metres: 0.25, contrast: 0.07 }),
    duvet: surface(fabric(after ? s.cushion[0] : "#9d6551", { metres: 0.3, contrast: 0.12 }), { rough: 0.95, side: THREE.DoubleSide }),
    curtain: surface(fabric(after ? "#ded9cc" : "#86664a", { metres: 0.3, contrast: 0.14 }), { rough: 1, side: THREE.DoubleSide }),
    rug: after ? rug("woven", "#d8d1c0", "#b3aa96") : rug("persian", "#7a2f2a", "#27384a"),
    joinery: after ? mat(s.cabinet, { rough: 0.45 }) : surface(planks("#6f4829", { rows: 12, spread: 6, seed: 51, vertical: true }), { rough: 0.6 }),
    newFront: mat(s.cabinet, { rough: 0.38 }),
    newCounter: surface(stone(s.counter, { veins: s.veins }), { rough: 0.22 }),
    tile: s.tile(),
    metal: mat(after ? s.metal : "#8d8b82", { metal: 0.8, rough: 0.36 }),
    frame: mat(after ? s.frame : "#5b3c22", { rough: 0.5 }),
    ceramic: mat(after ? "#ece6da" : "#9c7b55", { rough: 0.22 }),
    pot: mat(after ? "#d9d3c6" : "#a5603c", { rough: 0.55 }),
    shade: mat(after ? "#f0ebe0" : "#cfae72", { rough: 0.8, side: THREE.DoubleSide, emissive: lit ? "#57462a" : "#000000" }),
    glow,
    strip: mat("#fff6e2", { emissive: "#ffe2ad" }),
    artColours: after ? s.art : ["#8d6b3c", "#54624a", "#7c4434"],
  };
}

export function furnishRoom({ room, has, s, after, statics, decor }) {
  const m = furnitureMaterials(s, after, has("lights"));
  return ROOMS[room.type]?.({ room, decor, has, s, after, m, place: placer(room, statics) });
}
