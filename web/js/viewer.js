// The 3D view: camera, pointer, drawing. There is one for the whole visit, and it moves between pages,
// because every extra one would cost a phone another few hundred megabytes. If the phone takes the graphics
// memory away, which happens when an app is in the background, the view starts itself again.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
import { WALL_H, cellsOf } from "./layout.js";
import { FURNITURE, furnitureFor, keepInside } from "./arrange.js";
import { assetsReady, dropPatches, groupReady, loadGroup, outsideView } from "./assets.js";
import { calm, lean } from "./device.js";
import { startOver, sweep } from "./gpu.js";
import { buildModel, disposeModel, environment, roomLevel, solidSpans } from "./scene.js";
import { contact } from "./shapes.js";
import { skyline } from "./textures.js";

const INTERIOR_CUT = 1.15;
const STUB = 0.14;
const GROUPS = ["surfaces", "decor", "mid", "today", "view", "premium"];
// How long the page may be busy before it gets a moment to react to taps, in milliseconds.
const BUSY = 40;
const soon = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class Studio3D {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.12, 80);
    this.scene.add(new THREE.HemisphereLight("#eef3ff", "#8f7c62", 0.35));
    // Today and after each have their own sun, so that each keeps its own shadows until something changes.
    this.suns = [this.makeSun(), this.makeSun()];
    this.sun = this.suns[0];
    // One warm lamp that lights whichever room you are standing in.
    this.lamp = new THREE.PointLight("#ffd7a0", 0, 5, 1.7);
    this.ground = new THREE.Group();
    this.scene.add(this.lamp, this.ground);

    this.handlers = {};
    this.view = "dollhouse";
    this.mode = "after";
    this.split = 0.5;
    this.orbit = { azimuth: 0.42, polar: 0.8, zoom: 1 };
    this.look = { yaw: 0, pitch: -0.12 };
    this.position = new THREE.Vector3(6, 8, 10);
    this.target = new THREE.Vector3();
    this.before = this.after = this.plan = this.walkRoom = this.selected = null;
    this.losses = [];
    this.economy = 0; // goes up when the device runs out of graphics memory
    this.turn = 0;
    this.observer = new ResizeObserver(() => this.resize());
    document.addEventListener("visibilitychange", () => this.wake());
    window.addEventListener("online", () => this.refresh());
    this.start();
  }

  makeSun() {
    const sun = new THREE.DirectionalLight("#ffebcc", 2.7);
    sun.castShadow = true;
    sun.shadow.autoUpdate = false;
    sun.shadow.bias = -0.00025;
    sun.shadow.normalBias = 0.018;
    this.scene.add(sun, sun.target);
    return sun;
  }

  /* ------------------------------------------------------------ starting, stopping, recovering */

  start() {
    const renderer = new THREE.WebGLRenderer({ antialias: this.economy < 2, alpha: true });
    this.renderer = renderer;
    startOver(renderer);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.72;
    for (const sun of this.suns) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.setScalar(lean || renderer.capabilities.maxTextureSize < 4096 ? [1536, 1024, 1024][this.economy] : 3072);
      sun.shadow.drawn = null;
    }
    this.surrounded = this.beforeKey = this.afterKey = null;
    renderer.domElement.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      if (renderer === this.renderer) this.lost();
    });
    this.bindPointer();
    if (this.container) {
      this.container.appendChild(renderer.domElement);
      this.resize();
    }
  }

  lost() {
    const now = Date.now();
    this.losses = [...this.losses.filter((t) => now - t < 120000), now];
    this.economy = Math.min(2, this.economy + 1);
    this.photo?.lost();
    this.broken = true;
    cancelAnimationFrame(this.frame);
    this.frame = null;
    if (this.losses.length > 3) return this.status("stopped");
    this.status("restarting");
    this.wake();
  }

  /** Called when the page is looked at again, and a moment after the graphics were lost. */
  wake() {
    if (document.hidden) return;
    if (!this.broken) return this.invalidate();
    if (this.losses.length > 3) return;
    clearTimeout(this.waking);
    this.waking = setTimeout(() => this.restart(), 400);
  }

  /** Begin again with a fresh canvas. `asked` is a person pressing the button. */
  async restart(asked = false) {
    if (asked) this.losses = [];
    const old = this.renderer;
    for (const m of [this.before, this.after]) if (m) this.scene.remove(m.group);
    this.before = this.after = null;
    this.ground.clear();
    try {
      this.start();
      this.broken = false;
      old.domElement.remove();
      old.dispose();
    } catch (error) {
      console.warn(error);
      this.renderer = old;
      return this.status("stopped");
    }
    await this.refresh();
  }

  /** Show the view inside `container`. Handlers: onSelect, onFrame, onMoveItem, onStatus. */
  attach(container, handlers = {}) {
    this.container = container;
    this.handlers = handlers;
    container.appendChild(this.renderer.domElement);
    this.observer.observe(container);
    this.resize();
    if (this.broken) this.wake();
  }

  detach() {
    this.handlers = {};
    this.observer.disconnect();
    this.renderer.domElement.remove();
    this.container = null;
    cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  /** Tells the page what is going on: loading, ready, simple (without photographed materials), restarting or stopped. */
  status(state) { this.handlers.onStatus?.({ state, built: !!(this.before || this.after) }); }

  /* ------------------------------------------------------------ what to show */

  /** Everything the page wants to see. `plan` is the layout after renovation, `today` the layout as it is now. */
  show({ plan, project, today = plan, mode, view, room }) {
    this.mode = mode;
    this.setModel(plan, project, today);
    this.setView(view, room);
    this.setSelected(room);
    return this.refresh();
  }

  setModel(plan, project, today) {
    if (this.project && this.project.id !== project.id && (this.before || this.after)) {
      // Another home: don't leave the previous one standing while this one is built.
      for (const model of [this.before, this.after]) if (model) {
        this.scene.remove(model.group);
        disposeModel(model);
      }
      this.before = this.after = null;
      this.status("loading");
    }
    this.project = project;
    this.plan = plan;
    this.today = today;
    // Both layouts share one centre, so walls that didn't move stay put when comparing.
    const both = [plan, today];
    const x0 = Math.min(...both.map((p) => p.ox)), x1 = Math.max(...both.map((p) => p.ox + p.width));
    const z0 = Math.min(...both.map((p) => p.oz)), z1 = Math.max(...both.map((p) => p.oz + p.depth));
    this.extent = { width: x1 - x0, depth: z1 - z0 };
    const offset = (p) => new THREE.Vector3(p.ox - (x0 + x1) / 2, 0, p.oz - (z0 + z1) / 2);
    this.offsets = { before: offset(today), after: offset(plan) };
  }

  /** The downloads this view uses right now. */
  needs() {
    const groups = new Set(["surfaces", "decor"]);
    if (this.mode !== "before") for (const r of this.plan.rooms) {
      const level = roomLevel(this.project.scope[r.id] || {});
      if (level !== "budget") groups.add(level);
    }
    if (this.mode !== "after") groups.add("today");
    if (this.view === "walk") groups.add("view");
    return [...groups];
  }

  /** Bring the model up to date, waiting a little for downloads so that it is normally built only once. */
  async refresh() {
    if (!this.plan || this.broken) return;
    const turn = ++this.turn;
    this.busy = true;
    const missing = this.needs().filter((g) => !groupReady(g));
    if (missing.length) {
      this.status("loading");
      const all = Promise.all(missing.map(loadGroup)).then((loaded) => loaded.every(Boolean));
      const inTime = await Promise.race([all, soon(this.before || this.after ? 5000 : 15000)]);
      if (inTime === undefined) all.then((ok) => ok && this.refresh());
      if (turn !== this.turn || this.broken) return;
      if (!(await this.build(turn))) return;
      this.busy = false;
      this.status(inTime === false ? "simple" : inTime ? "ready" : "loading");
    } else {
      if (!(await this.build(turn))) return;
      this.busy = false;
      this.status("ready");
    }
    if (!this.fetching) this.fetching = this.fetchRest();
  }

  /** Quietly fetch what other views need, so that switching to them is instant. */
  async fetchRest() {
    const net = navigator.connection;
    if (net?.saveData || /2g|3g/.test(net?.effectiveType || "")) return;
    for (const group of GROUPS) {
      await soon(lean ? 1500 : 600);
      await loadGroup(group);
    }
  }

  /** Build one side piece by piece. Null when something newer has come up in the meantime. */
  async make(side, key, turn) {
    const steps = buildModel(side === "before" ? this.today : this.plan, this.project, side === "after");
    for (let since = performance.now(); ; ) {
      const { done, value } = steps.next();
      if (done) return Object.assign(value, { key, side });
      if (performance.now() - since < BUSY) continue;
      await soon(0);
      if (turn !== this.turn || this.broken) return null;
      since = performance.now();
    }
  }

  async build(turn) {
    const first = !this.before && !this.after;
    const extent = [this.extent.width, this.extent.depth, this.offsets.before.x, this.offsets.before.z, this.offsets.after.x, this.offsets.after.z].join();
    const kit = (...groups) => groups.map(groupReady).join();
    const beforeKey = JSON.stringify([kit("surfaces", "decor", "today"), this.today.rooms]);
    const { scope, style, finishes, appliances, furniture } = this.project;
    const afterKey = JSON.stringify([kit("surfaces", "decor", "mid", "premium"), this.plan.rooms, scope, style, finishes, appliances, furniture]);
    const next = {};
    for (const [side, key, wanted] of [["before", beforeKey, this.mode !== "after"], ["after", afterKey, this.mode !== "before"]]) {
      if (this[side]?.key === key) continue;
      next[side] = wanted ? await this.make(side, key, turn) : null;
      if (turn !== this.turn || this.broken) return false;
    }
    let changed = false;
    for (const [side, model] of Object.entries(next)) {
      if (this[side]) {
        this.scene.remove(this[side].group);
        disposeModel(this[side]);
      }
      changed ||= !!(this[side] || model);
      this[side] = model;
      if (model) this.scene.add(model.group);
    }
    for (const side of ["before", "after"]) if (this[side]) {
      this[side].offset = this.offsets[side];
      this[side].group.position.copy(this.offsets[side]);
    }
    this.surround();
    if (extent !== this.measured || !this.ground.children.length) {
      this.measured = extent;
      changed = true;
      const r = Math.hypot(this.extent.width, this.extent.depth) / 2 + 1.2;
      for (const sun of this.suns) {
        Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 40 });
        sun.shadow.camera.updateProjectionMatrix();
        sun.position.set(r * 0.55, 9.5, r * 0.75);
      }
      this.ground.clear();
      contact(this.ground, this.extent.width * 1.5 + 1.5, this.extent.depth * 1.7 + 1.5, 0, 0, 0.4, -0.29);
    }
    if (changed) {
      for (const sun of this.suns) sun.shadow.drawn = null;
      sweep([this.scene]);
      dropPatches();
    }
    this.detailed = assetsReady();
    if (first) this.jump();
    this.invalidate();
    return true;
  }

  /** Reflections, and the view from the windows when standing inside. */
  surround() {
    const key = `${assetsReady()}`;
    if (this.surrounded !== key) {
      this.surrounded = key;
      this.environment?.dispose();
      this.environment = environment(this.renderer);
      this.scene.environment = this.environment.texture;
      this.outdoors = null;
    }
    if (this.view !== "walk") return;
    const outdoors = `${groupReady("view")}`;
    if (this.outdoors === outdoors) return;
    this.outdoors = outdoors;
    if (this.outside) this.scene.remove(this.outside);
    const photo = outsideView();
    const geometry = photo ? photo.geometry : new THREE.CylinderGeometry(16, 16, 20, 48, 1, true);
    this.outside = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: photo ? photo.map : skyline(), side: THREE.BackSide, toneMapped: false }));
    this.outside.position.y = photo ? 1.5 : 2.2;
    this.scene.add(this.outside);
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

  /** Where to stand in a room: as far back from its main feature as the walls and furniture allow. */
  standIn(room) {
    const items = furnitureFor(this.project, room);
    const main = ["kitchenRun", "sofa", "bedDouble", "bedSingle", "desk", "dining", "utilityRun", "basin", "toilet", "clothesRail", "shelving", "saunaBenches", "hallBench", "patio"].map((t) => items.find((i) => i.type === t)).find(Boolean);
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
    this.eye = { x: room.x + ex + this.offsets.after.x, z: room.z + ez + this.offsets.after.z };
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
      const points = [], inset = 0.07;
      for (const cell of cellsOf(room))
        for (const side of ["back", "front", "left", "right"])
          for (const [from, to] of solidSpans(cell, side)) {
            const at = { back: cell.z + inset, front: cell.z + cell.d - inset, left: cell.x + inset, right: cell.x + cell.w - inset }[side];
            for (const along of [from, to]) points.push(...(side === "back" || side === "front" ? [along, 0, at] : [at, 0, along]));
          }
      const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
      this.outline = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: "#0d9488", depthTest: false, toneMapped: false }));
      this.outline.position.copy(this.offsets.after).setY(0.06);
      this.outline.renderOrder = 5;
      this.scene.add(this.outline);
    }
    this.invalidate();
  }

  /* ------------------------------------------------------------ drawing */

  resize() {
    if (this.photo || !this.container) return;
    const width = this.container.clientWidth, height = this.container.clientHeight;
    if (!width || !height) return;
    // Supersample a little on ordinary screens for clean edges.
    const ratio = lean ? [2, 1.5, 1][this.economy] : Math.max(1.5, 2 - this.economy * 0.5);
    this.setSize(width, height, lean ? Math.min(ratio, window.devicePixelRatio || 1) : Math.min(ratio, Math.max(1.5, window.devicePixelRatio || 1)));
    this.render();
  }

  setSize(width, height, ratio) {
    const was = this.size;
    if (was?.width === width && was.height === height && was.ratio === ratio && was.renderer === this.renderer) return;
    this.size = { width, height, ratio, renderer: this.renderer };
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height);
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
    // A wide window may cut a corner while turning. On a narrow one the whole home has to fit.
    const distance = fit * (this.view === "plan" ? 1.02 : this.camera.aspect < 1 ? 1 : 0.9) * this.orbit.zoom;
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
      piece.mesh.position.y = piece.y0;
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
    if (this.frame || this.photo || this.broken || !this.container || !(this.before || this.after)) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = null;
      const g = this.goal();
      const elapsed = this.last ? now - this.last : 16;
      this.last = now;
      const k = calm || this.dragging ? 1 : 1 - Math.exp(-elapsed / 70);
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

  /** Shadows are only drawn again when a wall was lowered or raised, or the model changed. */
  castShadows(model, sun) {
    const cut = [this.view, this.walkRoom, ...[[0, 1], [0, -1], [1, 0], [-1, 0]].map((n) => this.facing(n)), model.side].join();
    if (sun.shadow.drawn === cut && !this.held) return;
    sun.shadow.drawn = cut;
    sun.shadow.needsUpdate = true;
  }

  render() {
    if (!this.size || this.broken || this.photo || !(this.before || this.after)) return;
    const { width, height } = this.size;
    this.camera.position.copy(this.position);
    this.camera.lookAt(this.target);
    this.camera.updateProjectionMatrix();
    const walk = this.view === "walk";
    if (this.outside) this.outside.visible = walk;
    this.ground.visible = !walk;
    if (this.outline) this.outline.visible = !walk;
    const room = walk && this.plan.rooms.find((r) => r.id === this.walkRoom);
    if (room) this.lamp.position.set(room.x + room.w / 2 + this.offsets.after.x, 2.05, room.z + room.d / 2 + this.offsets.after.z);
    const draw = (model, sun, x, w) => {
      if (!model) return;
      for (const m of [this.before, this.after]) if (m) m.group.visible = m === model;
      for (const s of this.suns) s.visible = s === sun;
      this.lamp.intensity = !room ? 0 : model === this.after && this.project.scope[room.id]?.lights ? 3.2 : 1.1;
      this.applyCut(model);
      this.castShadows(model, sun);
      this.renderer.setScissor(x, 0, w, height);
      this.renderer.render(this.scene, this.camera);
    };
    this.renderer.setScissorTest(true);
    if (this.mode === "compare") {
      const cut = Math.round(width * this.split);
      draw(this.before, this.suns[1], 0, cut);
      draw(this.after, this.suns[0], cut, width - cut);
    } else if (this.mode === "before") draw(this.before, this.suns[1], 0, width);
    else draw(this.after, this.suns[0], 0, width);
    this.renderer.setScissorTest(false);
    this.handlers.onFrame?.(this.labels());
  }

  /** Screen positions for room labels. */
  labels() {
    if (this.view === "walk") return [];
    const v = new THREE.Vector3();
    const [plan, offset] = this.mode === "before" ? [this.today, this.offsets.before] : [this.plan, this.offsets.after];
    return plan.rooms.map((r) => {
      v.set(r.x + r.w / 2 + offset.x, 0.75, r.z + r.d / 2 + offset.z).project(this.camera);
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
    if (this.view === "walk" || !this.after || !this.handlers.onMoveItem || this.mode === "before") return null;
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
      if (held?.next && e.type === "pointerup") this.handlers.onMoveItem?.(held.roomId, held.item.id, { x: held.next.x, z: held.next.z });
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
    const model = this.mode === "before" ? this.before : this.after;
    if (this.view === "walk" || !model) return;
    const { ray } = this.ray(e);
    model.group.updateMatrixWorld(true);
    const hit = ray.intersectObjects(model.floors, false)[0];
    if (hit) this.handlers.onSelect?.(hit.object.userData.roomId);
  }

  /** "Today" and "after" pictures for the client report, or null when 3D doesn't work here. */
  async pictures(plan, project, today = plan) {
    const orbit = this.orbit;
    this.orbit = { azimuth: 0.42, polar: 0.8, zoom: 1 };
    await this.show({ plan, project, today, mode: "compare", view: "dollhouse", room: null });
    try {
      // Something else may have been shown in the meantime.
      if (this.container || this.broken || !this.before || !this.after) return null;
      this.setSize(...(lean ? [1000, 650, 1] : [1200, 780, 1]));
      this.renderer.setClearColor("#eef1ef", 1);
      this.jump();
      const shoot = (mode) => {
        this.mode = mode;
        this.render();
        return this.renderer.domElement.toDataURL("image/jpeg", 0.92);
      };
      return { before: shoot("before"), after: shoot("after") };
    } finally {
      this.renderer.setClearColor("#000000", 0);
      this.orbit = orbit;
    }
  }
}
