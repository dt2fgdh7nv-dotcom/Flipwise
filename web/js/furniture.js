// Draws furniture, fixtures and appliances. Each piece is built around its own centre with its back toward -z,
// so it can be placed and turned anywhere. What it looks like follows the materials and level picked.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
import { mat, surface, box, soft, cylinder, ball, lathe, tube, ring, plane, contact, cloth } from "./shapes.js";
import { planks, veneer, fabric, stone, tiles, rug, art, terrazzo } from "./textures.js";
import { place } from "./assets.js";
import { applianceFor, finish } from "./materials.js";

const TAU = Math.PI * 2;

/* ------------------------------------------------------------ small things */

const shadow = (g, w, d, x, z, opacity) => contact(g, w, d, x, z, opacity);

/** A group whose z = 0 is the wall behind a piece of depth d. */
function wallSpace(parent, d) {
  const g = new THREE.Group();
  g.position.z = -d / 2;
  parent.add(g);
  return g;
}

function legs(g, xs, zs, height, radius, material) {
  for (const x of xs) for (const z of zs) cylinder(g, radius, radius * 0.7, height, x, height / 2, z, material, { segments: 10 });
}

const hex = (material) => `#${material.color.getHexString()}`;

function greenery(g, x, z, scale, pot) {
  shadow(g, 0.6 * scale, 0.6 * scale, x, z, 0.5);
  if (place(g, "plant", { x, z, turn: 0.6, h: Math.min(1.15, 1.05 * scale) })) return;
  lathe(g, [[0, 0], [0.11, 0], [0.16, 0.3], [0.145, 0.31], [0.13, 0.27], [0, 0.27]], x, 0, z, pot, { scale: [scale, scale, scale] });
  const greens = [mat("#3f6a47", { rough: 0.6 }), mat("#557f52", { rough: 0.6 }), mat("#315a3d", { rough: 0.6 })];
  for (let i = 0; i < 44; i++) {
    const a = i * 2.4, h = 0.34 + (i / 44) * 0.62, r = 0.08 + Math.sin((i / 44) * Math.PI) * 0.22;
    const leaf = ball(g, 0.085, x + Math.cos(a) * r * scale, h * scale, z + Math.sin(a) * r * scale, greens[i % 3], { scale: [scale, scale * 0.16, scale * 0.55] });
    leaf.rotation.set(Math.sin(a) * 0.5, -a, 0.35);
  }
}

function books(g, x, y, z, turn = 0.2) {
  ["#8a4a3c", "#d9cdb4", "#37566a"].forEach((c, i) => box(g, 0.22 - i * 0.015, 0.028, 0.16, x, y + 0.014 + i * 0.029, z, mat(c, { rough: 0.7 }), { ry: turn - i * 0.15 }));
}

const VASES = [["vase-a", 0.3], ["vase-b", 0.22], ["vase-c", 0.27]];
const vase = (g, x, y, z, material, kind = 0) =>
  place(g, VASES[kind][0], { x, y, z, h: VASES[kind][1], turn: kind, colours: { ceramic: hex(material) } }) || lathe(g, [[0, 0], [0.04, 0], [0.065, 0.07], [0.035, 0.17], [0.028, 0.2], [0.038, 0.22]], x, y, z, material);

function fruitBowl(g, x, y, z) {
  if (!place(g, "bowl", { x, y, z, w: 0.32 }))
    lathe(g, [[0, 0], [0.07, 0], [0.14, 0.07], [0.13, 0.075], [0.06, 0.02], [0, 0.02]], x, y, z, mat("#e8e2d4", { rough: 0.3 }));
  ["#d9822b", "#c93f30", "#8fae3e", "#d9822b", "#e0b13a"].forEach((c, i) => ball(g, 0.042, x + Math.cos(i * 1.4) * 0.055, y + 0.065 + (i > 3 ? 0.05 : 0), z + Math.sin(i * 1.4) * 0.055, mat(c, { rough: 0.5 })));
}

function chair(g, x, z, turn, seatMat, legMat, { after = true, level = null } = {}) {
  if (!after && place(g, "old-chair", { x, z, turn, h: 0.92 })) return;
  if (level === "premium" && place(g, "chair-premium", { x, z, turn, h: 0.95 })) return;
  const c = new THREE.Group();
  c.position.set(x, 0, z);
  c.rotation.y = turn;
  soft(c, 0.4, 0.045, 0.4, 0, 0.46, 0, seatMat, 0.02);
  legs(c, [-0.165, 0.165], [-0.165, 0.165], 0.44, 0.018, legMat);
  for (const e of [-0.165, 0.165]) cylinder(c, 0.017, 0.017, 0.42, e, 0.68, -0.175, legMat, { rx: -0.08 });
  soft(c, 0.4, 0.11, 0.028, 0, 0.83, -0.195, seatMat, 0.013, { rx: -0.08 });
  g.add(c);
}

function pendant(g, x, z, height, c) {
  const stem = (px, y) => cylinder(g, 0.005, 0.005, 2.6 - y - 0.1, px, y + 0.1 + (2.6 - y - 0.1) / 2, z, mat("#222423"), { cast: false });
  if (c.lightTier === "premium") {
    const opal = mat("#fff6e6", { emissive: "#ffd9a0", rough: 0.2 });
    const brass = mat("#b8924e", { metal: 0.9, rough: 0.3 });
    box(g, 0.7, 0.014, 0.02, x, height + 0.16, z, brass, { cast: false });
    stem(x, height + 0.1);
    [[-0.32, 0.09, 0.02], [0, 0.115, -0.06], [0.32, 0.08, 0.05]].forEach(([dx, r, dy]) => ball(g, r, x + dx, height + 0.04 + dy, z, opal, { cast: false }));
    return;
  }
  stem(x, height + 0.06);
  lathe(g, [[0.025, 0.17], [0.06, 0.15], [0.16, 0.06], [0.19, 0], [0.183, 0], [0.15, 0.06], [0.055, 0.14], [0.02, 0.155]], x, height, z, c.m.shade, { cast: false });
  ball(g, 0.055, x, height + 0.05, z, c.m.glow, { cast: false });
}

function picture(c, height, width, seed) {
  const g = c.hang(height + 0.35);
  box(g, width, width * 0.72, 0.028, 0, height, 0.016, c.m.frame);
  plane(g, width - 0.06, width * 0.72 - 0.06, 0, height, 0.032, surface(art(seed, c.m.artColours), { rough: 0.6 }));
}

/* ------------------------------------------------------------ materials */

const frontMaterial = (f) => (f.wood ? surface(veneer(f.color, { rows: 9, spread: 7, seed: 41, vertical: true }), { rough: 0.42 }) : mat(f.color, { rough: 0.34 }));

function counterMaterial(f) {
  if (f.stone) return surface(stone(f.color, { veins: f.veins }), { rough: 0.18 });
  if (f.wood) return surface(veneer(f.color, { rows: 6, spread: 9, seed: 12 }), { rough: 0.38 });
  return mat(f.color, { rough: 0.4 });
}

export function tiledMaterial(f, rough = 0.25) {
  if (f.terrazzo) return surface(terrazzo(f.color), { rough });
  if (f.slab) return surface(stone(f.color, { veins: true }), { rough: 0.16 });
  if (f.glass) return mat(f.color, { rough: 0.04, metal: 0.35 });
  return surface(tiles(f.color, f.grout, { n: f.n, metres: f.metres, jitter: f.jitter ?? 3, mottled: f.mottled }), { rough, bump: 1.2 });
}

/** Materials for loose furniture: dated before renovation, your colours after. */
export function furnishings(c) {
  const { after, style: s } = c;
  const fabricColour = after ? c.finish("fabric").color : "#80604f";
  const woodColour = after ? c.finish("wood").color : "#7a4e2a";
  const cloth_ = (colour, options) => surface(fabric(colour, options), { rough: 0.95 });
  const lit = c.has("lights");
  return {
    colours: after ? { wood: woodColour, fabric: fabricColour } : {},
    wood: surface(veneer(woodColour, { rows: 7, spread: 10, seed: 21 }), { rough: after ? 0.42 : 0.6 }),
    upholstery: cloth_(fabricColour, { metres: 0.3, contrast: 0.2, cloth: c.level === "premium" ? "teddy" : c.level === "budget" ? "linen" : "wool" }),
    cushionA: cloth_(after ? s.cushion[0] : "#a2823f"),
    cushionB: cloth_(after ? s.cushion[1] : "#6d5a48", { cloth: "wool" }),
    headboard: cloth_(fabricColour, { cloth: "wool" }),
    linen: cloth_(after ? "#f4f2ec" : "#d8cdb2", { metres: 0.25, contrast: 0.07 }),
    duvet: surface(fabric(after ? s.cushion[0] : "#9d6551", { metres: 0.3, contrast: 0.12 }), { rough: 0.95, side: THREE.DoubleSide }),
    curtain: surface(fabric(after ? "#ded9cc" : "#86664a", { metres: 0.3, contrast: 0.14 }), { rough: 1, side: THREE.DoubleSide }),
    rug: after ? rug("woven", "#d8d1c0", "#b3aa96") : rug("persian", "#7a2f2a", "#27384a"),
    joinery: after ? mat(s.joinery, { rough: 0.45 }) : surface(veneer("#6f4829", { rows: 12, spread: 6, seed: 51, vertical: true }), { rough: 0.6 }),
    metal: mat(after ? s.metal : "#8d8b82", { metal: 0.8, rough: 0.36 }),
    frame: mat(after ? s.frame : "#5b3c22", { rough: 0.5 }),
    ceramic: mat(after ? "#ece6da" : "#9c7b55", { rough: 0.22 }),
    pot: mat(after ? "#d9d3c6" : "#a5603c", { rough: 0.55 }),
    shade: mat(after ? "#f0ebe0" : "#cfae72", { rough: 0.8, side: THREE.DoubleSide, emissive: lit ? "#57462a" : "#000000" }),
    glow: mat("#fff3d6", { emissive: lit ? "#ffd48a" : "#3c3326" }),
    strip: mat("#fff6e2", { emissive: "#ffe2ad" }),
    artColours: after ? s.art : ["#8d6b3c", "#54624a", "#7c4434"],
  };
}

/* ------------------------------------------------------------ living room and bedroom */

function seating(g, c, count) {
  const { m, w, d } = c;
  const sofa = wallSpace(g, d);
  if (c.level === "budget") {
    // Light two-tone sofa on tall wooden legs, with slim arms.
    soft(sofa, w, 0.12, 0.84, 0, 0.3, 0.47, m.upholstery, 0.03);
    legs(sofa, [-w / 2 + 0.07, w / 2 - 0.07], [0.12, 0.82], 0.25, 0.022, m.wood);
    soft(sofa, w - 0.1, 0.42, 0.13, 0, 0.58, 0.1, m.upholstery, 0.05);
    for (const e of [-1, 1]) soft(sofa, 0.08, 0.3, 0.82, e * (w / 2 - 0.04), 0.47, 0.47, m.upholstery, 0.035);
    const inner = w - 0.17;
    for (let i = 0; i < count; i++) {
      const x = -inner / 2 + (inner / count) * (i + 0.5);
      soft(sofa, inner / count - 0.012, 0.11, 0.68, x, 0.415, 0.53, m.upholstery, 0.04);
      soft(sofa, inner / count - 0.03, 0.36, 0.12, x, 0.64, 0.24, m.upholstery, 0.05, { rx: -0.16 });
    }
    shadow(sofa, w + 0.3, 1.2, 0, 0.48, 0.55);
    return { sofa, inner };
  }
  if (c.level === "premium") {
    // Low, deep and wide-armed, standing on a recessed plinth.
    soft(sofa, w - 0.12, 0.07, 0.82, 0, 0.035, 0.49, m.metal, 0.005);
    soft(sofa, w, 0.24, 0.94, 0, 0.19, 0.48, m.upholstery, 0.07);
    soft(sofa, w, 0.42, 0.24, 0, 0.47, 0.14, m.upholstery, 0.11);
    for (const e of [-1, 1]) soft(sofa, 0.24, 0.36, 0.94, e * (w / 2 - 0.12), 0.36, 0.48, m.upholstery, 0.11);
    const inner = w - 0.48, seats = Math.max(1, count - 1);
    for (let i = 0; i < seats; i++) soft(sofa, inner / seats - 0.008, 0.18, 0.72, -inner / 2 + (inner / seats) * (i + 0.5), 0.38, 0.58, m.upholstery, 0.075);
    for (let i = 0; i < count; i++) soft(sofa, inner / count - 0.01, 0.4, 0.2, -inner / 2 + (inner / count) * (i + 0.5), 0.6, 0.33, m.upholstery, 0.095, { rx: -0.2 });
    shadow(sofa, w + 0.35, 1.3, 0, 0.5, 0.75);
    return { sofa, inner };
  }
  soft(sofa, w, 0.2, 0.9, 0, 0.25, 0.49, m.upholstery, 0.05);
  legs(sofa, [-w / 2 + 0.08, w / 2 - 0.08], [0.12, 0.86], 0.15, 0.025, m.wood);
  soft(sofa, w, 0.44, 0.2, 0, 0.55, 0.14, m.upholstery, 0.08);
  for (const e of [-1, 1]) soft(sofa, 0.17, 0.32, 0.9, e * (w / 2 - 0.085), 0.47, 0.49, m.upholstery, 0.075);
  const inner = w - 0.34;
  for (let i = 0; i < count; i++) {
    const x = -inner / 2 + (inner / count) * (i + 0.5);
    soft(sofa, inner / count - 0.012, 0.15, 0.68, x, 0.43, 0.58, m.upholstery, 0.06);
    soft(sofa, inner / count - 0.02, 0.4, 0.17, x, 0.67, 0.31, m.upholstery, 0.08, { rx: -0.14 });
  }
  shadow(sofa, w + 0.35, 1.25, 0, 0.5, 0.7);
  return { sofa, inner };
}

/** The level the toilet, basin and shower were renewed at, or null if they are the old ones. */
const plumbingTier = (c) => c.tier("bathroom") || c.tier("wc") || c.tier("fixtures");

const DRAW = {
  sofa(g, c) {
    if (!c.after && place(g, "old-sofa", { w: c.w, d: c.d, h: 0.95, stretch: true })) {
      shadow(g, c.w + 0.3, 1.25, 0, 0, 0.7);
      return picture(c, 1.52, Math.min(0.8, c.w * 0.4), 31);
    }
    const { sofa, inner } = seating(g, c, c.w > 1.9 ? 3 : 2);
    soft(sofa, 0.4, 0.4, 0.13, -inner / 2 + 0.24, 0.69, 0.45, c.m.cushionA, 0.064, { rx: -0.24, ry: 0.18, rz: 0.08 });
    soft(sofa, 0.36, 0.36, 0.12, inner / 2 - 0.22, 0.67, 0.45, c.m.cushionB, 0.06, { rx: -0.22, ry: -0.2, rz: -0.1 });
    picture(c, 1.52, Math.min(0.8, c.w * 0.4), 31);
  },

  armchair(g, c) {
    const model = !c.after ? "old-armchair" : { mid: "armchair-mid", premium: "armchair-premium" }[c.level];
    if (model && place(g, model, { h: { "armchair-mid": 0.9, "armchair-premium": 1.02 }[model] || 1, colours: c.m.colours })) return shadow(g, c.w + 0.2, c.d + 0.2, 0, 0, 0.6);
    const { sofa } = seating(g, c, 1);
    soft(sofa, 0.32, 0.32, 0.11, 0, 0.66, 0.45, c.m.cushionA, 0.055, { rx: -0.24, ry: 0.15 });
  },

  coffeeTable(g, c) {
    const { m, w, d } = c;
    const model = !c.after ? "old-coffee" : { mid: "coffee-mid", premium: "coffee-premium" }[c.level];
    if (model) {
      const round = model === "coffee-premium", side = Math.min(0.92, d + 0.25);
      const size = round ? { w: side, d: side, h: 0.38, stretch: true } : { w, d, h: 0.4, stretch: true };
      if (place(g, model, { ...size, turn: model === "coffee-mid" ? Math.PI / 2 : 0, colours: m.colours })) {
        const top = size.h + 0.001;
        if (c.after) books(g, -0.16, top, 0.06);
        vase(g, 0.17, top, -0.06, m.ceramic, 1);
        return shadow(g, (round ? side : w) + 0.25, (round ? side : d) + 0.25, 0, 0, 0.45);
      }
    }
    soft(g, w - 0.02, 0.045, d - 0.03, 0, 0.4, 0, m.wood, 0.018);
    box(g, w - 0.14, 0.02, d - 0.15, 0, 0.17, 0, m.wood);
    legs(g, [-w / 2 + 0.07, w / 2 - 0.07], [-d / 2 + 0.07, d / 2 - 0.07], 0.39, 0.02, m.metal);
    books(g, -0.22, 0.423, 0);
    vase(g, 0.24, 0.423, -0.04, m.ceramic);
    shadow(g, w + 0.27, d + 0.25, 0, 0, 0.45);
  },

  rug(g, c) {
    box(g, c.w, 0.018, c.d, 0, 0.009, 0, surface(c.m.rug, { rough: 1 }), { cast: false });
  },

  tvUnit(g, c) {
    const { m, w } = c;
    const tv = wallSpace(g, c.d);
    if (!(c.level === "premium" && place(tv, "tv-premium", { z: 0.21, w, h: 0.49, d: 0.4, stretch: true }))) {
      soft(tv, w, 0.34, 0.4, 0, 0.32, 0.21, m.wood, 0.012);
      for (let i = 0; i < 3; i++) {
        const x = -w / 2 + (w / 3) * (i + 0.5);
        box(tv, w / 3 - 0.012, 0.3, 0.008, x, 0.32, 0.414, m.wood);
        box(tv, 0.09, 0.012, 0.012, x, 0.4, 0.424, m.metal);
      }
      legs(tv, [-w / 2 + 0.07, w / 2 - 0.07], [0.07, 0.35], 0.15, 0.018, m.metal);
    }
    if (!c.after && place(tv, "old-tv", { y: 0.49, z: 0.21, h: 0.5 })) return shadow(tv, w + 0.25, 0.65, 0, 0.21, 0.5);
    if (c.after) place(tv, "succulent", { x: w / 2 - 0.14, y: 0.49, z: 0.2, h: 0.24 });
    const screen = Math.min(1.2, w * 0.78);
    soft(tv, screen, screen * 0.57, 0.032, 0, 0.99, 0.09, mat("#0c0e10", { rough: 0.12, metal: 0.35 }), 0.006);
    box(tv, 0.24, 0.02, 0.14, 0, 0.5, 0.14, m.metal);
    box(tv, 0.04, 0.16, 0.025, 0, 0.57, 0.08, m.metal);
    shadow(tv, w + 0.25, 0.65, 0, 0.21, 0.5);
  },

  bookshelf(g, c) {
    const { m, w, d } = c;
    const s = wallSpace(g, d);
    if (c.after && c.level !== "budget" && place(s, "shelf-mid", { z: d / 2, w, h: 1.88, d: d - 0.02, stretch: true, colours: m.colours })) {
      books(s, -w * 0.22, 1.125, d / 2, 0.3);
      vase(s, w * 0.2, 1.125, d / 2, m.ceramic, 2);
      place(s, "basket", { x: 0, y: 1.48, z: d / 2, w: Math.min(0.36, w - 0.2) });
      return shadow(s, w + 0.15, d + 0.2, 0, d / 2, 0.5);
    }
    for (const e of [-1, 1]) box(s, 0.024, 1.9, d - 0.02, e * (w / 2 - 0.012), 0.95, d / 2, m.wood);
    const spines = ["#8a4a3c", "#d9cdb4", "#37566a", "#5c6b4e", "#c49a45", "#2f3436"];
    for (let shelf = 0; shelf < 5; shelf++) {
      const y = 0.06 + shelf * 0.44;
      box(s, w - 0.03, 0.024, d - 0.02, 0, y, d / 2, m.wood);
      if (shelf === 4) continue;
      let x = -w / 2 + 0.07;
      for (let i = 0; x < w / 2 - 0.12; i++) {
        const t = 0.022 + ((i * 7 + shelf * 3) % 4) * 0.009, h = 0.2 + ((i * 5 + shelf) % 5) * 0.022;
        if ((i + shelf * 2) % 9 === 7) {
          vase(s, x + 0.08, y + 0.012, d / 2, m.ceramic);
          x += 0.18;
          continue;
        }
        box(s, t, h, d * 0.6, x + t / 2, y + 0.012 + h / 2, d * 0.42, mat(spines[(i + shelf) % spines.length], { rough: 0.7 }));
        x += t + 0.003;
      }
    }
    shadow(s, w + 0.15, d + 0.2, 0, d / 2, 0.5);
  },

  floorLamp(g, c) {
    const { m } = c;
    cylinder(g, 0.14, 0.15, 0.025, 0, 0.012, 0, m.metal);
    cylinder(g, 0.011, 0.011, 1.45, 0, 0.74, 0, m.metal);
    lathe(g, [[0.2, 0], [0.12, 0.22], [0.115, 0.22], [0.19, 0]], 0, 1.43, 0, m.shade);
    ball(g, 0.045, 0, 1.5, 0, m.glow, { cast: false });
  },

  plant: (g, c) => greenery(g, 0, 0, Math.min(c.w, c.d) * 2.05, c.m.pot),

  desk(g, c) {
    const { m, w, d } = c;
    const s = wallSpace(g, d);
    soft(s, w, 0.035, 0.6, 0, 0.74, 0.31, m.wood, 0.012);
    legs(s, [-w / 2 + 0.06, w / 2 - 0.06], [0.07, 0.55], 0.73, 0.022, m.metal);
    soft(s, 0.34, 0.012, 0.23, -0.05, 0.765, 0.36, mat("#9ea2a5", { metal: 0.8, rough: 0.35 }), 0.005);
    soft(s, 0.34, 0.22, 0.012, -0.05, 0.87, 0.23, mat("#14171a", { rough: 0.15, metal: 0.4 }), 0.004, { rx: -0.18 });
    if (!c.after || !place(s, "desk-lamp", { x: w / 2 - 0.16, y: 0.758, z: 0.26, h: 0.56, turn: -0.9 })) {
      lathe(s, [[0.1, 0], [0.06, 0.1], [0.055, 0.1], [0.093, 0]], w / 2 - 0.18, 1.03, 0.2, m.shade);
      cylinder(s, 0.008, 0.008, 0.3, w / 2 - 0.18, 0.9, 0.2, m.metal);
    }
    books(s, -w / 2 + 0.2, 0.76, 0.22, 0.4);
    chair(s, 0, Math.min(d - 0.22, 0.82), Math.PI, m.wood, m.metal, { after: c.after });
    shadow(s, w + 0.2, 0.8, 0, 0.35, 0.4);
  },

  diningSmall(g, c) {
    const { m } = c;
    if (c.after || !place(g, "old-table", { h: 0.75 })) {
      cylinder(g, 0.38, 0.38, 0.032, 0, 0.74, 0, m.wood);
      cylinder(g, 0.032, 0.045, 0.72, 0, 0.36, 0, m.metal);
      cylinder(g, 0.22, 0.24, 0.02, 0, 0.012, 0, m.metal);
    }
    chair(g, -0.48, 0, Math.PI / 2, m.wood, m.metal, c);
    chair(g, 0.48, 0, -Math.PI / 2, m.wood, m.metal, c);
    vase(g, 0.05, 0.757, -0.05, m.ceramic);
    shadow(g, 1.4, 0.95, 0, 0, 0.4);
    if (c.has("lights") && c.lightTier !== "budget") pendant(c.hang(1.15, true, false), 0, 0, 1.62, c);
  },

  dining(g, c) {
    const { m, w } = c;
    soft(g, w, 0.035, 0.82, 0, 0.74, 0, m.wood, 0.012);
    legs(g, [-w / 2 + 0.08, w / 2 - 0.08], [-0.32, 0.32], 0.73, 0.028, m.metal);
    for (const x of [-w / 4, w / 4]) {
      chair(g, x, -0.6, 0, m.wood, m.metal, c);
      chair(g, x, 0.6, Math.PI, m.wood, m.metal, c);
    }
    vase(g, 0, 0.758, 0, m.ceramic);
    fruitBowl(g, 0.3, 0.758, 0.05);
    shadow(g, w + 0.4, 1.9, 0, 0, 0.35);
    if (c.has("lights") && c.lightTier !== "budget") pendant(c.hang(1.15, true, false), 0, 0, 1.62, c);
  },

  bed(g, c) {
    const { m } = c;
    const width = c.w - 0.14, length = c.d - 0.14;
    const b = wallSpace(g, c.d);
    soft(b, c.w, 0.72, 0.1, 0, 0.66, 0.05, m.headboard, 0.045);
    legs(b, [-width / 2 + 0.06, width / 2 - 0.06], [0.2, length - 0.04], 0.14, 0.028, m.wood);
    soft(b, width + 0.05, 0.18, length, 0, 0.23, length / 2 + 0.09, m.wood, 0.02);
    soft(b, width - 0.02, 0.21, length - 0.06, 0, 0.42, length / 2 + 0.09, m.linen, 0.075);
    const cover = length * 0.72;
    cloth(b, width + 0.26, cover, 36, 36, (u, v) => {
      const over = Math.max(0, Math.abs(u) - (width / 2 - 0.035));
      const y = 0.566 - Math.min(0.27, over * 2) + 0.016 * Math.sin(u * 9 + v * 7) + 0.01 * Math.sin(v * 19 - u * 6);
      return [Math.sign(u) * Math.min(Math.abs(u), width / 2 + 0.035), y, length - cover / 2 + 0.11 - v];
    }, m.duvet);
    soft(b, width + 0.04, 0.05, 0.2, 0, 0.585, length - cover + 0.17, m.linen, 0.022);
    if (width > 1.15) for (const e of [-1, 1]) soft(b, width * 0.42, 0.14, 0.34, e * width * 0.235, 0.585, 0.36, m.linen, 0.068, { rx: 0.1, ry: e * 0.05 });
    else soft(b, width * 0.72, 0.14, 0.34, 0, 0.585, 0.36, m.linen, 0.068, { rx: 0.1 });
    shadow(b, width + 0.4, length + 0.3, 0, length / 2 + 0.08, 0.65);
    picture(c, 1.55, Math.min(0.85, width * 0.55), 47);
  },

  nightstand(g, c) {
    const { m } = c;
    const s = wallSpace(g, c.d);
    const model = !c.after ? "old-nightstand" : c.level === "budget" ? null : "nightstand-mid";
    if (!model || !place(s, model, { z: 0.19, w: c.w - 0.02, h: 0.47, d: 0.36, stretch: true, colours: m.colours })) {
      soft(s, c.w - 0.02, 0.4, 0.34, 0, 0.27, 0.19, m.wood, 0.015);
      box(s, 0.3, 0.008, 0.008, 0, 0.33, 0.365, m.metal);
      legs(s, [-0.15, 0.15], [0.06, 0.32], 0.07, 0.014, m.metal);
    }
    lathe(s, [[0, 0], [0.07, 0], [0.05, 0.14], [0.012, 0.19]], 0, 0.47, 0.18, m.ceramic);
    lathe(s, [[0.12, 0], [0.085, 0.13], [0.08, 0.13], [0.113, 0]], 0, 0.65, 0.18, m.shade);
    ball(s, 0.03, 0, 0.69, 0.18, m.glow, { cast: false });
    shadow(s, 0.55, 0.5, 0, 0.19, 0.5);
  },

  wardrobe(g, c) {
    const { m, w } = c;
    const s = wallSpace(g, c.d);
    soft(s, w, 2.14, 0.55, 0, 1.08, 0.28, m.joinery, 0.008);
    const doors = w > 1 ? 3 : 2;
    for (let i = 0; i < doors; i++) {
      const x = -w / 2 + (w / doors) * (i + 0.5);
      soft(s, w / doors - 0.009, 2.06, 0.018, x, 1.08, 0.562, m.joinery, 0.004);
      box(s, 0.014, 0.22, 0.022, x + (w / doors) * 0.36, 1.1, 0.582, m.metal);
    }
    shadow(s, w + 0.2, 0.75, 0, 0.28, 0.55);
  },

  dresser(g, c) {
    const { m, w, d } = c;
    const s = wallSpace(g, d);
    if (!c.after && place(s, "old-dresser", { z: d / 2, w, h: 0.95, d, stretch: true })) return shadow(s, w + 0.2, d + 0.25, 0, d / 2, 0.5);
    soft(s, w, 0.72, d - 0.03, 0, 0.46, d / 2, m.wood, 0.012);
    for (let i = 0; i < 3; i++) {
      box(s, w - 0.03, 0.214, 0.008, 0, 0.23 + i * 0.228, d - 0.012, m.wood);
      box(s, 0.16, 0.012, 0.012, 0, 0.29 + i * 0.228, d - 0.004, m.metal);
    }
    legs(s, [-w / 2 + 0.06, w / 2 - 0.06], [0.06, d - 0.08], 0.1, 0.018, m.metal);
    vase(s, -w / 4, 0.82, d / 2, m.ceramic, 2);
    books(s, w / 4, 0.82, d / 2);
    place(s, "succulent", { x: 0.02, y: 0.82, z: d / 2, h: 0.2 });
    shadow(s, w + 0.2, d + 0.25, 0, d / 2, 0.5);
  },

  hallBench(g, c) {
    const { m, w, after } = c;
    const s = wallSpace(g, c.d);
    soft(s, w, 0.07, 0.34, 0, 0.43, 0.19, m.wood, 0.02);
    legs(s, [-w / 2 + 0.05, w / 2 - 0.05], [0.07, 0.31], 0.4, 0.016, m.metal);
    for (const [x, colour] of [[-0.22, "#3a332d"], [-0.09, "#3a332d"], [0.12, "#9b6a45"], [0.24, "#9b6a45"]])
      if (Math.abs(x) < w / 2 - 0.05) soft(s, 0.1, 0.075, 0.24, x, 0.04, 0.2, mat(colour, { rough: 0.6 }), 0.034);
    shadow(s, w + 0.2, 0.55, 0, 0.19, 0.5);
    const rack = c.hang(1.85);
    soft(rack, w, 0.08, 0.035, 0, 1.75, 0.03, m.wood, 0.014);
    for (const [colour, x] of [[after ? "#c7b9a0" : "#7d6a55", -0.24], ["#33505f", 0.02], ["#5a3f3a", 0.26]]) {
      if (Math.abs(x) > w / 2 - 0.08) continue;
      const coat = surface(fabric(colour), { rough: 1, side: THREE.DoubleSide });
      lathe(rack, [[0, 0], [0.15, 0.01], [0.115, 0.34], [0.135, 0.56], [0.15, 0.62], [0.06, 0.69], [0.035, 0.73], [0, 0.74]], x, 0.96, 0.11, coat, { scale: [1, 1, 0.48] });
      for (const e of [-1, 1]) cylinder(rack, 0.04, 0.032, 0.6, x + e * 0.15, 1.28, 0.11, coat, { rz: e * 0.08 });
      cylinder(rack, 0.008, 0.008, 0.08, x, 1.73, 0.08, m.metal, { rx: Math.PI / 2 });
    }
  },

  patio(g, c) {
    const { m } = c;
    const rail = mat("#2c3031", { metal: 0.65, rough: 0.45 });
    cylinder(g, 0.28, 0.28, 0.024, 0.34, 0.64, 0, m.wood);
    cylinder(g, 0.022, 0.03, 0.62, 0.34, 0.32, 0, rail);
    vase(g, 0.34, 0.652, 0, m.ceramic);
    chair(g, -0.28, 0, Math.PI / 2, m.wood, rail);
    shadow(g, 1.4, 0.8, 0, 0, 0.35);
  },

  saunaBenches(g, c) {
    const fresh = c.has("sauna");
    const material = fresh ? c.finish("saunaWood", c.tier("sauna")) : null;
    const wood = surface(planks(material ? material.color : "#8a6440", { rows: 12, worn: !fresh, seed: 33 }), { rough: 0.65 });
    const s = wallSpace(g, c.d);
    const width = c.w;
    for (let i = 0; i < 5; i++) soft(s, width, 0.035, 0.1, 0, 0.94, 0.07 + i * 0.115, wood, 0.012);
    for (let i = 0; i < 3; i++) soft(s, width, 0.035, 0.1, 0, 0.5, 0.68 + i * 0.115, wood, 0.012);
    box(s, width, 0.09, 0.025, 0, 0.89, 0.575, wood);
    box(s, width, 0.09, 0.025, 0, 0.45, 0.965, wood);
    for (const e of [-1, 1]) box(s, 0.06, 0.9, 0.52, e * (width / 2 - 0.05), 0.46, 0.3, wood);
    const back = c.hang(1.6);
    for (const y of [1.35, 1.53]) soft(back, width, 0.09, 0.03, 0, y, 0.03, wood, 0.01);
    if (fresh && c.tier("sauna") !== "budget") {
      const glow = mat("#fff0d0", { emissive: "#ffb45c" });
      box(s, width - 0.1, 0.012, 0.02, 0, 0.85, 0.56, glow, { cast: false });
      box(s, width - 0.1, 0.012, 0.02, 0, 0.41, 0.95, glow, { cast: false });
    }
    lathe(s, [[0, 0], [0.085, 0], [0.105, 0.17], [0.095, 0.17], [0.078, 0.02], [0, 0.02]], -width * 0.2, 0.52, 0.8, wood);
    ring(s, 0.098, 0.006, -width * 0.2, 0.57, 0.8, c.m.metal, { rx: Math.PI / 2 });
    cylinder(s, 0.009, 0.009, 0.34, -width * 0.2 + 0.06, 0.72, 0.8, wood, { rz: -0.9 });
  },

  heater(g, c) {
    const fresh = c.has("sauna");
    const tier = fresh ? c.tier("sauna") : null;
    const guard = surface(planks(fresh ? c.finish("saunaWood", tier).color : "#8a6440", { rows: 10, seed: 34 }), { rough: 0.65 });
    const rocks = ["#57534d", "#6b665d", "#46433f"].map((colour) => mat(colour, { rough: 1 }));
    const pillar = tier === "premium";
    const top = pillar ? 1.02 : 0.66;
    if (pillar) {
      const steel = mat("#1c1e1f", { metal: 0.7, rough: 0.4 });
      for (const [x, z] of [[-0.15, -0.13], [0.15, -0.13], [-0.15, 0.13], [0.15, 0.13]]) cylinder(g, 0.012, 0.012, 0.98, x, 0.5, z, steel);
      for (const y of [0.08, 0.5, 0.98]) ring(g, 0.2, 0.01, 0, y, 0, steel, { rx: Math.PI / 2 });
    } else soft(g, 0.4, 0.56, 0.36, 0, 0.36, 0, mat(fresh ? "#1f2223" : "#6d675d", { metal: 0.65, rough: 0.42 }), 0.035);
    const count = pillar ? 90 : 26;
    for (let i = 0; i < count; i++) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.04 + ((i * 7) % 5) * 0.007), rocks[i % 3]);
      const y = pillar ? 0.1 + (i / count) * 0.92 : top + Math.floor(i / 15) * 0.055 + ((i * 3) % 4) * 0.008;
      rock.position.set(-0.14 + (i % 5) * 0.07, y, -0.11 + (Math.floor(i / 5) % 3) * 0.105);
      rock.rotation.set(i, i * 2, i * 3);
      rock.castShadow = true;
      g.add(rock);
    }
    for (const y of [0.35, 0.75]) box(g, 0.035, 0.045, 0.52, -0.28, y, 0, guard);
  },

  /* ---------------------------------------------------------- bathroom */

  toilet(g, c) {
    const renewed = !!plumbingTier(c);
    const tier = plumbingTier(c);
    const porcelain = mat(renewed ? "#fbfbf8" : "#e6dcb8", { rough: 0.18 });
    const metal = renewed ? mat(c.finish("fittings", tier).color, { metal: 0.9, rough: 0.22 }) : mat("#b3b1a6", { metal: 0.9, rough: 0.45 });
    const s = wallSpace(g, c.d);
    if (renewed && tier === "premium") {
      const wall = tiledMaterial(c.finish("wetWall", tier));
      box(s, 0.62, 1.12, 0.14, 0, 0.56, 0.07, wall);
      soft(s, 0.24, 0.16, 0.012, 0, 0.94, 0.146, metal, 0.005);
      lathe(s, [[0, 0.17], [0.09, 0.18], [0.16, 0.3], [0.19, 0.4], [0.165, 0.41], [0.12, 0.34], [0, 0.32]], 0, 0, 0.42, porcelain, { scale: [1, 1, 1.38] });
      soft(s, 0.38, 0.03, 0.5, 0, 0.43, 0.43, porcelain, 0.014);
      return;
    }
    soft(s, 0.39, 0.36, 0.17, 0, 0.64, 0.095, porcelain, 0.045);
    cylinder(s, 0.025, 0.025, 0.012, 0, 0.826, 0.095, metal);
    lathe(s, [[0, 0], [0.105, 0.01], [0.11, 0.17], [0.175, 0.32], [0.19, 0.4], [0.16, 0.405], [0.12, 0.33], [0, 0.3]], 0, 0, 0.39, porcelain, { scale: [1, 1, 1.26] });
    ring(s, 0.155, 0.026, 0, 0.42, 0.39, porcelain, { rx: Math.PI / 2, scale: [1, 1.26, 0.6] });
    if (renewed) soft(s, 0.36, 0.035, 0.46, 0, 0.44, 0.39, porcelain, 0.016);
    else soft(s, 0.34, 0.36, 0.028, 0, 0.62, 0.2, porcelain, 0.013, { rx: -0.14 });
    shadow(s, 0.55, 0.72, 0, 0.35, 0.55);
  },

  basin(g, c) {
    const renewed = !!plumbingTier(c);
    const tier = plumbingTier(c);
    const porcelain = mat(renewed ? "#fbfbf8" : "#e6dcb8", { rough: 0.18 });
    const metal = renewed ? mat(c.finish("fittings", tier).color, { metal: 0.9, rough: 0.22 }) : mat("#b3b1a6", { metal: 0.9, rough: 0.45 });
    const s = wallSpace(g, c.d);
    const cabinet = renewed && tier !== "budget";
    if (cabinet) {
      const vanity = c.finish("vanity", tier);
      const front = vanity.wood ? surface(veneer(vanity.color, { rows: 5, seed: 8 }), { rough: 0.42 }) : mat(vanity.color, { rough: 0.35 });
      const width = tier === "premium" ? c.w + 0.14 : c.w - 0.04;
      soft(s, width, 0.38, 0.44, 0, 0.61, 0.23, front, 0.012);
      box(s, width - 0.06, 0.006, 0.004, 0, 0.63, 0.453, mat("#3b2c1e"));
      for (const y of [0.71, 0.53]) box(s, width * 0.34, 0.012, 0.014, 0, y, 0.458, metal);
      if (tier === "premium") {
        soft(s, width + 0.03, 0.035, 0.47, 0, 0.82, 0.24, surface(stone(c.finish("wetWall", tier).color, { veins: true }), { rough: 0.15 }), 0.008);
        lathe(s, [[0, 0], [0.12, 0], [0.2, 0.11], [0.188, 0.112], [0.11, 0.018], [0, 0.018]], 0, 0.838, 0.25, porcelain, { scale: [1.15, 1, 0.9] });
      } else {
        soft(s, width + 0.02, 0.07, 0.46, 0, 0.835, 0.235, porcelain, 0.028);
        soft(s, width * 0.7, 0.006, 0.27, 0, 0.871, 0.265, mat("#d5d9da", { rough: 0.12 }), 0.003);
      }
    } else {
      soft(s, 0.52, 0.15, 0.4, 0, 0.8, 0.21, porcelain, 0.07);
      soft(s, 0.38, 0.006, 0.25, 0, 0.877, 0.23, mat(renewed ? "#d5d9da" : "#c9bd97", { rough: 0.3 }), 0.003);
      cylinder(s, 0.06, 0.08, 0.72, 0, 0.36, 0.13, renewed ? porcelain : mat("#a8a596", { metal: 0.5, rough: 0.6 }));
    }
    const tapHeight = tier === "premium" ? 1.08 : 0.99;
    tube(s, [[0, 0.86, 0.06], [0, tapHeight, 0.06], [0, tapHeight + 0.03, 0.12], [0, tapHeight - 0.01, 0.18]], 0.013, metal);
    for (const [x, colour, h] of [[-0.23, "#3f6e78", 0.14], [-0.17, "#e9e4d8", 0.11], [0.23, "#b8674f", 0.09]]) cylinder(s, 0.028, 0.028, h, x, 0.87 + h / 2, 0.08, mat(colour, { rough: 0.3 }));
    shadow(s, 0.8, 0.6, 0, 0.23, 0.35);

    const mirror = c.hang(1.9);
    const silver = mat("#dfe6e8", { metal: 1, rough: 0.04, env: 1.3 });
    if (tier === "premium") {
      box(mirror, 0.86, 0.84, 0.01, 0, 1.52, 0.006, mat("#fff3da", { emissive: "#ffdfa8" }), { cast: false });
      box(mirror, 0.8, 0.78, 0.02, 0, 1.52, 0.022, silver);
    } else if (tier === "mid") {
      cylinder(mirror, 0.3, 0.3, 0.016, 0, 1.46, 0.016, silver, { rx: Math.PI / 2, segments: 40 });
      ring(mirror, 0.3, 0.012, 0, 1.46, 0.026, metal);
    } else {
      box(mirror, 0.42, 0.52, 0.018, 0, 1.45, 0.014, mat(renewed ? "#eceae4" : "#8d7a58"));
      box(mirror, 0.37, 0.47, 0.006, 0, 1.45, 0.028, silver);
    }
    if (c.has("lights")) soft(mirror, 0.42, 0.045, 0.06, 0, 1.96, 0.045, c.m.strip, 0.02);
    // A towel on a rail beside the basin.
    const towel = surface(fabric(renewed ? "#dcd8cd" : "#b4715c"), { rough: 1 });
    if (!c.wallBeside(-1)) {
      cylinder(mirror, 0.01, 0.01, 0.3, -0.52, 1.3, 0.07, metal, { rz: Math.PI / 2 });
      soft(mirror, 0.24, 0.46, 0.03, -0.52, 1.09, 0.08, towel, 0.014);
    }
  },

  handBasin(g, c) {
    const tier = plumbingTier(c);
    const porcelain = mat(tier ? "#fbfbf8" : "#e6dcb8", { rough: 0.18 });
    const metal = tier ? mat(c.finish("fittings", tier).color, { metal: 0.9, rough: 0.22 }) : mat("#b3b1a6", { metal: 0.9, rough: 0.45 });
    const s = wallSpace(g, c.d), w = c.w - 0.02, d = c.d;
    if (tier && tier !== "budget") {
      const vanity = c.finish("vanity", tier);
      soft(s, w, 0.42, d - 0.03, 0, 0.58, d / 2, vanity.wood ? surface(veneer(vanity.color, { rows: 5, seed: 8 }), { rough: 0.42 }) : mat(vanity.color, { rough: 0.35 }), 0.01);
      box(s, 0.012, 0.14, 0.014, w / 2 - 0.05, 0.62, d - 0.008, metal);
    } else cylinder(s, 0.035, 0.035, 0.16, 0, 0.7, 0.1, metal);
    soft(s, w + 0.01, 0.09, d, 0, 0.835, d / 2, porcelain, 0.03);
    soft(s, w * 0.72, 0.006, d * 0.55, 0, 0.881, d * 0.58, mat(tier ? "#d5d9da" : "#c9bd97", { rough: 0.15 }), 0.003);
    tube(s, [[0, 0.87, 0.045], [0, 0.98, 0.045], [0, 1, 0.08], [0, 0.97, 0.13]], 0.011, metal);
    const mirror = c.hang(1.9), silver = mat("#dfe6e8", { metal: 1, rough: 0.04, env: 1.3 });
    if (tier === "premium") {
      box(mirror, w + 0.05, 0.96, 0.01, 0, 1.52, 0.006, mat("#fff3da", { emissive: "#ffdfa8" }), { cast: false });
      box(mirror, w, 0.9, 0.02, 0, 1.52, 0.022, silver);
    } else if (tier === "mid") {
      cylinder(mirror, w / 2, w / 2, 0.016, 0, 1.45, 0.016, silver, { rx: Math.PI / 2, segments: 40 });
      ring(mirror, w / 2, 0.01, 0, 1.45, 0.026, metal);
    } else {
      box(mirror, 0.34, 0.46, 0.018, 0, 1.45, 0.014, mat(tier ? "#eceae4" : "#8d7a58"));
      box(mirror, 0.29, 0.41, 0.006, 0, 1.45, 0.028, silver);
    }
    shadow(s, w + 0.15, d + 0.15, 0, d / 2, 0.25);
  },

  shower(g, c) {
    const renewed = !!plumbingTier(c);
    const tier = plumbingTier(c);
    const size = c.w, half = size / 2;
    const metal = renewed ? mat(c.finish("fittings", tier).color, { metal: 0.9, rough: 0.22 }) : mat("#b3b1a6", { metal: 0.9, rough: 0.45 });
    // Which of the two sides is against a wall: the screen goes on the other one.
    const corner = c.wallBeside(1) ? 1 : -1;
    const open = -corner * half;
    const back = wallSpace(g, c.d);
    cylinder(back, 0.012, 0.012, 1.15, 0, 1.5, 0.03, metal);
    const head = c.hang(2.1);
    head.position.z = -c.d / 2;
    if (tier === "premium") {
      cylinder(head, 0.012, 0.012, 0.4, 0, 2.36, 0.42, metal);
      cylinder(head, 0.17, 0.17, 0.02, 0, 2.15, 0.42, metal);
    } else {
      tube(head, [[0, 2.02, 0.03], [0, 2.08, 0.14], [0, 2.05, 0.3]], 0.012, metal);
      cylinder(head, 0.1, 0.1, 0.022, 0, 2.03, 0.3, metal);
    }
    soft(back, 0.2, 0.06, 0.06, 0, 1.05, 0.05, metal, 0.025);
    cylinder(g, 0.06, 0.06, 0.004, 0, 0.006, 0, mat("#8d9294", { metal: 0.9, rough: 0.3 }));
    if (tier === "mid" || tier === "premium") {
      const height = tier === "premium" ? 2.25 : 1.96;
      const glass = mat("#cfe6ec", { opacity: 0.15, rough: 0.03, metal: 0.2 });
      const screen = c.hang(1.15, true, false);
      box(screen, 0.012, height, size - 0.06, open, height / 2 + 0.01, 0, glass, { cast: false });
      for (const y of [height + 0.02, 0.022]) box(screen, 0.026, 0.022, size - 0.04, open, y, 0, metal);
      box(screen, 0.026, height, 0.026, open, height / 2, half - 0.03, metal);
      if (tier === "premium") {
        const niche = c.hang(1.5);
        niche.position.z = -c.d / 2;
        box(niche, 0.4, 0.28, 0.03, 0.18 * corner, 1.25, 0.015, mat("#3a3d3e", { rough: 0.4 }));
        for (const [dx, colour] of [[-0.1, "#3f6e78"], [0, "#e9e4d8"], [0.1, "#b8674f"]]) cylinder(niche, 0.03, 0.03, 0.17, 0.18 * corner + dx, 1.2, 0.05, mat(colour, { rough: 0.3 }));
      }
    } else {
      // Budget and the old bathroom: a curtain on a rail.
      const curtain = mat(renewed ? "#e8e6df" : "#c58a72", { rough: 0.5, side: THREE.DoubleSide });
      const drape = c.hang(1.15, true, false);
      cloth(drape, size - 0.08, 1.75, 36, 3, (x, y) => [open + Math.sin(x * 55) * 0.028, 1.1 + y, x], curtain);
      cylinder(drape, 0.01, 0.01, size - 0.04, open, 2.0, 0, metal, { rx: Math.PI / 2 });
      if (renewed) soft(g, size - 0.04, 0.05, size - 0.04, 0, 0.025, 0, mat("#f6f6f2", { rough: 0.2 }), 0.02);
    }
    soft(g, 0.55, 0.014, 0.34, 0, 0.01, half + 0.22, surface(fabric(renewed ? "#8f9a97" : "#a5765c", { contrast: 0.3 }), { rough: 1 }), 0.006);
  },

  washer(g, c) {
    const s = wallSpace(g, c.d);
    const washer = c.appliance("washer"), dryer = c.appliance("dryer");
    const metal = mat("#c4c8ca", { metal: 0.85, rough: 0.3 });
    const body = mat(washer === "keep" ? "#e6e2d4" : "#f4f5f4", { rough: 0.3, metal: 0.15 });
    const machine = (base, drum) => {
      soft(s, 0.59, 0.84, 0.54, 0, base + 0.43, 0.29, body, 0.025);
      ring(s, drum, 0.028, 0, base + 0.39, 0.565, metal);
      cylinder(s, drum - 0.02, drum - 0.02, 0.02, 0, base + 0.39, 0.566, mat("#141a20", { rough: 0.06, metal: 0.5 }), { rx: Math.PI / 2 });
      box(s, 0.55, 0.11, 0.008, 0, base + 0.77, 0.566, mat(washer === "keep" ? "#c9c4b2" : "#2f3436", { rough: 0.3 }));
      cylinder(s, 0.032, 0.032, 0.03, 0.16, base + 0.77, 0.575, metal, { rx: Math.PI / 2 });
    };
    machine(0.01, washer === "w9" || washer === "combo" ? 0.19 : 0.16);
    if (dryer !== "keep") machine(0.87, 0.18);
    shadow(s, 0.75, 0.75, 0, 0.29, 0.55);
  },

  /* ---------------------------------------------------------- utility room, closet and storage */

  utilityRun(g, c) {
    const tier = c.tier("utility"), s = wallSpace(g, c.d), { w } = c;
    const front = tier ? frontMaterial(c.finish("fronts", tier)) : surface(veneer("#8a6a45", { rows: 9, spread: 7, seed: 41, vertical: true }), { rough: 0.6 });
    const top = tier ? counterMaterial(c.finish("counter", tier)) : mat("#b9b3a2", { rough: 0.5 });
    const metal = mat(tier ? "#c4c8ca" : "#a5a396", { metal: 0.85, rough: 0.3 }), count = Math.max(1, Math.round(w / 0.55)), one = w / count;
    box(s, w, 0.08, 0.5, 0, 0.04, 0.26, mat("#2c2f30", { rough: 0.8 }));
    for (let i = 0; i < count; i++) {
      const x = -w / 2 + one * (i + 0.5);
      soft(s, one - 0.006, 0.78, 0.56, x, 0.47, 0.285, front, 0.005);
      box(s, 0.012, 0.16, 0.014, x + one / 2 - 0.05, 0.74, 0.572, metal);
    }
    soft(s, w + 0.01, 0.035, 0.6, 0, 0.88, 0.3, top, 0.006);
    const sink = -w / 2 + Math.min(0.32, w / 2);
    soft(s, 0.46, 0.012, 0.4, sink, 0.899, 0.31, metal, 0.004);
    box(s, 0.38, 0.006, 0.32, sink, 0.905, 0.31, mat("#7f8587", { metal: 0.8, rough: 0.35 }));
    tube(s, [[sink, 0.9, 0.09], [sink, 1.16, 0.09], [sink, 1.2, 0.17], [sink, 1.14, 0.25]], 0.012, metal);
    soft(s, 0.3, 0.16, 0.24, w / 2 - 0.24, 0.98, 0.28, c.m.linen, 0.05);
    const up = c.hang(1.9, false, true);
    for (let i = 0; i < count; i++) soft(up, one - 0.006, 0.62, 0.32, -w / 2 + one * (i + 0.5), 1.78, 0.165, front, 0.005);
    shadow(s, w + 0.2, 0.85, 0, 0.3, 0.5);
  },

  clothesRail(g, c) {
    const s = wallSpace(g, c.d), { w, d, m } = c, fresh = c.has("fitted") || (c.after && c.level !== "budget" && c.has("floor"));
    const frame = fresh ? m.wood : surface(veneer(c.after ? "#c9a677" : "#7a5634", { rows: 7, spread: 10, seed: 21 }), { rough: 0.6 });
    const metal = mat("#8f9698", { metal: 0.85, rough: 0.3 });
    const bays = Math.max(1, Math.round(w / 0.9)), one = w / bays;
    for (let i = 0; i <= bays; i++) box(s, 0.022, 2.1, d - 0.02, -w / 2 + 0.011 + (w - 0.022) * (i / bays), 1.05, d / 2, frame);
    for (const y of [0.06, 1.78, 2.09]) box(s, w, 0.02, d - 0.02, 0, y, d / 2, frame);
    const cloths = ["#4b5c66", "#d8d2c4", "#8c6a55", "#a9b2ac", "#33383d", "#b9a98f", "#6d7f74"];
    for (let i = 0; i < bays; i++) {
      const left = -w / 2 + one * i, middle = left + one / 2;
      if (i % 2 === 0) {
        cylinder(s, 0.012, 0.012, one - 0.03, middle, 1.66, d / 2, metal, { rz: Math.PI / 2 });
        const hangers = Math.floor((one - 0.12) / 0.062);
        for (let k = 0; k < hangers; k++) {
          const long = 0.72 + ((k * 7 + i) % 4) * 0.1;
          soft(s, 0.036, long, Math.min(0.4, d - 0.1), left + 0.08 + k * 0.062, 1.62 - long / 2, d / 2, surface(fabric(cloths[(k * 3 + i) % cloths.length]), { rough: 1 }), 0.016);
        }
        for (const y of [0.22, 0.44]) soft(s, one - 0.05, 0.19, d - 0.04, middle, y - 0.03, d / 2, frame, 0.006);
        for (const y of [0.25, 0.47]) box(s, 0.12, 0.012, 0.014, middle, y, d - 0.014, metal);
      } else
        for (let k = 0; k < 5; k++) {
          const y = 0.42 + k * 0.33;
          box(s, one - 0.03, 0.018, d - 0.03, middle, y, d / 2, frame);
          for (let n = 0; n < 2; n++) soft(s, one * 0.38, 0.1 + ((k + n) % 3) * 0.04, d * 0.6, middle + (n - 0.5) * one * 0.44, y + 0.07 + ((k + n) % 3) * 0.02, d / 2, surface(fabric(cloths[(k * 2 + n) % cloths.length]), { rough: 1 }), 0.02);
        }
      soft(s, one * 0.6, 0.22, d * 0.7, middle, 1.91, d / 2, mat("#cdbfa4", { rough: 0.9 }), 0.01);
    }
    shadow(s, w + 0.2, d + 0.25, 0, d / 2, 0.45);
  },

  shelving(g, c) {
    const s = wallSpace(g, c.d), { w, d } = c, fresh = c.has("fitted");
    const frame = fresh ? c.m.wood : mat(c.after ? "#b9bdbd" : "#8a8c86", { metal: 0.5, rough: 0.5 });
    for (const x of [-w / 2 + 0.015, w / 2 - 0.015]) for (const z of [0.02, d - 0.02]) box(s, 0.03, 1.95, 0.03, x, 0.975, z, frame);
    const boxes = ["#cdbfa4", "#9aa5a3", "#e5e1d8", "#7d8a8c", "#b88f63"];
    for (let k = 0; k < 5; k++) {
      const y = 0.12 + k * 0.44;
      box(s, w, 0.022, d, 0, y, d / 2, frame);
      for (let x = -w / 2 + 0.2, n = 0; x < w / 2 - 0.14; x += 0.33, n++) if ((n + k) % 4 !== 3) soft(s, 0.28, 0.16 + ((n + k) % 3) * 0.06, d - 0.1, x, y + 0.095 + ((n + k) % 3) * 0.03, d / 2, mat(boxes[(n * 2 + k) % 5], { rough: 0.85 }), 0.012);
    }
    shadow(s, w + 0.15, d + 0.2, 0, d / 2, 0.45);
  },

  kitchenRun: drawKitchen,
};

DRAW.bedDouble = DRAW.bed;
DRAW.bedSingle = DRAW.bed;

/* ------------------------------------------------------------ kitchen */

function drawKitchen(g, c) {
  const k = wallSpace(g, c.d);
  const renewed = c.has("kitchen");
  const refreshed = renewed || c.has("refresh");
  const tier = c.tier("kitchen") || c.tier("refresh");
  const premium = renewed && tier === "premium";
  const pick = (part) => c.finish(part, tier);
  const appliance = (slot) => c.appliance(slot, renewed ? tier : null);
  const fridge = appliance("fridge"), oven = appliance("oven"), hob = oven === "cooker" ? "cooker" : appliance("hob");
  const hood = appliance("hood"), dishwasher = appliance("dishwasher"), microwave = appliance("microwave");

  const front = refreshed ? frontMaterial(pick("fronts")) : surface(veneer("#7d5330", { rows: 12, spread: 6, seed: 41, vertical: true }), { rough: 0.6 });
  const counter = refreshed ? counterMaterial(pick("counter")) : surface(stone("#b7a787"), { rough: 0.55 });
  const handles = refreshed ? pick("handles") : null;
  const handle = mat(handles ? handles.color : "#a7a59b", { metal: 0.8, rough: 0.3 });
  const steel = mat("#c4c8ca", { metal: 0.85, rough: 0.32 });
  const glass = mat("#111315", { rough: 0.08, metal: 0.4 });
  const white = mat("#f1f2f0", { rough: 0.28, metal: 0.1 });
  const plinth = mat("#262725", { rough: 0.7 });

  /** Handle on a door or drawer front centred at (x, y). */
  const grip = (x, y, width, z, vertical = false) => {
    if (handles?.id === "none") return box(k, vertical ? 0.012 : width, vertical ? 0.2 : 0.022, 0.006, x, y, z - 0.008, handle);
    if (handles?.id === "knob") return ball(k, 0.017, x, y, z + 0.008, handle);
    return box(k, vertical ? 0.016 : width * 0.42, vertical ? 0.18 : 0.016, 0.022, x, y, z + 0.008, handle);
  };

  const left = -c.w / 2 + 0.02;
  let right = c.w / 2 - 0.02;

  // Fridge at the end of the run.
  const wide = fridge === "american" && c.w >= 2.6;
  const fw = wide ? 0.9 : 0.6;
  const fx = right - fw / 2;
  const height = fridge === "keep" ? 1.62 : fridge === "integrated" ? (premium ? 2.44 : 2.16) : wide ? 1.8 : 1.86;
  if (fridge === "integrated") {
    soft(k, fw - 0.008, height - 0.09, 0.6, fx, height / 2 + 0.045, 0.31, front, 0.008);
    box(k, fw - 0.02, 0.006, 0.006, fx, 1.42, 0.612, plinth);
    grip(fx - 0.22, 1.2, fw, 0.612, true);
    grip(fx - 0.22, 1.66, fw, 0.612, true);
    box(k, fw, 0.09, 0.5, fx, 0.045, 0.26, plinth);
  } else {
    const skin = fridge === "keep" ? mat("#e4ddc8", { rough: 0.35 }) : fridge === "white" ? white : mat("#c9cdd0", { metal: 0.75, rough: 0.34 });
    soft(k, fw - 0.012, height - 0.03, 0.62, fx, height / 2 + 0.01, 0.33, skin, 0.024);
    if (wide) {
      box(k, 0.007, height - 0.08, 0.004, fx - 0.08, height / 2, 0.642, plinth);
      for (const e of [-0.12, -0.04]) soft(k, 0.022, 0.8, 0.032, fx + e, 1.1, 0.655, handle, 0.009);
      soft(k, 0.24, 0.34, 0.006, fx - 0.27, 1.18, 0.642, glass, 0.003);
    } else {
      box(k, fw - 0.03, 0.007, 0.004, fx, height * 0.4, 0.642, mat("#5f6366"));
      for (const [y, h] of [[height * 0.4 + 0.24, 0.34], [height * 0.4 - 0.18, 0.24]]) soft(k, 0.022, h, 0.032, fx - 0.23, y, 0.66, handle, 0.009);
    }
  }
  right -= fw + 0.01;

  // A tall unit holds an eye-level oven when the run is long enough.
  const tall = oven === "tall" && c.w >= 2.3;
  if (tall) {
    const ox = right - 0.3, top = premium ? 2.44 : 2.16;
    soft(k, 0.592, top - 0.09, 0.6, ox, top / 2 + 0.045, 0.31, front, 0.008);
    box(k, 0.6, 0.09, 0.5, ox, 0.045, 0.26, plinth);
    soft(k, 0.56, 0.56, 0.02, ox, 1.24, 0.62, glass, 0.006);
    cylinder(k, 0.01, 0.01, 0.44, ox, 1.47, 0.65, steel, { rz: Math.PI / 2 });
    if (microwave === "builtin") {
      soft(k, 0.56, 0.36, 0.02, ox, 1.76, 0.62, glass, 0.006);
      box(k, 0.014, 0.28, 0.02, ox + 0.22, 1.76, 0.635, steel);
    }
    grip(ox, 0.55, 0.56, 0.612);
    right -= 0.61;
  }

  const run = right - left;
  const modules = Math.max(2, Math.round(run / 0.56)), mw = run / modules;
  const centre = (i) => left + mw * (i + 0.5);
  const hobAt = modules - 1 - (modules > 3 ? 1 : 0);
  const sinkAt = modules > 2 ? (hobAt === 1 ? 0 : 1) : hobAt === 0 ? 1 : 0;
  const dwAt = [sinkAt + 1, sinkAt - 1].find((i) => i >= 0 && i < modules && i !== hobAt);
  const old = !c.after && place(k, "old-stove", { x: centre(hobAt), z: 0.3, w: mw - 0.01, h: 0.89, d: 0.6, stretch: true });
  const cooker = oven === "cooker" || old;

  // Carcass, plinth and worktop, leaving a gap for a freestanding cooker.
  const spans = cooker ? [[left, centre(hobAt) - mw / 2], [centre(hobAt) + mw / 2, right]] : [[left, right]];
  for (const [a, b] of spans) {
    if (b - a < 0.05) continue;
    box(k, b - a, 0.09, 0.5, (a + b) / 2, 0.045, 0.26, plinth);
    box(k, b - a, 0.765, 0.555, (a + b) / 2, 0.475, 0.278, front);
    soft(k, b - a + 0.008, premium ? 0.03 : 0.038, 0.63, (a + b) / 2, 0.878, 0.315, counter, 0.006);
  }
  if (premium) soft(k, 0.035, 0.9, 0.63, left - 0.005, 0.45, 0.315, counter, 0.006);

  for (let i = 0; i < modules; i++) {
    const x = centre(i);
    if (i === hobAt && old) continue;
    if (i === hobAt && cooker) {
      soft(k, mw - 0.012, 0.86, 0.6, x, 0.45, 0.31, white, 0.014);
      soft(k, mw - 0.08, 0.34, 0.012, x, 0.42, 0.615, glass, 0.005);
      cylinder(k, 0.01, 0.01, mw * 0.7, x, 0.66, 0.64, steel, { rz: Math.PI / 2 });
      for (const e of [-0.15, -0.05, 0.05, 0.15]) cylinder(k, 0.018, 0.018, 0.024, x + e, 0.78, 0.62, glass, { rx: Math.PI / 2 });
      soft(k, mw - 0.02, 0.012, 0.55, x, 0.893, 0.31, glass, 0.005);
    } else if (i === hobAt && (oven === "builtin" || oven === "tall") && !tall) {
      soft(k, mw - 0.02, 0.48, 0.02, x, 0.43, 0.566, glass, 0.006);
      box(k, mw - 0.02, 0.11, 0.02, x, 0.75, 0.566, steel);
      for (const e of [-0.09, 0, 0.09]) cylinder(k, 0.016, 0.016, 0.022, x + e, 0.75, 0.586, glass, { rx: Math.PI / 2 });
      cylinder(k, 0.01, 0.01, mw * 0.7, x, 0.645, 0.6, steel, { rz: Math.PI / 2 });
    } else if (i === dwAt && dishwasher !== "keep") {
      const width = dishwasher === "slim" ? Math.min(mw, 0.45) : mw;
      soft(k, width - 0.01, 0.74, 0.022, x, 0.47, 0.567, front, 0.005);
      box(k, width - 0.08, 0.018, 0.006, x, 0.815, 0.58, dishwasher === "quiet" ? steel : glass);
      grip(x, 0.74, width, 0.579);
    } else {
      soft(k, mw - 0.008, 0.16, 0.02, x, 0.76, 0.566, front, 0.005);
      soft(k, mw - 0.008, 0.56, 0.02, x, 0.385, 0.566, front, 0.005);
      grip(x, 0.795, mw, 0.578);
      grip(x + mw * 0.36, 0.56, mw, 0.578, true);
    }
  }

  // Sink and tap.
  const sx = centre(sinkAt), hx = centre(hobAt);
  const tap = refreshed ? handle : steel;
  soft(k, 0.46, 0.012, 0.4, sx, 0.9, 0.33, premium ? mat("#3a3d3e", { metal: 0.7, rough: 0.35 }) : steel, 0.005);
  box(k, 0.38, 0.006, 0.3, sx, 0.908, 0.34, mat("#6e7477", { metal: 0.85, rough: 0.4 }));
  tube(k, [[sx, 0.89, 0.09], [sx, 1.14, 0.09], [sx, 1.2, 0.15], [sx, 1.18, 0.23], [sx, 1.13, 0.25]], 0.017, tap);
  box(k, 0.08, 0.012, 0.012, sx + 0.06, 0.95, 0.09, tap);

  // Hob.
  if (!cooker) {
    const modern = hob !== "keep" || renewed;
    soft(k, Math.min(0.56, mw), 0.012, 0.5, hx, 0.902, 0.32, modern ? glass : mat("#d9d3c0", { rough: 0.4 }), 0.005);
    if (hob === "extractor") box(k, 0.07, 0.006, 0.36, hx, 0.91, 0.32, steel);
    for (const [ox, oz, r] of [[-0.14, -0.1, 0.085], [0.14, -0.1, 0.065], [-0.14, 0.11, 0.065], [0.14, 0.11, 0.085]]) {
      if (modern) ring(k, r, 0.003, hx + ox, 0.91, 0.32 + oz, mat("#6a7074"), { rx: Math.PI / 2 });
      else cylinder(k, r, r, 0.014, hx + ox, 0.914, 0.32 + oz, mat("#2a2c2d", { rough: 0.7 }));
    }
  }

  // Splashback, wall cabinets and hood hang on the wall, so they can be hidden with it.
  const up = c.hang(1.5, false, true);
  up.position.z = -c.d / 2;
  const splash = renewed ? tiledMaterial(pick("splash")) : surface(tiles("#cbb07c", "#8b7750", { n: 5, metres: 0.6 }), { rough: 0.35 });
  box(up, run, premium ? 0.6 : 0.55, 0.012, left + run / 2, premium ? 1.2 : 1.175, 0.006, splash, { cast: false });

  const top = premium ? 2.44 : renewed ? 2.16 : 2.06;
  for (let i = 0; i < modules; i++) {
    const x = centre(i);
    if (i === hobAt) {
      if (hob === "extractor") {
        soft(up, mw - 0.006, top - 1.5, 0.34, x, (top + 1.5) / 2, 0.175, front, 0.007);
      } else if (hood === "angled") {
        soft(up, mw - 0.02, 0.42, 0.04, x, 1.72, 0.17, glass, 0.008, { rx: 0.5 });
        box(up, 0.22, 0.5, 0.16, x, 2.06, 0.08, glass);
      } else if (hood === "chimney") {
        soft(up, mw - 0.01, 0.06, 0.44, x, 1.54, 0.22, steel, 0.012);
        box(up, 0.22, 0.72, 0.18, x, 1.93, 0.09, steel);
      } else if (hood === "basic" || renewed) {
        soft(up, mw - 0.01, 0.12, 0.42, x, 1.52, 0.21, white, 0.02);
        soft(up, mw - 0.006, top - 1.6, 0.34, x, (top + 1.6) / 2, 0.175, front, 0.007);
      } else soft(up, mw - 0.02, 0.14, 0.4, x, 1.52, 0.2, mat("#ddd3b6", { rough: 0.4 }), 0.03);
      continue;
    }
    soft(up, mw - 0.006, top - 1.48, 0.34, x, (top + 1.48) / 2, 0.175, front, 0.007);
    if (microwave === "builtin" && !tall && i === (hobAt === 0 ? 1 : hobAt - 1)) {
      soft(up, mw - 0.03, 0.34, 0.012, x, 1.67, 0.352, glass, 0.005);
    } else if (handles?.id !== "none") box(up, handles?.id === "knob" ? 0.022 : 0.016, handles?.id === "knob" ? 0.022 : 0.12, 0.018, x + mw * 0.36, 1.58, 0.352, handle);
    if (c.has("lights") || premium) box(up, mw - 0.08, 0.012, 0.04, x, 1.468, 0.24, c.m.strip, { cast: false });
  }

  // Things on the worktop.
  const free = centre(modules > 3 ? modules - 1 : modules > 2 ? 0 : 1);
  if (microwave === "counter" || (microwave === "builtin" && !renewed)) {
    soft(k, 0.46, 0.27, 0.32, free, 1.035, 0.22, mat("#33383a", { metal: 0.5, rough: 0.3 }), 0.02);
    box(k, 0.3, 0.19, 0.008, free - 0.05, 1.035, 0.385, glass);
  } else if (c.after) fruitBowl(k, free, 0.897, 0.34);
  if (c.after) {
    const other = centre(modules > 2 ? (sinkAt === 0 ? 2 : 0) : sinkAt);
    soft(k, 0.34, 0.018, 0.24, other, 0.906, 0.4, surface(veneer("#b98a57", { rows: 6, seed: 12 })), 0.006, { ry: 0.12 });
    vase(k, other + 0.04, 0.897, 0.17, c.m.ceramic, 1);
    if (!place(k, "succulent", { x: sx + 0.33, y: 0.897, z: 0.14, h: 0.22 })) lathe(k, [[0, 0], [0.045, 0], [0.058, 0.09], [0, 0.085]], sx + 0.33, 0.897, 0.14, c.m.pot);
    else return void shadow(k, c.w + 0.25, 0.95, 0, 0.36, 0.55);
    for (let i = 0; i < 12; i++) ball(k, 0.026, sx + 0.33 + Math.cos(i * 2.4) * 0.04, 1.0 + (i % 4) * 0.022, 0.14 + Math.sin(i * 2.4) * 0.04, mat("#4f7f46", { rough: 0.6 }), { scale: [1, 0.6, 1] });
  } else {
    lathe(k, [[0, 0], [0.07, 0], [0.085, 0.06], [0.05, 0.13], [0, 0.14]], free + 0.04, 0.897, 0.2, mat("#c9b27b", { rough: 0.4, metal: 0.4 }));
  }
  shadow(k, c.w + 0.25, 0.95, 0, 0.36, 0.55);
}

export function drawItem(group, c) {
  DRAW[c.item.type]?.(group, c);
}

/* ------------------------------------------------------------ fixed parts of a room */

/** Radiators, curtains and blinds around the windows. */
export function windowDressing(room, decor, against, m, kitchen) {
  for (const win of room.windows) {
    if (kitchen) {
      const blind = against(decor(win.side, 2.2), room, win.side, win.at);
      soft(blind, win.width + 0.1, 0.34, 0.035, 0, 2.06, 0.1, m.linen, 0.012);
      continue;
    }
    const radiator = against(decor(win.side, 0.8), room, win.side, win.at);
    const white = mat("#ecece8", { rough: 0.35, metal: 0.15 });
    const fins = Math.floor((win.width * 0.86) / 0.062);
    for (let i = 0; i < fins; i++) soft(radiator, 0.042, 0.5, 0.06, (i - (fins - 1) / 2) * 0.062, 0.42, 0.075, white, 0.018);
    for (const y of [0.2, 0.64]) box(radiator, fins * 0.062, 0.035, 0.03, 0, y, 0.07, white);
    const curtains = against(decor(win.side, 2.25), room, win.side, win.at);
    for (const e of [-1, 1]) {
      const cx = e * (win.width / 2 + 0.17);
      cloth(curtains, 0.4, 2.28, 40, 6, (x, y) => [cx + x * (1 - 0.18 * Math.max(0, 1 - Math.abs(y + 0.25))), 1.17 + y, 0.14 + Math.sin(x * 62) * 0.032 * (1 - y * 0.12)], m.curtain);
    }
    cylinder(curtains, 0.012, 0.012, win.width + 0.86, 0, 2.33, 0.15, mat("#35383a", { metal: 0.6, rough: 0.4 }), { rz: Math.PI / 2 });
  }
}

/** Ceiling lights, seen when standing inside. */
export function ceilingLights(group, room, tier) {
  const cx = room.x + room.w / 2, cz = room.z + room.d / 2;
  const on = mat("#fff8ea", { emissive: "#ffe6bb" });
  if (!tier) return ball(group, 0.11, cx, 2.56, cz, mat("#f1e4c2", { emissive: "#8a7445", rough: 0.4 }), { cast: false, scale: [1, 0.5, 1] });
  if (tier === "budget") return cylinder(group, 0.19, 0.19, 0.035, cx, 2.58, cz, on, { cast: false });
  for (const x of [room.x + room.w * 0.25, room.x + room.w * 0.75])
    for (const z of [room.z + room.d * 0.25, room.z + room.d * 0.75]) cylinder(group, 0.045, 0.045, 0.014, x, 2.592, z, on, { cast: false });
  if (tier === "premium") {
    const inset = 0.16;
    for (const z of [room.z + inset, room.z + room.d - inset]) box(group, room.w - inset * 2, 0.018, 0.035, cx, 2.585, z, on, { cast: false });
    for (const x of [room.x + inset, room.x + room.w - inset]) box(group, 0.035, 0.018, room.d - inset * 2, x, 2.585, cz, on, { cast: false });
  }
}

export function balconyRail(group, room, has, tier, wood) {
  const { x, z, w, d } = room;
  const rail = mat(has ? "#2c3031" : "#8b8a82", { metal: 0.65, rough: 0.45 });
  soft(group, w, 0.055, 0.075, x + w / 2, 1.07, z + d - 0.04, has ? wood : rail, 0.022);
  for (const e of [x + 0.035, x + w - 0.035]) soft(group, 0.06, 0.05, d, e, 1.07, z + d / 2, rail, 0.018);
  if (has && tier !== "budget") {
    const glass = mat("#cfe6ec", { opacity: 0.18, rough: 0.03, metal: 0.2 });
    box(group, w - 0.06, 0.92, 0.012, x + w / 2, 0.57, z + d - 0.04, glass, { cast: false });
    for (const e of [x + 0.035, x + w - 0.035]) box(group, 0.012, 0.92, d - 0.06, e, 0.57, z + d / 2, glass, { cast: false });
    for (let px = x + 0.04; px < x + w; px += Math.max(0.6, (w - 0.08) / 3)) box(group, 0.028, 1.06, 0.028, px, 0.53, z + d - 0.04, rail);
  } else {
    for (let px = x + 0.06; px < x + w - 0.02; px += 0.115) box(group, 0.018, 1.02, 0.018, px, 0.54, z + d - 0.04, rail);
    for (const e of [x + 0.035, x + w - 0.035]) for (let pz = z + 0.2; pz < z + d; pz += 0.23) box(group, 0.018, 1.02, 0.018, e, 0.54, pz, rail);
  }
}
