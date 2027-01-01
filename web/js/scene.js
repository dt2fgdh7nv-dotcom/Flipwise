// 3D model of a floor plan: "today" and "after renovation" built from the same rules.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
import { WALL_H, cellsOf, exteriorSpans, wallLine } from "./layout.js";
import { mat, surface, box, soft, cylinder, wallShade, bake } from "./shapes.js";
import { T, arrange, furnitureFor, FURNITURE } from "./arrange.js";
import { drawItem, furnishings, windowDressing, ceilingLights, balconyRail, tiledMaterial } from "./furniture.js";
import { applianceFor, finish } from "./materials.js";
import { roomLight } from "./assets.js";
import { STYLES } from "./styles.js";
import { planks, veneer, herringbone, speckle, wallpaper, plaster, tiles, cement, slats } from "./textures.js";

/* ---------------------------------------------------------------- rooms */

function floorMaterial(f) {
  if (f.kind === "herringbone") return surface(herringbone(f.color), { rough: f.rough, bump: 0.8, env: 0.9 });
  if (f.kind === "tile") return surface(tiles(f.color, "#7d7f7b", { n: f.n, metres: f.metres, jitter: 3, mottled: true }), { rough: f.rough, bump: 1.4 });
  if (f.kind === "cement") return surface(cement(f.color), { rough: f.rough, env: 0.9 });
  return surface(planks(f.color, { rows: f.rows }), { rough: f.rough, bump: 0.8, env: 0.9 });
}

// Tiled rooms and the work that renews their tiles.
const TILED = { bathroom: "bathroom", wc: "wc", utility: "utility" };
const LIVED_IN = new Set(["living", "bedroom", "dining", "study"]);

function surfaces(room, has, tier, project) {
  const wet = TILED[room.type];
  const dry = !wet && room.type !== "sauna";
  const pick = (part, pkg) => finish(project, room.id, part, tier(pkg));
  let floor;
  if (wet) floor = has(wet) ? tiledMaterial(pick("wetFloor", wet), 0.35) : surface(tiles("#bfa47d", "#86745a", { n: 9 }), { rough: 0.45, bump: 1.4 });
  else if (room.type === "sauna") floor = surface(tiles(has("sauna") ? "#6d7173" : "#a08a6b", "#5c5344", { n: 6 }), { rough: 0.7, bump: 1.4 });
  else if (room.type === "balcony") floor = has("balcony") ? surface(planks(pick("deck", "balcony").color, { rows: 14 }), { rough: 0.7, bump: 2 }) : surface(speckle("#9a9a92"), { rough: 0.95 });
  else if (has("floor")) floor = floorMaterial(pick("floor", "floor"));
  else if (!LIVED_IN.has(room.type)) floor = surface(speckle("#ae9a70"), { rough: 0.62 });
  else floor = surface(planks("#85572f", { spread: 24, rows: 14, worn: true, seed: 3 }), { rough: 0.68, bump: 1.2 });

  let wall, accent = null, panels = null;
  if (wet) wall = has(wet) ? tiledMaterial(pick("wetWall", wet)) : surface(tiles("#d9c69f", "#a28f6a", { n: 8 }), { rough: 0.3, bump: 1.2 });
  else if (room.type === "sauna") wall = surface(planks(has("sauna") ? pick("saunaWood", "sauna").color : "#7a5634", { rows: 14, worn: !has("sauna"), seed: 15 }), { rough: 0.75, bump: 2 });
  else if (dry && has("paint")) {
    wall = surface(plaster(pick("wall", "paint").color), { rough: 0.92 });
    const picked = project.finishes?.[room.id]?.accent !== undefined;
    const feature = (picked || room.type === "living" || room.type === "bedroom") && pick("accent", "paint");
    if (feature) {
      accent = surface(plaster(feature.color), { rough: 0.92 });
      if (tier("paint") === "premium") panels = surface(slats(pick("wood", "paint").color), { rough: 0.5, bump: 3 });
    }
  } else if (LIVED_IN.has(room.type)) wall = surface(wallpaper("#d6c695", "rgba(138,102,58,0.32)"), { rough: 0.9 });
  else wall = surface(plaster("#d5c89f"), { rough: 0.9 });
  return { floor, wall, accent: accent || wall, panels };
}

function sides(room) {
  return [
    { side: "back", axis: "x", from: room.x, to: room.x + room.w, at: room.z + T / 2, normal: [0, -1] },
    { side: "front", axis: "x", from: room.x, to: room.x + room.w, at: room.z + room.d - T / 2, normal: [0, 1] },
    { side: "left", axis: "z", from: room.z, to: room.z + room.d, at: room.x + T / 2, normal: [-1, 0] },
    { side: "right", axis: "z", from: room.z, to: room.z + room.d, at: room.x + room.w - T / 2, normal: [1, 0] },
  ];
}

/** A group whose local x runs along a wall and local +z points into the room. */
function against(parent, room, side, along) {
  const g = new THREE.Group();
  if (side === "back") g.position.set(along, 0, room.z + T);
  if (side === "front") (g.position.set(along, 0, room.z + room.d - T), (g.rotation.y = Math.PI));
  if (side === "left") (g.position.set(room.x + T, 0, along), (g.rotation.y = Math.PI / 2));
  if (side === "right") (g.position.set(room.x + room.w - T, 0, along), (g.rotation.y = -Math.PI / 2));
  parent.add(g);
  return g;
}

/** Stretches of one side of a room that have a wall, leaving out where an L-shaped room continues. */
export function solidSpans(cell, side) {
  const line = wallLine(cell, side), out = [];
  let cursor = line.from;
  for (const d of cell.doors.filter((d) => d.joint && d.side === side).sort((a, b) => a.at - b.at)) {
    if (d.at - d.width / 2 - cursor > 0.02) out.push([cursor, d.at - d.width / 2]);
    cursor = d.at + d.width / 2;
  }
  if (line.to - cursor > 0.02) out.push([cursor, line.to]);
  return out;
}

/** Some of a box's six faces (right, left, top, bottom, front, back) as a geometry of their own. */
function faces(geometry, wanted) {
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2]]) {
    const from = geometry.attributes[name].array, to = new Float32Array(wanted.length * 4 * size);
    wanted.forEach((face, i) => to.set(from.subarray(face * 4 * size, (face + 1) * 4 * size), i * 4 * size));
    out.setAttribute(name, new THREE.BufferAttribute(to, size));
  }
  out.setIndex(wanted.flatMap((_, i) => [0, 2, 1, 2, 3, 1].map((k) => i * 4 + k)));
  return out;
}

/** Box with textures laid out in metres, continuing smoothly across wall pieces. */
function wallGeometry(dims, metres, along, up) {
  const geometry = new THREE.BoxGeometry(...dims);
  if (metres) {
    const uv = geometry.attributes.uv;
    const [w, h, d] = dims;
    const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let i = 0; i < uv.count; i++) {
      const [fw, fh] = faces[Math.floor(i / 4)];
      uv.setXY(i, (uv.getX(i) * fw + along) / metres, (uv.getY(i) * fh + up) / metres);
    }
  }
  return geometry;
}

/**
 * Walls are split around openings and where they turn from inside to outside. Pieces that are always lowered together
 * (same direction, same height, same side of the home) are collected in `walls`, so each such set is drawn at once.
 */
function buildWalls(walls, room, plan, look, trim, accentSide) {
  const cap = mat("#f7f5ef", { rough: 0.9 });
  for (const s of sides(room)) {
    const outside = exteriorSpans(room, s.side, plan.cells);
    const feature = s.side === accentSide;
    const material = feature ? look.accent : look.wall;
    const inward = s.side === "back" || s.side === "left" ? 1 : -1;
    const skirt = { thickness: 0.016, offset: inward * (T / 2 + 0.008) };
    const openings = [
      ...room.doors.filter((d) => d.side === s.side).map((d) => ({ a: d.at - d.width / 2, b: d.at + d.width / 2, kind: "door", open: d.open })),
      ...room.windows.filter((w) => w.side === s.side).map((w) => ({ a: w.at - w.width / 2, b: w.at + w.width / 2, kind: "window" })),
    ].sort((p, q) => p.a - q.a);
    const segment = (a, b, y0, y1, m, exterior, { thickness, offset, capped }) => {
      const len = b - a, mid = (a + b) / 2, h = y1 - y0;
      const dims = s.axis === "x" ? [len, h, thickness] : [thickness, h, len];
      const key = `${s.side}|${exterior}|${y0}|${y1}`;
      if (!walls.has(key)) walls.set(key, { holder: new THREE.Group(), y0, h, exterior, normal: s.normal });
      const whole = wallGeometry(dims, m.map?.userData.metres, a, y0);
      for (const [geometry, material] of capped ? [[faces(whole, [0, 1, 3, 4, 5]), m], [faces(whole, [2]), cap]] : [[whole, m]]) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(s.axis === "x" ? mid : s.at + offset, h / 2, s.axis === "x" ? s.at + offset : mid);
        mesh.castShadow = !m.transparent;
        mesh.receiveShadow = true;
        walls.get(key).holder.add(mesh);
      }
    };
    const piece = (a, b, y0, y1, m, { thickness = T, offset = 0, capped = false } = {}) => {
      if (b - a < 0.005 || y1 - y0 < 0.005) return;
      const cuts = [a, ...outside.flat().filter((v) => v > a + 0.02 && v < b - 0.02), b].sort((p, q) => p - q);
      for (let i = 1; i < cuts.length; i++) {
        const mid = (cuts[i - 1] + cuts[i]) / 2;
        segment(cuts[i - 1], cuts[i], y0, y1, m, outside.some(([p, q]) => mid >= p && mid <= q), { thickness, offset, capped });
      }
    };
    const wall = (a, b) => {
      piece(a, b, 0, WALL_H, material, { capped: true });
      piece(a, b, 0, 0.075, trim.skirting, skirt);
      if (feature && look.panels) piece(a + T, b - T, 0.075, WALL_H - 0.02, look.panels, { thickness: 0.018, offset: inward * (T / 2 + 0.01) });
    };
    let cursor = s.from;
    for (const o of openings) {
      wall(cursor, o.a);
      if (o.kind === "door") {
        if (!o.open) {
          piece(o.a, o.b, 2.1, WALL_H, material, { capped: true });
          for (const x of [o.a - 0.055, o.b]) piece(x, x + 0.055, 0, 2.1, trim.frame, { thickness: T + 0.035, capped: true });
          piece(o.a - 0.055, o.b + 0.055, 2.1, 2.16, trim.frame, { thickness: T + 0.035 });
        }
      } else {
        piece(o.a, o.b, 0, 0.84, material, { capped: true });
        piece(o.a, o.b, 0, 0.075, trim.skirting, skirt);
        piece(o.a, o.b, 2.16, WALL_H, material, { capped: true });
        piece(o.a, o.b, 0.9, 2.1, trim.glass, { thickness: 0.012 });
        piece(o.a - 0.06, o.b + 0.06, 0.84, 0.885, trim.sill, { thickness: 0.19, offset: inward * 0.07 });
        piece(o.a, o.b, 0.885, 0.93, trim.frame, { thickness: 0.085 });
        piece(o.a, o.b, 2.1, 2.16, trim.frame, { thickness: 0.085 });
        for (const x of [o.a, (o.a + o.b) / 2 - 0.022, o.b - 0.045]) piece(x, x + 0.045, 0.93, 2.1, trim.frame, { thickness: 0.07 });
      }
      cursor = Math.max(cursor, o.b);
    }
    wall(cursor, s.to);
  }
}

function buildDoors(group, room, roomId, has, project, tier, pieces) {
  for (const d of room.doors) {
    if (d.noLeaf || d.open || d.width > 1.1) continue;
    const side = sides(room).find((x) => x.side === d.side);
    const entry = d.to === "entry";
    const renewed = has("door") && !entry;
    const chosen = renewed ? finish(project, roomId, "door", tier("door")) : null;
    const material = chosen
      ? chosen.wood ? surface(veneer(chosen.color, { rows: 4, spread: 5, seed: 62, vertical: true }), { rough: 0.4 }) : mat(chosen.color, { rough: 0.42 })
      : surface(veneer(entry ? "#6b472c" : "#a87a4c", { rows: 4, spread: 5, seed: entry ? 61 : 62, vertical: true }), { rough: 0.48 });
    const hinge = new THREE.Group();
    const inward = side.side === "back" || side.side === "left" ? 1 : -1;
    const start = d.at - d.width / 2;
    if (side.axis === "x") hinge.position.set(start, 0, side.at);
    else {
      hinge.position.set(side.at, 0, start);
      hinge.rotation.y = -Math.PI / 2;
    }
    const leaf = new THREE.Group();
    const w = d.width - 0.03, mid = d.width / 2;
    if (chosen?.glazed) {
      for (const x of [0.075, d.width - 0.075]) soft(leaf, 0.12, 2.06, 0.044, x, 1.04, 0, material, 0.008);
      for (const [y, h] of [[0.16, 0.3], [1.0, 0.1], [2.0, 0.14]]) soft(leaf, w - 0.2, h, 0.044, mid, y, 0, material, 0.006);
      box(leaf, w - 0.2, 1.8, 0.008, mid, 1.14, 0, mat("#dbe9ec", { opacity: 0.35, rough: 0.05, metal: 0.2 }), { cast: false });
    } else soft(leaf, w, 2.06, 0.044, mid, 1.04, 0, material, 0.008);
    const metal = mat(renewed ? (chosen.id === "oak" ? "#b8924e" : chosen.id === "flat" ? "#b9bcbd" : "#222526") : "#a4a196", { metal: 0.85, rough: 0.3 });
    for (const face of [1, -1]) {
      cylinder(leaf, 0.011, 0.011, 0.05, d.width - 0.1, 1.0, face * 0.045, metal, { rx: Math.PI / 2 });
      soft(leaf, 0.12, 0.022, 0.022, d.width - 0.15, 1.0, face * 0.072, metal, 0.01);
      if (chosen?.id === "panel" || !renewed) for (const y of [1.52, 0.55]) soft(leaf, d.width - 0.3, 0.78, 0.008, mid, y, face * 0.024, material, 0.003);
      if (chosen?.id === "oak") for (const y of [0.45, 0.8, 1.35, 1.7]) box(leaf, w - 0.04, 0.007, 0.002, mid, y, face * 0.023, mat("#4a3520"));
    }
    const door = bake(leaf);
    hinge.add(door);
    if (!entry) hinge.rotation.y += (side.axis === "x" ? -inward : inward) * 1.3;
    group.add(hinge);
    pieces.push({ mesh: door, y0: 0, h: 2.07, door: true, roomId, entry });
  }
}

/** The wall behind the sofa or the bed gets the feature colour. */
function accentSide(items) {
  const main = items.find((i) => i.type === "sofa" || i.type.startsWith("bed"));
  return main ? ["back", "left", "front", "right"][Math.round((((main.r % 360) + 360) % 360) / 90) % 4] : "back";
}

const insideRoom = (r, x, z) => x > r.x && x < r.x + r.w && z > r.z && z < r.z + r.d;

/** Build one piece of furniture as its own object, so it can be dragged and hidden with its wall. */
function buildItem(item, room, plan, base, decorations) {
  const holder = new THREE.Group();
  holder.position.set(room.x + item.x, 0, room.z + item.z);
  holder.rotation.y = (item.r * Math.PI) / 180;
  holder.userData = { roomId: room.id, itemId: item.id };

  const angle = holder.rotation.y;
  const normal = [-Math.sin(angle), -Math.cos(angle)];
  const behind = [holder.position.x + normal[0] * (item.d / 2 + 0.2), holder.position.z + normal[1] * (item.d / 2 + 0.2)];
  const exterior = !plan.cells.some((r) => !r.outdoor && insideRoom(r, ...behind));
  const cell = cellsOf(room).find((r) => insideRoom(r, holder.position.x, holder.position.z)) || room;
  const hangs = [];
  const local = new THREE.Group();
  const context = {
    ...base,
    item,
    w: item.w,
    d: item.d,
    /** A part that hangs on the wall behind (or, if free is false, stands up on its own) and hides when cut away. */
    hang(need, free = false, lenient = false) {
      const root = new THREE.Group(), inner = new THREE.Group();
      if (!free) inner.position.z = -item.d / 2;
      root.add(inner);
      hangs.push({ root, need, lenient, free });
      return inner;
    },
    /** Is there a wall right next to the piece on its left (-1) or right (1)? */
    wallBeside(e) {
      const reach = item.w / 2 + (item.type === "basin" ? 0.55 : 0.2);
      const x = holder.position.x - cell.x + e * Math.cos(angle) * reach, z = holder.position.z - cell.z - e * Math.sin(angle) * reach;
      return x < T || z < T || x > cell.w - T || z > cell.d - T;
    },
  };
  drawItem(local, context);
  holder.add(bake(local));
  for (const h of hangs) {
    const mesh = bake(h.root);
    holder.add(mesh);
    decorations.push({ mesh, need: h.need, lenient: h.lenient, free: h.free, normal, exterior });
  }
  return holder;
}

/** The finish level most of a room's work is done in; it also decides the furniture. */
export function roomLevel(scope) {
  const tiers = Object.values(scope).filter(Boolean);
  return ["premium", "mid", "budget"].sort((a, b) => tiers.filter((t) => t === b).length - tiers.filter((t) => t === a).length)[0] ?? "mid";
}

/** Builds one version of the home. Pauses after every piece, so the page stays responsive on slow devices. */
export function* buildModel(plan, project, after) {
  const style = STYLES[project.style] || STYLES.nordic;
  const group = new THREE.Group();
  const pieces = [], floors = [], ceilings = [], decorations = [], furniture = [], layouts = {};
  const statics = new THREE.Group(), lids = new THREE.Group(), lamps = new THREE.Group(), walls = new Map(), fixed = new Map();
  const trim = {
    skirting: mat(after ? "#f1efe8" : "#6f4c31", { rough: 0.5 }),
    frame: mat(after ? "#f6f4ee" : "#d8cdb0", { rough: 0.45 }),
    sill: after ? mat("#eceae3", { rough: 0.25 }) : mat("#b79a72", { rough: 0.5 }),
    glass: mat("#cfe8f2", { opacity: 0.22, rough: 0.02, metal: 0.25, env: 1.6 }),
  };
  trim.glass.userData.pane = true;
  for (const room of plan.rooms) {
    const scope = (after && project.scope[room.id]) || {};
    const has = (pkg) => !!scope[pkg];
    const tier = (pkg) => scope[pkg] || null;
    const look = surfaces(room, has, tier, project);
    const items = after ? furnitureFor(project, room) : arrange(room);
    layouts[room.id] = items;

    const base = {
      project, room, after, has, tier, style,
      lightTier: tier("lights"),
      level: after ? roomLevel(scope) : null,
      finish: (part, level) => finish(project, room.id, part, level || "mid"),
      appliance: (slot, kitchenTier = null) => (after ? applianceFor(project, slot, kitchenTier) : "keep"),
    };
    base.m = furnishings(base);

    for (const cell of cellsOf(room)) {
      yield;
      const cx = cell.x + cell.w / 2, cz = cell.z + cell.d / 2;
      // The pattern is laid out from one corner of the home, so it runs on through an L-shaped room.
      const floor = new THREE.Mesh(wallGeometry([cell.w, 0.08, cell.d], look.floor.map?.userData.metres, cell.x, -(cell.z + cell.d)), look.floor);
      floor.position.set(cx, -0.04, cz);
      floor.receiveShadow = true;
      floor.userData.roomId = room.id;
      group.add(floor);
      floors.push(floor);
      if (cell.outdoor) {
        balconyRail(statics, cell, has("balcony"), tier("balcony"), base.m.wood);
        continue;
      }
      buildWalls(walls, cell, plan, look, trim, cell === room ? accentSide(items) : null);
      buildDoors(group, cell, room.id, has, project, tier, pieces);
      // Soft shading where floor meets wall.
      for (const [side, turn] of [["back", 0], ["front", Math.PI], ["left", Math.PI / 2], ["right", -Math.PI / 2]])
        for (const [from, to] of solidSpans(cell, side)) {
          const along = (from + to) / 2, inset = T + 0.22;
          const [x, z] = { back: [along, cell.z + inset], front: [along, cell.z + cell.d - inset], left: [cell.x + inset, along], right: [cell.x + cell.w - inset, along] }[side];
          wallShade(statics, to - from - T, x, z, turn);
        }
      const white = has("paint") || has(TILED[room.type]);
      box(lids, cell.w, 0.04, cell.d, cx, WALL_H + 0.02, cz, mat(white ? "#f6f5f0" : "#ddd5ba", { rough: 1, emissive: white ? "#6b6a65" : "#565141" }), { cast: false, receive: false });
      ceilingLights(lamps, cell, tier("lights"));

      const decor = (side, need) => {
        const exterior = exteriorSpans(cell, side, plan.cells).length > 0, key = `${side}|${exterior}|${need}`;
        if (!fixed.has(key)) fixed.set(key, { holder: new THREE.Group(), normal: sides(cell).find((x) => x.side === side).normal, exterior, need });
        return fixed.get(key).holder;
      };
      if (LIVED_IN.has(room.type)) windowDressing(cell, decor, against, base.m, false);
      else windowDressing(cell, decor, against, base.m, true);
      const entry = cell.doors.find((d) => d.to === "entry");
      if (entry) {
        const doormat = against(statics, cell, entry.side, entry.at);
        soft(doormat, 0.72, 0.016, 0.44, 0, 0.012, 0.3, surface(planks("#5b5249", { rows: 30, seed: 5 }), { rough: 1 }), 0.007);
      }
    }

    for (const item of items) {
      if (!FURNITURE[item.type]) continue;
      const holder = buildItem(item, room, plan, base, decorations);
      group.add(holder);
      furniture.push(holder);
      yield;
    }
  }
  box(group, plan.width + 0.16, 0.2, plan.depth + 0.16, plan.width / 2, -0.185, plan.depth / 2, mat("#c9c9c2", { rough: 0.95 }), { cast: false });
  group.add(bake(statics));
  for (const { holder, ...set } of walls.values()) {
    const mesh = bake(holder);
    group.add(mesh);
    pieces.push({ ...set, mesh });
  }
  for (const above of [lids, lamps]) {
    const mesh = bake(above);
    for (const part of mesh.children) part.userData.ceiling = above === lids;
    group.add(mesh);
    ceilings.push(mesh);
  }
  for (const item of fixed.values()) {
    item.mesh = bake(item.holder);
    group.add(item.mesh);
    decorations.push(item);
  }
  return { group, plan, pieces, floors, ceilings, decorations, furniture, layouts };
}

export const disposeModel = (model) => model?.group.traverse((o) => o.geometry?.dispose());

/* ---------------------------------------------------------------- surroundings */

/** A soft photo-studio surrounding, used for reflections and fill light. */
export function environment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const light = roomLight();
  if (light) {
    const target = pmrem.fromEquirectangular(light);
    light.dispose();
    pmrem.dispose();
    return target;
  }
  const room = new THREE.Scene();
  const panel = (w, h, d, x, y, z, colour, strength) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(strength) }));
    m.position.set(x, y, z);
    room.add(m);
  };
  room.add(new THREE.Mesh(new THREE.BoxGeometry(12, 8, 12), new THREE.MeshBasicMaterial({ color: "#8f918d", side: THREE.BackSide })));
  panel(11, 0.1, 11, 0, -3.9, 0, "#8a7a66", 0.7);
  panel(5, 0.1, 5, 0, 3.9, 0, "#fffaf0", 3.2);
  panel(0.1, 3, 5, 5.9, 0.5, 1, "#fff0d8", 3.2);
  panel(0.1, 3, 4, -5.9, 0.5, -1, "#dfeaf6", 2.4);
  panel(6, 2.5, 0.1, 0, 0.5, 5.9, "#ffffff", 1.6);
  const target = pmrem.fromScene(room, 0.03);
  pmrem.dispose();
  room.traverse((o) => (o.geometry?.dispose(), o.material?.dispose()));
  return target;
}

