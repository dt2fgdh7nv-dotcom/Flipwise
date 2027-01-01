// 3D model of a floor plan: "today" and "after renovation" built from the same geometry.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
import { WALL_H } from "./layout.js";
import { mat, surface, box, soft, cylinder, wallShade, contact, bake } from "./shapes.js";
import { T, furnishRoom } from "./furniture.js";
import { planks, herringbone, speckle, wallpaper, plaster, tiles, skyline } from "./textures.js";

const INTERIOR_CUT = 1.15;
const STUB = 0.14;

export const STYLES = {
  nordic: { label: "Scandinavian", wall: "#f3f1ea", accent: "#a9bbae", cabinet: "#f3f1ec", counter: "#d9cfbc", veins: false, door: "#f4f2ec", fabric: "#a9b2ac", cushion: ["#b9c7ba", "#d9b98a"], wood: "#c49a68", metal: "#2c302f", frame: "#d8c2a0", art: ["#7f9c8c", "#d8b27c", "#314c49"], floor: () => planks("#c9a677"), tile: () => tiles("#d7d8d3", "#a6aaa5", { n: 2, metres: 1.2, jitter: 3, mottled: true }) },
  modern: { label: "Modern dark", wall: "#dcdcd8", accent: "#34464d", cabinet: "#2f393c", counter: "#e6e3dc", veins: true, door: "#3a3f41", fabric: "#4d5963", cushion: ["#87959e", "#b0683f"], wood: "#6d4c34", metal: "#17191a", frame: "#222425", art: ["#b0683f", "#2f4750", "#c9c2b4"], floor: () => planks("#6e513a", { rows: 8 }), tile: () => tiles("#6d7376", "#505557", { n: 2, metres: 1.2, jitter: 4, mottled: true }) },
  classic: { label: "Classic Finnish", wall: "#efe6d0", accent: "#587564", cabinet: "#e8e0c9", counter: "#6e4a31", veins: false, door: "#f5f0e0", fabric: "#87473a", cushion: ["#c9a45c", "#466353"], wood: "#a5744a", metal: "#a8854a", frame: "#b08d4f", art: ["#87473a", "#466353", "#c9a45c"], floor: () => herringbone("#ac7c4e"), tile: () => tiles("#e9e6dc", "#b5b0a2", { n: 6, metres: 0.9, jitter: 5 }) },
};

/* ---------------------------------------------------------------- rooms */

function surfaces(room, has, s) {
  const wet = room.type === "bathroom";
  const dry = !wet && room.type !== "sauna";
  let floor;
  if (wet) floor = has("bathroom") ? surface(s.tile(), { rough: 0.35, bump: 1.4 }) : surface(tiles("#bfa47d", "#86745a", { n: 9 }), { rough: 0.45, bump: 1.4 });
  else if (room.type === "sauna") floor = surface(tiles(has("sauna") ? "#6d7173" : "#a08a6b", "#5c5344", { n: 6 }), { rough: 0.7, bump: 1.4 });
  else if (room.type === "balcony") floor = has("balcony") ? surface(planks(s.wood, { rows: 14 }), { rough: 0.7, bump: 2 }) : surface(speckle("#9a9a92"), { rough: 0.95 });
  else if (has("floor")) floor = surface(s.floor(), { rough: 0.34, bump: 0.8, env: 0.9 });
  else if (room.type === "kitchen" || room.type === "hall") floor = surface(speckle("#ae9a70"), { rough: 0.62 });
  else floor = surface(planks("#85572f", { spread: 24, rows: 14, worn: true, seed: 3 }), { rough: 0.68, bump: 1.2 });

  let wall;
  if (wet) wall = has("bathroom") ? surface(s.tile(), { rough: 0.25, bump: 1.2 }) : surface(tiles("#d9c69f", "#a28f6a", { n: 8 }), { rough: 0.3, bump: 1.2 });
  else if (room.type === "sauna") wall = surface(planks(has("sauna") ? "#d0a86f" : "#7a5634", { rows: 14, worn: !has("sauna"), seed: 15 }), { rough: 0.75, bump: 2 });
  else if (dry && has("paint")) wall = surface(plaster(s.wall), { rough: 0.92 });
  else if (room.type === "living" || room.type === "bedroom") wall = surface(wallpaper("#d6c695", "rgba(138,102,58,0.32)"), { rough: 0.9 });
  else wall = surface(plaster("#d5c89f"), { rough: 0.9 });
  const accent = dry && has("paint") && (room.type === "living" || room.type === "bedroom") ? surface(plaster(s.accent), { rough: 0.92 }) : wall;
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

/** Walls are split around doors and windows. Each piece remembers its height range so it can be cut away. */
function buildWalls(group, room, plan, look, trim, pieces) {
  const cap = mat("#f7f5ef", { rough: 0.9 });
  for (const s of sides(room)) {
    const exterior = isExterior(s, plan);
    const material = s.side === "back" ? look.accent : look.wall;
    const inward = s.side === "back" || s.side === "left" ? 1 : -1;
    const skirt = { thickness: 0.016, offset: inward * (T / 2 + 0.008) };
    const openings = [
      ...room.doors.filter((d) => d.side === s.side).map((d) => ({ a: d.at - d.width / 2, b: d.at + d.width / 2, kind: "door" })),
      ...room.windows.filter((w) => w.side === s.side).map((w) => ({ a: w.at - w.width / 2, b: w.at + w.width / 2, kind: "window" })),
    ].sort((p, q) => p.a - q.a);
    const piece = (a, b, y0, y1, m, { thickness = T, offset = 0, capped = false } = {}) => {
      if (b - a < 0.005 || y1 - y0 < 0.005) return;
      const len = b - a, mid = (a + b) / 2, h = y1 - y0;
      const dims = s.axis === "x" ? [len, h, thickness] : [thickness, h, len];
      const mesh = new THREE.Mesh(wallGeometry(dims, m.map?.userData.metres, a, y0), capped ? [m, m, cap, m, m, m] : m);
      mesh.position.set(s.axis === "x" ? mid : s.at + offset, y0 + h / 2, s.axis === "x" ? s.at + offset : mid);
      mesh.castShadow = !m.transparent;
      mesh.receiveShadow = true;
      group.add(mesh);
      pieces.push({ mesh, y0, y1, h, exterior, normal: s.normal });
    };
    const wall = (a, b) => {
      piece(a, b, 0, WALL_H, material, { capped: true });
      piece(a, b, 0, 0.075, trim.skirting, skirt);
    };
    let cursor = s.from;
    for (const o of openings) {
      wall(cursor, o.a);
      if (o.kind === "door") {
        piece(o.a, o.b, 2.1, WALL_H, material, { capped: true });
        for (const x of [o.a - 0.055, o.b]) piece(x, x + 0.055, 0, 2.1, trim.frame, { thickness: T + 0.035, capped: true });
        piece(o.a - 0.055, o.b + 0.055, 2.1, 2.16, trim.frame, { thickness: T + 0.035 });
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
      cursor = o.b;
    }
    wall(cursor, s.to);
  }
}

function buildDoors(group, room, has, s, pieces) {
  for (const d of room.doors) {
    if (d.noLeaf || d.width > 1.1) continue;
    const side = sides(room).find((x) => x.side === d.side);
    const renewed = has("door") && d.to !== "entry";
    const material = d.to === "entry"
      ? renewed ? mat(s.door, { rough: 0.45 }) : surface(planks("#6b472c", { rows: 4, spread: 5, seed: 61, vertical: true }), { rough: 0.5 })
      : renewed ? mat(s.door, { rough: 0.45 }) : surface(planks("#a87a4c", { rows: 4, spread: 5, seed: 62, vertical: true }), { rough: 0.45 });
    const hinge = new THREE.Group();
    const inward = side.side === "back" || side.side === "left" ? 1 : -1;
    const start = d.at - d.width / 2;
    if (side.axis === "x") hinge.position.set(start, 0, side.at);
    else {
      hinge.position.set(side.at, 0, start);
      hinge.rotation.y = -Math.PI / 2;
    }
    const leaf = new THREE.Group();
    soft(leaf, d.width - 0.03, 2.06, 0.044, d.width / 2, 1.04, 0, material, 0.008);
    const metal = mat(renewed ? s.metal : "#a4a196", { metal: 0.85, rough: 0.3 });
    for (const face of [1, -1]) {
      cylinder(leaf, 0.011, 0.011, 0.05, d.width - 0.1, 1.0, face * 0.045, metal, { rx: Math.PI / 2 });
      soft(leaf, 0.12, 0.022, 0.022, d.width - 0.15, 1.0, face * 0.072, metal, 0.01);
      if (renewed) for (const y of [1.52, 0.55]) soft(leaf, d.width - 0.3, 0.78, 0.008, d.width / 2, y, face * 0.024, material, 0.003);
    }
    hinge.add(leaf);
    if (d.to !== "entry") hinge.rotation.y += (side.axis === "x" ? -inward : inward) * 1.3;
    group.add(hinge);
    pieces.push({ mesh: leaf, y0: 0, y1: 2.07, h: 2.07, door: true, roomId: room.id, entry: d.to === "entry" });
  }
}

function buildModel(plan, scope, styleKey, after) {
  const s = STYLES[styleKey];
  const group = new THREE.Group();
  const pieces = [], floors = [], ceilings = [], decorations = [], views = {};
  const statics = new THREE.Group();
  const trim = {
    skirting: mat(after ? "#f1efe8" : "#6f4c31", { rough: 0.5 }),
    frame: mat(after ? "#f6f4ee" : "#d8cdb0", { rough: 0.45 }),
    sill: after ? mat("#eceae3", { rough: 0.25 }) : mat("#b79a72", { rough: 0.5 }),
    glass: mat("#cfe8f2", { opacity: 0.22, rough: 0.02, metal: 0.25, env: 1.6 }),
  };
  for (const room of plan.rooms) {
    const has = (pkg) => after && !!scope[room.id]?.[pkg];
    const look = surfaces(room, has, s);
    const cx = room.x + room.w / 2, cz = room.z + room.d / 2;
    const floor = box(group, room.w, 0.08, room.d, cx, -0.04, cz, look.floor, { cast: false });
    floor.userData.roomId = room.id;
    floors.push(floor);

    const decor = (side, need) => {
      const wall = sides(room).find((x) => x.side === side);
      const holder = new THREE.Group();
      decorations.push({ holder, normal: wall.normal, exterior: isExterior(wall, plan), need });
      return holder;
    };

    if (!room.outdoor) {
      buildWalls(group, room, plan, look, trim, pieces);
      buildDoors(group, room, has, s, pieces);
      // Soft shading where floor meets wall.
      wallShade(statics, room.w - T, cx, room.z + T + 0.22, 0);
      wallShade(statics, room.w - T, cx, room.z + room.d - T - 0.22, Math.PI);
      wallShade(statics, room.d - T, room.x + T + 0.22, cz, Math.PI / 2);
      wallShade(statics, room.d - T, room.x + room.w - T - 0.22, cz, -Math.PI / 2);

      const white = has("paint") || has("bathroom");
      const ceiling = box(group, room.w, 0.04, room.d, cx, WALL_H + 0.02, cz, mat(white ? "#f6f5f0" : "#ddd5ba", { rough: 1, emissive: white ? "#6b6a65" : "#565141" }), { cast: false, receive: false });
      ceilings.push(ceiling);
    }
    views[room.id] = furnishRoom({ room, has, s, after, statics, decor });
  }
  box(group, plan.width + 0.16, 0.2, plan.depth + 0.16, plan.width / 2, -0.185, plan.depth / 2, mat("#c9c9c2", { rough: 0.95 }), { cast: false });
  group.add(bake(statics));
  for (const item of decorations) {
    item.mesh = bake(item.holder);
    group.add(item.mesh);
  }
  group.position.set(-plan.width / 2, 0, -plan.depth / 2);
  return { group, pieces, floors, ceilings, decorations, views };
}

const disposeModel = (model) => model?.group.traverse((o) => o.geometry?.dispose());

/* ---------------------------------------------------------------- viewer */

/** A soft photo-studio surrounding, used for reflections and fill light. */
function environment(renderer) {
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
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0.03);
  pmrem.dispose();
  room.traverse((o) => (o.geometry?.dispose(), o.material?.dispose()));
  return target;
}

export class Studio3D {
  constructor(container, { onSelect, onFrame, width, height } = {}) {
    this.container = container;
    this.onSelect = onSelect;
    this.onFrame = onFrame;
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
    this.environment = environment(renderer);
    this.scene.environment = this.environment.texture;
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
    this.outside = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 20, 48, 1, true), new THREE.MeshBasicMaterial({ map: skyline(), side: THREE.BackSide, toneMapped: false }));
    this.outside.position.y = 2.2;
    this.outside.visible = false;
    this.scene.add(this.outside);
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

  setModel(plan, project) {
    const first = !this.plan || this.plan.width !== plan.width || this.plan.depth !== plan.depth;
    this.plan = plan;
    this.scope = project.scope;
    for (const m of [this.before, this.after]) {
      if (m) this.scene.remove(m.group);
      disposeModel(m);
    }
    this.before = buildModel(plan, project.scope, project.style, false);
    this.after = buildModel(plan, project.scope, project.style, true);
    this.scene.add(this.before.group, this.after.group);
    const r = Math.hypot(plan.width, plan.depth) / 2 + 1.2;
    Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 40 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.position.set(r * 0.55, 9.5, r * 0.75);
    this.ground.clear();
    contact(this.ground, plan.width * 1.5 + 1.5, plan.depth * 1.7 + 1.5, 0, 0, 0.4, -0.29);
    this.setSelected(this.selected);
    if (first) this.jump();
    this.invalidate();
  }

  setView(view, roomId) {
    this.view = view;
    if (view === "walk") {
      const room = this.plan.rooms.find((r) => r.id === (roomId || this.selected) && !r.outdoor) || this.plan.rooms.find((r) => r.type === "kitchen");
      this.walkRoom = room.id;
      this.standIn(room);
    }
    this.invalidate();
  }
  setMode(mode) { this.mode = mode; this.invalidate(); }

  /** Where to stand in a room: facing its main feature, with as much distance as the walls allow. */
  standIn(room) {
    const view = this.after.views[room.id] || {};
    const cx = room.x + room.w / 2, cz = room.z + room.d / 2;
    const [lx, lz] = view.look || [cx, room.z];
    let [ex, ez] = view.eye || [cx, cz];
    if (!view.eye) {
      const dx = cx - lx, dz = cz - lz, length = Math.hypot(dx, dz) || 1;
      const ux = dx / length, uz = length > 0.01 ? dz / length : 1;
      const reach = Math.min(ux ? (room.w / 2 - 0.24) / Math.abs(ux) : Infinity, uz ? (room.d / 2 - 0.24) / Math.abs(uz) : Infinity);
      [ex, ez] = [cx + ux * reach, cz + uz * reach];
    }
    const across = Math.hypot(lx - ex, lz - ez) || 1;
    this.eye = { x: ex - this.plan.width / 2, z: ez - this.plan.depth / 2 };
    this.look = { yaw: Math.atan2(-(lx - ex), -(lz - ez)), pitch: Math.max(-0.5, -Math.atan2(0.75, across)) };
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
      const dir = new THREE.Vector3(-Math.sin(this.look.yaw) * Math.cos(this.look.pitch), Math.sin(this.look.pitch), -Math.cos(this.look.yaw) * Math.cos(this.look.pitch));
      const position = new THREE.Vector3(this.eye.x, 1.58, this.eye.z);
      return { position, target: position.clone().add(dir), fov: 80 };
    }
    const fov = 30;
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

  wallHeight(normal, exterior) {
    if (this.view === "walk") return WALL_H;
    if (this.view === "plan") return INTERIOR_CUT;
    if (!exterior) return INTERIOR_CUT;
    const a = this.orbit.azimuth;
    return normal[0] * Math.sin(a) + normal[1] * Math.cos(a) > 0.2 ? STUB : WALL_H;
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
    for (const item of model.decorations) item.mesh.visible = this.wallHeight(item.normal, item.exterior) >= item.need;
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
    if (room) this.lamp.position.set(room.x + room.w / 2 - this.plan.width / 2, 2.05, room.z + room.d / 2 - this.plan.depth / 2);
    const draw = (model, x, w) => {
      this.before.group.visible = model === this.before;
      this.after.group.visible = model === this.after;
      this.lamp.intensity = !walk ? 0 : model === this.after && this.scope[room.id]?.lights ? 3.2 : 1.1;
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
    this.orbit.zoom = Math.max(0.4, Math.min(1.7, this.orbit.zoom * factor));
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
export function snapshots(plan, project) {
  const host = document.createElement("div");
  const viewer = new Studio3D(host, { width: 1200, height: 780 });
  viewer.setModel(plan, project);
  const result = { before: viewer.snapshot("before"), after: viewer.snapshot("after") };
  viewer.dispose();
  return result;
}
