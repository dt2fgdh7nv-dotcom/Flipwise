// 3D model of a floor plan: "today" and "after renovation" built from the same rules.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
import { WALL_H, exteriorSpans } from "./layout.js";
import { mat, surface, box, soft, cylinder, wallShade, contact, bake } from "./shapes.js";
import { T, arrange, furnitureFor, keepInside, FURNITURE } from "./arrange.js";
import { drawItem, furnishings, windowDressing, ceilingLights, balconyRail, tiledMaterial } from "./furniture.js";
import { applianceFor, finish } from "./materials.js";
import { assetsReady, outsideView, roomLight } from "./assets.js";
import { planks, veneer, herringbone, speckle, wallpaper, plaster, tiles, cement, slats, skyline } from "./textures.js";

const INTERIOR_CUT = 1.15;
const STUB = 0.14;

/** Interior styles set the accents; the materials themselves are picked in materials.js. */
export const STYLES = {
  nordic: { label: "Scandinavian", cushion: ["#b9c7ba", "#d9b98a"], metal: "#2c302f", frame: "#d8c2a0", joinery: "#f3f1ec", art: ["#7f9c8c", "#d8b27c", "#314c49"] },
  modern: { label: "Modern dark", cushion: ["#87959e", "#b0683f"], metal: "#17191a", frame: "#222425", joinery: "#3a4245", art: ["#b0683f", "#2f4750", "#c9c2b4"] },
  classic: { label: "Classic Finnish", cushion: ["#c9a45c", "#466353"], metal: "#a8854a", frame: "#b08d4f", joinery: "#e8e0c9", art: ["#87473a", "#466353", "#c9a45c"] },
};

/* ---------------------------------------------------------------- rooms */

function floorMaterial(f) {
  if (f.kind === "herringbone") return surface(herringbone(f.color), { rough: f.rough, bump: 0.8, env: 0.9 });
  if (f.kind === "tile") return surface(tiles(f.color, "#7d7f7b", { n: f.n, metres: f.metres, jitter: 3, mottled: true }), { rough: f.rough, bump: 1.4 });
  if (f.kind === "cement") return surface(cement(f.color), { rough: f.rough, env: 0.9 });
  return surface(planks(f.color, { rows: f.rows }), { rough: f.rough, bump: 0.8, env: 0.9 });
}

function surfaces(room, has, tier, project) {
  const wet = room.type === "bathroom";
  const dry = !wet && room.type !== "sauna";
  const pick = (part, pkg) => finish(project, room.id, part, tier(pkg));
  let floor;
  if (wet) floor = has("bathroom") ? tiledMaterial(pick("wetFloor", "bathroom"), 0.35) : surface(tiles("#bfa47d", "#86745a", { n: 9 }), { rough: 0.45, bump: 1.4 });
  else if (room.type === "sauna") floor = surface(tiles(has("sauna") ? "#6d7173" : "#a08a6b", "#5c5344", { n: 6 }), { rough: 0.7, bump: 1.4 });
  else if (room.type === "balcony") floor = has("balcony") ? surface(planks(pick("deck", "balcony").color, { rows: 14 }), { rough: 0.7, bump: 2 }) : surface(speckle("#9a9a92"), { rough: 0.95 });
  else if (has("floor")) floor = floorMaterial(pick("floor", "floor"));
  else if (room.type === "kitchen" || room.type === "hall") floor = surface(speckle("#ae9a70"), { rough: 0.62 });
  else floor = surface(planks("#85572f", { spread: 24, rows: 14, worn: true, seed: 3 }), { rough: 0.68, bump: 1.2 });

  let wall, accent = null, panels = null;
  if (wet) wall = has("bathroom") ? tiledMaterial(pick("wetWall", "bathroom")) : surface(tiles("#d9c69f", "#a28f6a", { n: 8 }), { rough: 0.3, bump: 1.2 });
  else if (room.type === "sauna") wall = surface(planks(has("sauna") ? pick("saunaWood", "sauna").color : "#7a5634", { rows: 14, worn: !has("sauna"), seed: 15 }), { rough: 0.75, bump: 2 });
  else if (dry && has("paint")) {
    wall = surface(plaster(pick("wall", "paint").color), { rough: 0.92 });
    const picked = project.finishes?.[room.id]?.accent !== undefined;
    const feature = (picked || room.type === "living" || room.type === "bedroom") && pick("accent", "paint");
    if (feature) {
      accent = surface(plaster(feature.color), { rough: 0.92 });
      if (tier("paint") === "premium") panels = surface(slats(pick("wood", "paint").color), { rough: 0.5, bump: 3 });
    }
  } else if (room.type === "living" || room.type === "bedroom") wall = surface(wallpaper("#d6c695", "rgba(138,102,58,0.32)"), { rough: 0.9 });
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

/** Walls are split around openings and where they turn from inside to outside, so each piece can be cut away correctly. */
function buildWalls(group, room, plan, look, trim, pieces, accentSide) {
  const cap = mat("#f7f5ef", { rough: 0.9 });
  for (const s of sides(room)) {
    const outside = exteriorSpans(room, s.side, plan.rooms);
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
      const mesh = new THREE.Mesh(wallGeometry(dims, m.map?.userData.metres, a, y0), capped ? [m, m, cap, m, m, m] : m);
      mesh.position.set(s.axis === "x" ? mid : s.at + offset, y0 + h / 2, s.axis === "x" ? s.at + offset : mid);
      mesh.castShadow = !m.transparent;
      mesh.receiveShadow = true;
      group.add(mesh);
      pieces.push({ mesh, y0, y1, h, exterior, normal: s.normal });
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

function buildDoors(group, room, has, project, tier, pieces) {
  for (const d of room.doors) {
    if (d.noLeaf || d.open || d.width > 1.1) continue;
    const side = sides(room).find((x) => x.side === d.side);
    const entry = d.to === "entry";
    const renewed = has("door") && !entry;
    const chosen = renewed ? finish(project, room.id, "door", tier("door")) : null;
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
    hinge.add(leaf);
    if (!entry) hinge.rotation.y += (side.axis === "x" ? -inward : inward) * 1.3;
    group.add(hinge);
    pieces.push({ mesh: leaf, y0: 0, y1: 2.07, h: 2.07, door: true, roomId: room.id, entry });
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
  const exterior = !plan.rooms.some((r) => !r.outdoor && insideRoom(r, ...behind));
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
      const x = item.x + e * Math.cos(angle) * reach, z = item.z - e * Math.sin(angle) * reach;
      return x < T || z < T || x > room.w - T || z > room.d - T;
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
function roomLevel(scope) {
  const tiers = Object.values(scope).filter(Boolean);
  return ["premium", "mid", "budget"].sort((a, b) => tiers.filter((t) => t === b).length - tiers.filter((t) => t === a).length)[0] ?? "mid";
}

function buildModel(plan, project, after) {
  const style = STYLES[project.style] || STYLES.nordic;
  const group = new THREE.Group();
  const pieces = [], floors = [], ceilings = [], decorations = [], furniture = [], layouts = {};
  const statics = new THREE.Group(), fixed = [];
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
    const cx = room.x + room.w / 2, cz = room.z + room.d / 2;
    const items = after ? furnitureFor(project, room) : arrange(room);
    layouts[room.id] = items;
    const floor = box(group, room.w, 0.08, room.d, cx, -0.04, cz, look.floor, { cast: false });
    floor.userData.roomId = room.id;
    floors.push(floor);

    const decor = (side, need) => {
      const wall = sides(room).find((x) => x.side === side);
      const holder = new THREE.Group();
      fixed.push({ holder, normal: wall.normal, exterior: exteriorSpans(room, side, plan.rooms).length > 0, need });
      return holder;
    };

    const base = {
      project, room, after, has, tier, style,
      lightTier: tier("lights"),
      level: after ? roomLevel(scope) : null,
      finish: (part, level) => finish(project, room.id, part, level || "mid"),
      appliance: (slot, kitchenTier = null) => (after ? applianceFor(project, slot, kitchenTier) : "keep"),
    };
    base.m = furnishings(base);

    if (!room.outdoor) {
      buildWalls(group, room, plan, look, trim, pieces, accentSide(items));
      buildDoors(group, room, has, project, tier, pieces);
      // Soft shading where floor meets wall.
      wallShade(statics, room.w - T, cx, room.z + T + 0.22, 0);
      wallShade(statics, room.w - T, cx, room.z + room.d - T - 0.22, Math.PI);
      wallShade(statics, room.d - T, room.x + T + 0.22, cz, Math.PI / 2);
      wallShade(statics, room.d - T, room.x + room.w - T - 0.22, cz, -Math.PI / 2);

      const white = has("paint") || has("bathroom");
      const ceiling = box(group, room.w, 0.04, room.d, cx, WALL_H + 0.02, cz, mat(white ? "#f6f5f0" : "#ddd5ba", { rough: 1, emissive: white ? "#6b6a65" : "#565141" }), { cast: false, receive: false });
      const lamps = new THREE.Group();
      ceilingLights(lamps, room, tier("lights"));
      const baked = bake(lamps);
      group.add(baked);
      ceilings.push(ceiling, baked);

      if (room.type === "living" || room.type === "bedroom") windowDressing(room, decor, against, base.m, false);
      if (room.type === "kitchen") windowDressing(room, decor, against, base.m, true);
      const entry = room.doors.find((d) => d.to === "entry");
      if (entry) {
        const doormat = against(statics, room, entry.side, entry.at);
        soft(doormat, 0.72, 0.016, 0.44, 0, 0.012, 0.3, surface(planks("#5b5249", { rows: 30, seed: 5 }), { rough: 1 }), 0.007);
      }
    } else balconyRail(statics, room, has("balcony"), tier("balcony"), base.m.wood);

    for (const item of items) {
      if (!FURNITURE[item.type]) continue;
      const holder = buildItem(item, room, plan, base, decorations);
      group.add(holder);
      furniture.push(holder);
    }
  }
  box(group, plan.width + 0.16, 0.2, plan.depth + 0.16, plan.width / 2, -0.185, plan.depth / 2, mat("#c9c9c2", { rough: 0.95 }), { cast: false });
  group.add(bake(statics));
  for (const item of fixed) {
    item.mesh = bake(item.holder);
    group.add(item.mesh);
    decorations.push(item);
  }
  return { group, plan, pieces, floors, ceilings, decorations, furniture, layouts };
}

const disposeModel = (model) => model?.group.traverse((o) => o.geometry?.dispose());

/* ---------------------------------------------------------------- viewer */

/** A soft photo-studio surrounding, used for reflections and fill light. */
function environment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  if (roomLight()) {
    const target = pmrem.fromEquirectangular(roomLight());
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

export class Studio3D {
  constructor(container, { onSelect, onFrame, onMoveItem, width, height } = {}) {
    this.container = container;
    this.onSelect = onSelect;
    this.onFrame = onFrame;
    this.onMoveItem = onMoveItem;
    this.fixed = width ? { width, height } : null;
    const renderer = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
    // Supersample a little on ordinary screens for clean edges.
    renderer.setPixelRatio(this.fixed ? 1 : Math.min(2, Math.max(1.5, window.devicePixelRatio || 1)));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.72;
    container.appendChild(renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.12, 80);
    this.scene.add(new THREE.HemisphereLight("#eef3ff", "#8f7c62", 0.35));
    const sun = (this.sun = new THREE.DirectionalLight("#ffebcc", 2.7));
    sun.castShadow = true;
    const coarse = window.matchMedia?.("(pointer: coarse)").matches;
    sun.shadow.mapSize.setScalar(!coarse && renderer.capabilities.maxTextureSize >= 8192 ? 4096 : 2048);
    sun.shadow.bias = -0.00025;
    sun.shadow.normalBias = 0.018;
    this.scene.add(sun, sun.target);
    // One warm lamp that lights whichever room you are standing in.
    this.lamp = new THREE.PointLight("#ffd7a0", 0, 5, 1.7);
    this.scene.add(this.lamp);
    this.surround();
    this.ground = new THREE.Group();
    this.scene.add(this.ground);

    this.view = "dollhouse";
    this.mode = "after";
    this.split = 0.5;
    this.orbit = { azimuth: 0.42, polar: 0.8, zoom: 1 };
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

  /** Reflections and the view from the windows; done again once the photographed ones have loaded. */
  surround() {
    this.environment?.dispose();
    this.environment = environment(this.renderer);
    this.scene.environment = this.environment.texture;
    if (this.outside) this.scene.remove(this.outside);
    const photo = outsideView();
    const geometry = photo ? photo.geometry : new THREE.CylinderGeometry(16, 16, 20, 48, 1, true);
    this.outside = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: photo ? photo.map : skyline(), side: THREE.BackSide, toneMapped: false }));
    this.outside.position.y = photo ? 1.5 : 2.2;
    this.outside.visible = false;
    this.scene.add(this.outside);
    this.detailed = assetsReady();
  }

  /** `plan` is the layout after renovation, `today` the layout as it is now. */
  setModel(plan, project, today = plan) {
    const key = [plan.ox, plan.oz, plan.width, plan.depth, today.width, today.depth].join();
    const first = !this.plan;
    if (this.detailed !== assetsReady()) this.surround();
    this.plan = plan;
    this.today = today;
    this.scope = project.scope;
    for (const m of [this.before, this.after]) {
      if (m) this.scene.remove(m.group);
      disposeModel(m);
    }
    this.before = buildModel(today, project, false);
    this.after = buildModel(plan, project, true);
    // Both layouts share one centre, so walls that didn't move stay put when comparing.
    const both = [plan, today];
    const x0 = Math.min(...both.map((p) => p.ox)), x1 = Math.max(...both.map((p) => p.ox + p.width));
    const z0 = Math.min(...both.map((p) => p.oz)), z1 = Math.max(...both.map((p) => p.oz + p.depth));
    this.extent = { width: x1 - x0, depth: z1 - z0 };
    for (const model of [this.before, this.after]) {
      model.offset = new THREE.Vector3(model.plan.ox - (x0 + x1) / 2, 0, model.plan.oz - (z0 + z1) / 2);
      model.group.position.copy(model.offset);
      this.scene.add(model.group);
    }
    if (key !== this.key) {
      this.key = key;
      const r = Math.hypot(this.extent.width, this.extent.depth) / 2 + 1.2;
      Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 40 });
      this.sun.shadow.camera.updateProjectionMatrix();
      this.sun.position.set(r * 0.55, 9.5, r * 0.75);
      this.ground.clear();
      contact(this.ground, this.extent.width * 1.5 + 1.5, this.extent.depth * 1.7 + 1.5, 0, 0, 0.4, -0.29);
    }
    this.setSelected(this.selected);
    if (first) this.jump();
    this.invalidate();
  }

  setView(view, roomId) {
    this.view = view;
    if (view === "walk") {
      const rooms = this.plan.rooms.filter((r) => !r.outdoor);
      const room = rooms.find((r) => r.id === (roomId || this.selected)) || rooms.find((r) => r.type === "kitchen") || rooms[0];
      // Only move the camera when entering a room, not every time something in it changes.
      const place = [room.id, room.x, room.z, room.w, room.d].join();
      if (place !== this.standing) {
        this.standing = place;
        this.walkRoom = room.id;
        this.standIn(room);
      }
    } else this.standing = null;
    this.invalidate();
  }
  setMode(mode) { this.mode = mode; this.invalidate(); }

  /** Where to stand in a room: as far back from its main feature as the walls and furniture allow. */
  standIn(room) {
    const items = this.after.layouts[room.id] || [];
    const main = ["kitchenRun", "sofa", "bedDouble", "bedSingle", "basin", "saunaBenches", "hallBench", "patio"].map((t) => items.find((i) => i.type === t)).find(Boolean);
    const entry = room.doors.find((d) => d.to === "entry");
    let lx = main ? main.x : room.w / 2, lz = main ? main.z : 0;
    if (room.type === "hall" && entry) {
      const along = entry.at - (entry.side === "back" || entry.side === "front" ? room.x : room.z);
      [lx, lz] = { back: [along, 0], front: [along, room.d], left: [0, along], right: [room.w, along] }[entry.side];
    }
    const inset = 0.24;
    const spots = [];
    for (const x of [inset, room.w / 2, room.w - inset]) for (const z of [inset, room.d / 2, room.d - inset]) spots.push([x, z]);
    const blocked = ([x, z]) =>
      items.some((i) => {
        if (FURNITURE[i.type].flat) return false;
        const turned = Math.round(i.r / 90) % 2;
        return Math.abs(x - i.x) < (turned ? i.d : i.w) / 2 + 0.08 && Math.abs(z - i.z) < (turned ? i.w : i.d) / 2 + 0.08;
      });
    const score = (spot) => Math.hypot(spot[0] - lx, spot[1] - lz) - (blocked(spot) ? 20 : 0) - (spot[0] === room.w / 2 && spot[1] === room.d / 2 ? 0.4 : 0);
    const [ex, ez] = spots.sort((a, b) => score(b) - score(a))[0];
    // Aim part way between the feature and the middle of the room, so more of the room shows.
    const tx = lx * 0.65 + (room.w / 2) * 0.35, tz = lz * 0.65 + (room.d / 2) * 0.35;
    const across = Math.hypot(tx - ex, tz - ez) || 1;
    this.eye = { x: room.x + ex + this.after.offset.x, z: room.z + ez + this.after.offset.z };
    this.look = { yaw: Math.atan2(-(tx - ex), -(tz - ez)), pitch: Math.max(-0.5, -Math.atan2(0.75, across)) };
  }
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
      this.outline = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: "#0d9488", depthTest: false, toneMapped: false }));
      this.outline.position.set(room.x + room.w / 2 + this.after.offset.x, 0.05, room.z + room.d / 2 + this.after.offset.z);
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
    if (this.view === "walk") {
      const dir = new THREE.Vector3(-Math.sin(this.look.yaw) * Math.cos(this.look.pitch), Math.sin(this.look.pitch), -Math.cos(this.look.yaw) * Math.cos(this.look.pitch));
      const position = new THREE.Vector3(this.eye.x, 1.58, this.eye.z);
      return { position, target: position.clone().add(dir), fov: 80 };
    }
    const fov = 30;
    const radius = Math.hypot(this.extent.width, this.extent.depth) / 2;
    const half = (fov * Math.PI) / 360;
    const fit = radius / Math.sin(Math.atan(Math.tan(half) * Math.min(1, this.camera.aspect * 0.92)));
    const distance = fit * (this.view === "plan" ? 1.02 : 0.9) * this.orbit.zoom;
    const polar = this.view === "plan" ? 0.001 : this.orbit.polar;
    const azimuth = this.view === "plan" ? 0 : this.orbit.azimuth;
    const target = new THREE.Vector3(0, 0.2, 0.15);
    const position = new THREE.Vector3(Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)).multiplyScalar(distance).add(target);
    return { position, target, fov };
  }

  facing(normal) {
    const a = this.orbit.azimuth;
    return normal[0] * Math.sin(a) + normal[1] * Math.cos(a) > 0.2;
  }

  wallHeight(normal, exterior) {
    if (this.view === "walk") return WALL_H;
    if (this.view === "plan") return INTERIOR_CUT;
    if (!exterior) return INTERIOR_CUT;
    return this.facing(normal) ? STUB : WALL_H;
  }

  /** Lower the walls facing the camera, and hide what would hang on them. */
  applyCut(model) {
    for (const piece of model.pieces) {
      // Inside a room, its own open door would block the view. The closed front door stays.
      const own = piece.roomId === this.walkRoom && !piece.entry;
      const limit = piece.door ? (this.view !== "walk" ? INTERIOR_CUT : own ? 0 : WALL_H) : this.wallHeight(piece.normal, piece.exterior);
      const visible = limit - piece.y0;
      piece.mesh.visible = visible > 0.01;
      if (!piece.mesh.visible) continue;
      const scale = Math.min(1, visible / piece.h);
      piece.mesh.scale.y = scale;
      piece.mesh.position.y = piece.door ? 0 : piece.y0 + (piece.h * scale) / 2;
    }
    for (const item of model.decorations) {
      let limit = this.wallHeight(item.normal, item.exterior);
      // Tall things that stand by themselves, and wall cabinets on a far wall, stay in the cutaway view.
      if (this.view === "dollhouse" && (item.free || (item.lenient && !this.facing(item.normal)))) limit = WALL_H;
      item.mesh.visible = limit >= item.need;
    }
    for (const ceiling of model.ceilings) ceiling.visible = this.view === "walk";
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
    const walk = this.view === "walk";
    this.outside.visible = walk;
    this.ground.visible = !walk;
    if (this.outline) this.outline.visible = !walk;
    const room = walk && this.plan.rooms.find((r) => r.id === this.walkRoom);
    if (room) this.lamp.position.set(room.x + room.w / 2 + this.after.offset.x, 2.05, room.z + room.d / 2 + this.after.offset.z);
    const draw = (model, x, w) => {
      this.before.group.visible = model === this.before;
      this.after.group.visible = model === this.after;
      this.lamp.intensity = !room ? 0 : model === this.after && this.scope[room.id]?.lights ? 3.2 : 1.1;
      this.applyCut(model);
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
    const model = this.mode === "before" ? this.before : this.after;
    return model.plan.rooms.map((r) => {
      v.set(r.x + r.w / 2 + model.offset.x, 0.75, r.z + r.d / 2 + model.offset.z).project(this.camera);
      return { id: r.id, x: ((v.x + 1) / 2) * this.size.width, y: ((1 - v.y) / 2) * this.size.height };
    });
  }

  ray(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(pointer, this.camera);
    return { ray, across: (e.clientX - rect.left) / rect.width };
  }

  /** The piece of furniture under the pointer, if it can be moved. */
  grab(e) {
    if (this.view === "walk" || !this.plan || !this.onMoveItem || this.mode === "before") return null;
    const { ray, across } = this.ray(e);
    if (this.mode === "compare" && across < this.split) return null;
    this.applyCut(this.after);
    this.after.group.visible = true;
    this.after.group.updateMatrixWorld(true);
    const hit = ray.intersectObjects(this.after.furniture, true).find((h) => h.object.visible);
    let holder = hit?.object;
    while (holder && !holder.userData.itemId) holder = holder.parent;
    if (!holder) return null;
    const { roomId, itemId } = holder.userData;
    const item = this.after.layouts[roomId].find((i) => i.id === itemId);
    // Rugs lie under everything else, so they are only moved from the furniture editor.
    if (FURNITURE[item.type].flat) return null;
    const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const point = ray.ray.intersectPlane(floor, new THREE.Vector3());
    return point && { holder, floor, item, roomId, dx: holder.position.x - point.x, dz: holder.position.z - point.z };
  }

  drag(e) {
    const { holder, floor, item, roomId, dx, dz } = this.held;
    const point = this.ray(e).ray.ray.intersectPlane(floor, new THREE.Vector3());
    if (!point) return;
    const room = this.plan.rooms.find((r) => r.id === roomId);
    const snap = (v) => Math.round(v * 20) / 20;
    const next = keepInside(room, { ...item, x: snap(point.x + dx - room.x), z: snap(point.z + dz - room.z) });
    holder.position.set(room.x + next.x, 0, room.z + next.z);
    this.held.next = next;
    this.invalidate();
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
      this.held = pointers.size === 1 ? this.grab(e) : null;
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
      if (this.held) {
        if (moved >= 6) this.drag(e);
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
      const held = this.held;
      this.held = null;
      if (held?.next && e.type === "pointerup") this.onMoveItem(held.roomId, held.item.id, { x: held.next.x, z: held.next.z });
      else if (moved < 6 && e.type === "pointerup") this.pick(e);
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
    this.orbit.zoom = Math.max(0.4, Math.min(1.7, this.orbit.zoom * factor));
    this.invalidate();
  }

  pick(e) {
    if (this.view === "walk" || !this.plan) return;
    const { ray } = this.ray(e);
    const model = this.mode === "before" ? this.before : this.after;
    model.group.updateMatrixWorld(true);
    const hit = ray.intersectObjects(model.floors, false)[0];
    if (hit) this.onSelect?.(hit.object.userData.roomId);
  }

  snapshot(mode) {
    const previous = this.mode;
    this.mode = mode;
    this.renderer.setClearColor("#eef1ef", 1);
    this.jump();
    this.render();
    const url = this.renderer.domElement.toDataURL("image/jpeg", 0.92);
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
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

/** Off-screen "today" and "after" pictures for the client report. */
export function snapshots(plan, project, today = plan) {
  const host = document.createElement("div");
  const viewer = new Studio3D(host, { width: 1200, height: 780 });
  viewer.setModel(plan, project, today);
  const result = { before: viewer.snapshot("before"), after: viewer.snapshot("after") };
  viewer.dispose();
  return result;
}
