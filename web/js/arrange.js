// Where furniture and fixtures go. Pure: the 3D model draws this list and the furniture editor changes it.
// An item is {id, type, x, z, r, w, d}: centre measured from the room's corner, r in degrees, w×d before turning.
// At r=0 the item's back is toward the back wall and it faces the windows.

import { areaOf, cellsOf } from "./layout.js";

export const T = 0.06; // wall thickness per room side

const F = (name, w, d, extra = {}) => ({ name, w, d, ...extra });
export const FURNITURE = {
  sofa: F("Sofa", 2.2, 0.94),
  armchair: F("Armchair", 0.82, 0.86),
  coffeeTable: F("Coffee table", 1, 0.55),
  tvUnit: F("TV and unit", 1.6, 0.42),
  bookshelf: F("Bookshelf", 0.9, 0.34),
  floorLamp: F("Floor lamp", 0.36, 0.36),
  plant: F("Plant", 0.5, 0.5),
  rug: F("Rug", 2.4, 1.7, { flat: true }),
  desk: F("Desk and chair", 1.2, 1.1),
  diningSmall: F("Small dining table", 1.46, 0.8),
  dining: F("Table for four", 1.3, 1.6),
  bedDouble: F("Double bed", 1.74, 2.16),
  bedSingle: F("Single bed", 1.06, 2.1),
  nightstand: F("Nightstand", 0.4, 0.38),
  wardrobe: F("Wardrobe", 1.35, 0.6),
  dresser: F("Chest of drawers", 1, 0.46),
  hallBench: F("Bench and coat rail", 0.85, 0.38),
  kitchenRun: F("Kitchen units and appliances", 3, 0.66, { plumbed: true }),
  toilet: F("WC", 0.42, 0.7, { plumbed: true }),
  basin: F("Basin and mirror", 0.66, 0.48, { plumbed: true }),
  shower: F("Shower or bath", 0.88, 0.88, { plumbed: true }),
  handBasin: F("Small hand basin and mirror", 0.44, 0.28, { plumbed: true }),
  utilityRun: F("Utility cabinets and sink", 1.5, 0.6, { plumbed: true }),
  clothesRail: F("Wardrobe rails and shelves", 1.5, 0.5),
  shelving: F("Storage shelves", 1, 0.4),
  washer: F("Laundry machines", 0.62, 0.6, { plumbed: true }),
  saunaBenches: F("Sauna benches", 1.5, 1.02),
  heater: F("Sauna stove", 0.48, 0.44),
  patio: F("Balcony table and chair", 1.3, 0.7),
};

export const ADDABLE = {
  living: ["sofa", "armchair", "coffeeTable", "tvUnit", "bookshelf", "floorLamp", "plant", "rug", "dining", "desk", "dresser"],
  bedroom: ["bedDouble", "bedSingle", "nightstand", "wardrobe", "dresser", "desk", "bookshelf", "armchair", "floorLamp", "plant", "rug"],
  kitchen: ["diningSmall", "dining", "plant", "bookshelf"],
  hall: ["hallBench", "wardrobe", "dresser", "plant", "rug"],
  dining: ["dining", "diningSmall", "dresser", "bookshelf", "plant", "rug", "floorLamp"],
  study: ["desk", "bookshelf", "armchair", "sofa", "bedSingle", "dresser", "floorLamp", "plant", "rug"],
  bathroom: ["washer", "dresser", "plant"],
  wc: ["handBasin", "plant"],
  utility: ["washer", "utilityRun", "shelving", "clothesRail"],
  closet: ["clothesRail", "shelving", "dresser"],
  storage: ["shelving", "clothesRail", "washer", "dresser"],
  sauna: [],
  balcony: ["patio", "plant", "armchair"],
};

const SIDES = ["back", "left", "right", "front"];
const OPPOSITE = { back: "front", front: "back", left: "right", right: "left" };
const TURN = { back: 0, left: 90, front: 180, right: 270 };
const alongX = (side) => side === "back" || side === "front";

/** The space an item takes on the floor, allowing for its rotation. */
export function footprint(item) {
  const a = (item.r * Math.PI) / 180;
  const w = Math.abs(Math.cos(a)) * item.w + Math.abs(Math.sin(a)) * item.d;
  const d = Math.abs(Math.sin(a)) * item.w + Math.abs(Math.cos(a)) * item.d;
  return { x0: item.x - w / 2, x1: item.x + w / 2, z0: item.z - d / 2, z1: item.z + d / 2, w, d };
}

const hits = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.015 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 0.015;

/** Keep an item inside the room's walls. In an L-shaped room it goes to the nearest part it fits in. */
export function keepInside(room, item) {
  const f = footprint(item);
  const clamp = (v, half, size) => (2 * half > size - 2 * T ? size / 2 : Math.max(T + half, Math.min(size - T - half, v)));
  let best = null;
  for (const cell of cellsOf(room)) {
    const dx = cell.x - room.x, dz = cell.z - room.z;
    const x = dx + clamp(item.x - dx, f.w / 2, cell.w), z = dz + clamp(item.z - dz, f.d / 2, cell.d);
    const fits = f.w <= cell.w - 2 * T + 0.01 && f.d <= cell.d - 2 * T + 0.01;
    const far = Math.hypot(x - item.x, z - item.z) + (fits || cell === room ? 0 : 100);
    if (!best || far < best.far) best = { far, x, z };
  }
  return { ...item, x: best.x, z: best.z };
}

/** Longest stretch of a wall without a door, measured from the room's corner. */
export function freeSpan(room, side) {
  const end = alongX(side) ? room.w : room.d, origin = alongX(side) ? room.x : room.z;
  const holes = room.doors.filter((d) => d.side === side).map((d) => [d.at - origin - d.width / 2 - 0.08, d.at - origin + d.width / 2 + 0.08]).sort((a, b) => a[0] - b[0]);
  let best = { from: 0, to: 0 }, cursor = 0;
  for (const [a, b] of [...holes, [end, end]]) {
    if (a - cursor > best.to - best.from) best = { from: cursor, to: Math.min(a, end) };
    cursor = Math.max(cursor, b);
  }
  return { side, ...best, len: best.to - best.from, mid: (best.from + best.to) / 2 };
}

/** Position for something whose back is against a wall. */
export function against(room, side, along, d) {
  if (side === "back") return { x: along, z: T + d / 2, r: 0 };
  if (side === "front") return { x: along, z: room.d - T - d / 2, r: 180 };
  if (side === "left") return { x: T + d / 2, z: along, r: 90 };
  return { x: room.w - T - d / 2, z: along, r: 270 };
}

const ahead = (item, distance) => {
  const a = (item.r * Math.PI) / 180;
  return { x: item.x + Math.sin(a) * distance, z: item.z + Math.cos(a) * distance, r: item.r };
};

// Doors of very small rooms open outwards, so things may stand closer to them.
const TIGHT = new Set(["wc", "closet", "storage"]);

function planner(room) {
  const taken = room.doors.map((door) => {
    const half = door.width / 2 - 0.04, deep = door.joint ? 0 : door.open ? 0.3 : TIGHT.has(room.type) ? 0.14 : 0.55;
    const at = door.at - (alongX(door.side) ? room.x : room.z);
    if (door.side === "back") return { x0: at - half, x1: at + half, z0: 0, z1: deep };
    if (door.side === "front") return { x0: at - half, x1: at + half, z0: room.d - deep, z1: room.d };
    if (door.side === "left") return { x0: 0, x1: deep, z0: at - half, z1: at + half };
    return { x0: room.w - deep, x1: room.w, z0: at - half, z1: at + half };
  });
  const items = [];
  return {
    items,
    /** Add the item if it fits inside the room without hitting anything. */
    put(type, position, size = {}, { force = false } = {}) {
      const def = FURNITURE[type];
      const item = { id: `${type}-${items.filter((i) => i.type === type).length}`, type, w: def.w, d: def.d, ...size, ...position };
      const f = footprint(item);
      if (!force) {
        if (f.x0 < T - 0.03 || f.z0 < T - 0.03 || f.x1 > room.w - T + 0.03 || f.z1 > room.d - T + 0.03) return null;
        if (!def.flat && taken.some((t) => hits(t, f))) return null;
      }
      if (!def.flat) taken.push(f);
      items.push(item);
      return item;
    },
  };
}

const windowOn = (room, side) => room.windows.some((w) => w.side === side);

/** Walls from best to worst for putting something long against. */
const rankWalls = (room, windowPenalty) =>
  SIDES.map((side) => freeSpan(room, side)).sort(
    (a, b) => b.len - (windowOn(room, b.side) ? windowPenalty : 0) - (b.side === "front" ? 0.1 : 0) - (a.len - (windowOn(room, a.side) ? windowPenalty : 0) - (a.side === "front" ? 0.1 : 0)),
  );

function living(room, plan) {
  const wall = rankWalls(room, 1.8)[0];
  const across = alongX(wall.side) ? room.d : room.w;
  const length = Math.max(1.5, Math.min(2.3, wall.len - 0.25));
  const sofa = plan.put("sofa", against(room, wall.side, wall.mid, 0.94), { w: length });
  if (sofa) {
    plan.put("rug", ahead(sofa, 0.93), { w: length + 0.45, d: Math.max(1, Math.min(1.75, across - 1.1)) });
    plan.put("coffeeTable", ahead(sofa, 1.08));
    const along = alongX(wall.side) ? sofa.x : sofa.z;
    plan.put("floorLamp", against(room, wall.side, along + length / 2 + 0.24, 0.36)) || plan.put("floorLamp", against(room, wall.side, along - length / 2 - 0.24, 0.36));
  }
  const tv = freeSpan(room, OPPOSITE[wall.side]);
  if (tv.len > 1.2 && across > 2.9) plan.put("tvUnit", against(room, tv.side, tv.mid, 0.42), { w: Math.min(1.7, tv.len - 0.2) });
  if (room.w * room.d >= 24)
    for (const [x, z] of [[room.w - 1.1, room.d / 2], [1.1, room.d / 2], [room.w - 1.1, 1.1]]) if (plan.put("dining", { x, z, r: 0 })) break;
  if (room.w * room.d >= 17 && sofa)
    for (const turn of [1, -1]) {
      const seat = ahead(sofa, 1.08);
      const a = (sofa.r * Math.PI) / 180, reach = turn * (length / 2 + 0.25);
      if (plan.put("armchair", { x: seat.x + Math.cos(a) * reach, z: seat.z - Math.sin(a) * reach, r: (sofa.r - turn * 90 + 360) % 360 })) break;
    }
  for (const x of [room.w - 0.34, 0.34]) if (plan.put("plant", { x, z: room.d - 0.42, r: 0 })) break;
}

function bedroom(room, plan) {
  let head = null;
  for (const wall of rankWalls(room, 0.5)) {
    const across = alongX(wall.side) ? room.d : room.w;
    const type = wall.len >= 1.7 && room.w * room.d >= 7.5 ? "bedDouble" : "bedSingle";
    const w = Math.max(0.95, Math.min(FURNITURE[type].w, wall.len - 0.1));
    const d = Math.max(1.85, Math.min(FURNITURE[type].d, across - 0.3));
    const bed = plan.put(type, against(room, wall.side, wall.mid, d), { w, d });
    if (bed) {
      head = { wall, bed };
      break;
    }
  }
  if (head) {
    const along = alongX(head.wall.side) ? head.bed.x : head.bed.z;
    for (const e of [1, -1]) plan.put("nightstand", against(room, head.wall.side, along + e * (head.bed.w / 2 + 0.22), 0.38));
  }
  wardrobe: for (const wall of rankWalls(room, 0.8)) {
    if (head && wall.side === head.wall.side) continue;
    for (const w of [1.35, 0.9]) {
      if (w > wall.len) continue;
      for (const along of [wall.to - w / 2 - T, wall.from + w / 2 + T]) if (plan.put("wardrobe", against(room, wall.side, along, 0.6), { w })) break wardrobe;
    }
  }
  if (room.w * room.d >= 11)
    desk: for (const wall of rankWalls(room, -0.3)) {
      for (const along of [wall.from + 0.68, wall.to - 0.68]) if (plan.put("desk", against(room, wall.side, along, 1.1))) break desk;
    }
}

function kitchen(room, plan) {
  const wall = rankWalls(room, 1)[0];
  const length = Math.max(1.2, Math.min(3.6, wall.len - 0.1));
  plan.put("kitchenRun", against(room, wall.side, wall.from + T + length / 2, 0.66), { w: length }, { force: true });
  const spots = [
    { x: room.w - 0.8, z: room.d - 0.5, r: 0 }, { x: room.w / 2, z: room.d - 0.5, r: 0 }, { x: 0.8, z: room.d - 0.5, r: 0 },
    { x: room.w - 0.5, z: room.d / 2, r: 90 }, { x: 0.5, z: room.d - 0.85, r: 90 },
  ];
  for (const spot of spots) if (plan.put("diningSmall", spot)) break;
}

function bathroom(room, plan) {
  const walls = rankWalls(room, 0.4);
  const put = (type, options) => options.some(([side, along]) => plan.put(type, against(room, side, along, FURNITURE[type].d)));
  put("toilet", walls.flatMap((w) => [[w.side, w.from + 0.34], [w.side, w.to - 0.34]]));
  put("basin", walls.flatMap((w) => [[w.side, Math.min(w.from + 1.05, w.to - 0.36)], [w.side, w.to - 0.36], [w.side, w.from + 0.36]]));
  // A shower in a free corner; smaller if the room is tight.
  shower: for (const size of [0.88, 0.78, 0.7])
    for (const [x, z, r] of [[T + size / 2, room.d - T - size / 2, 90], [room.w - T - size / 2, room.d - T - size / 2, 270], [room.w - T - size / 2, T + size / 2, 270], [T + size / 2, T + size / 2, 90]])
      if (plan.put("shower", { x, z, r }, { w: size, d: size })) break shower;
  if (room.laundry) putWasher(room, put);
}

function putWasher(room, put) {
  put("washer", ["front", "right", "left", "back"].flatMap((side) => {
    const s = freeSpan(room, side);
    return [[side, s.to - 0.36], [side, s.from + 0.36], [side, s.mid]];
  }));
}

function sauna(room, plan) {
  const door = room.doors[0]?.side || "front";
  const side = OPPOSITE[door];
  const length = alongX(side) ? room.w : room.d;
  plan.put("saunaBenches", against(room, side, length / 2, 1.02), { w: length - 2 * T - 0.02 }, { force: true });
  const along = alongX(door) ? room.w : room.d;
  for (const at of [along - 0.32, 0.32]) if (plan.put("heater", against(room, door, at, 0.44))) break;
}

function hall(room, plan) {
  for (const wall of rankWalls(room, 0)) {
    const w = Math.min(0.85, wall.len - 0.08);
    if (w < 0.45) continue;
    if ([wall.to - w / 2 - T, wall.from + w / 2 + T].some((along) => plan.put("hallBench", against(room, wall.side, along, 0.38), { w }))) break;
  }
}

function balcony(room, plan) {
  plan.put("patio", { x: Math.max(0.75, room.w - 0.9), z: room.d / 2 + 0.05, r: 0 });
  plan.put("plant", { x: 0.34, z: room.d - 0.4, r: 0 });
}

function wc(room, plan) {
  const walls = rankWalls(room, 0.4);
  const put = (type, options) => options.some(([side, along]) => plan.put(type, against(room, side, along, FURNITURE[type].d)));
  // The seat faces along the room, and the basin stands between it and the door.
  const ends = [...walls].sort((a, b) => a.len - b.len);
  put("toilet", [...ends, ...walls].flatMap((w) => [[w.side, w.mid], [w.side, w.from + 0.34], [w.side, w.to - 0.34]]));
  const steps = [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.45, -0.45, 0.6, -0.6];
  // A very small WC gets a very small basin.
  for (const w of [0.44, 0.34]) if (walls.some((wall) => steps.some((s) => Math.abs(s) < wall.len / 2 - 0.15 && plan.put("handBasin", against(room, wall.side, wall.mid + s, FURNITURE.handBasin.d), { w })))) break;
}

function utility(room, plan) {
  const walls = rankWalls(room, 0.6);
  const put = (type, options) => options.some(([side, along]) => plan.put(type, against(room, side, along, FURNITURE[type].d)));
  const washer = (w) => put("washer", [[w.side, w.to - 0.38], [w.side, w.from + 0.38]]);
  // The longest run of cabinets that fits, leaving room for the washing machine beside it.
  cabinets: for (const w of [2.4, 2.1, 1.8, 1.5, 1.2, 1, 0.8])
    for (const wall of walls) {
      if (w > wall.len - 2 * T - (room.laundry && w > 1 ? 0.66 : 0)) continue;
      for (const along of [wall.from + T + w / 2, wall.to - T - w / 2, wall.mid]) if (plan.put("utilityRun", against(room, wall.side, along, 0.6), { w })) break cabinets;
    }
  if (room.laundry) walls.some(washer);
}

function closet(room, plan) {
  const walls = rankWalls(room, 0.5), deep = Math.min(0.5, (Math.min(room.w, room.d) - 2 * T) * 0.55);
  let placed = 0;
  for (const wall of walls) {
    const w = Math.min(2.6, wall.len - 0.14);
    if (w >= 0.6 && placed < 2 && plan.put("clothesRail", against(room, wall.side, wall.mid, deep), { w, d: deep })) placed++;
  }
}

function storage(room, plan) {
  let placed = 0;
  for (const wall of rankWalls(room, 0.5)) {
    const w = Math.min(2, wall.len - 0.14);
    if (w >= 0.5 && placed < 2 && plan.put("shelving", against(room, wall.side, wall.mid, 0.4), { w })) placed++;
  }
}

function dining(room, plan) {
  const middle = { x: room.w / 2, z: room.d / 2, r: 0 };
  if (!(Math.min(room.w, room.d) >= 2.2 && plan.put("dining", middle))) for (const r of [0, 90]) if (plan.put("diningSmall", { ...middle, r })) break;
  for (const wall of rankWalls(room, 1)) if (plan.put("dresser", against(room, wall.side, wall.mid, 0.46))) break;
  for (const [x, z] of [[0.36, room.d - 0.36], [room.w - 0.36, room.d - 0.36]]) if (plan.put("plant", { x, z, r: 0 })) break;
}

function study(room, plan) {
  desk: for (const wall of rankWalls(room, -0.3)) for (const along of [wall.mid, wall.from + 0.68, wall.to - 0.68]) if (plan.put("desk", against(room, wall.side, along, 1.1))) break desk;
  shelf: for (const wall of rankWalls(room, 1)) for (const along of [wall.from + 0.52, wall.to - 0.52]) if (plan.put("bookshelf", against(room, wall.side, along, 0.34))) break shelf;
  if (areaOf(room) >= 6) for (const [x, z, r] of [[room.w - 0.6, room.d - 0.6, 225], [0.6, room.d - 0.6, 135], [room.w - 0.6, 0.6, 315], [0.6, 0.6, 45]]) if (plan.put("armchair", { x, z, r })) break;
  for (const [x, z] of [[0.34, room.d - 0.34], [room.w - 0.34, room.d - 0.34]]) if (plan.put("plant", { x, z, r: 0 })) break;
}

const ROOMS = { wc, utility, closet, storage, dining, study, living, bedroom, kitchen, bathroom, sauna, hall, balcony };

export function arrange(room) {
  const plan = planner(room);
  ROOMS[room.type]?.(room, plan);
  return plan.items;
}

/** The furniture to show in a room: your own arrangement if you made one, else the automatic one. */
export function furnitureFor(project, room, own = true) {
  const saved = own && project.furniture?.[room.id];
  return saved ? saved.filter((i) => FURNITURE[i.type]).map((i) => keepInside(room, i)) : arrange(room);
}
