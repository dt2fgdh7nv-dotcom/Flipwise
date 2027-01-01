// Turns "2h+k, 48.5 m²" into a floor plan: rooms as rectangles with doors and windows.
// x runs left→right, z runs from the back wall (z=0) to the window facade (z=depth). Metres.
// A room can have extra parts, which makes it L-shaped. plan.rooms lists rooms; plan.cells lists every rectangle.
export const WALL_H = 2.6;

export const NAMES = {
  living: "Living room", bedroom: "Bedroom", kitchen: "Kitchen", dining: "Dining room", study: "Study", hall: "Hallway",
  bathroom: "Bathroom", wc: "WC", utility: "Utility room", sauna: "Sauna", closet: "Walk-in closet", storage: "Storage", balcony: "Balcony",
};
/** Rooms with water on the floor or in the walls: changing them needs the housing company. */
export const WET = ["bathroom", "wc", "utility", "sauna"];

/** Parse Finnish layout notation: 1h+kk, 2h+k, 3h+k+s, 4h+k+khh+wc+vh+s … (khh utility room, vh walk-in closet) */
export function parseLayout(text) {
  const t = String(text || "").toLowerCase().replace(/\s/g, "");
  const m = t.match(/^(\d)h/);
  const rooms = Math.min(6, Math.max(1, m ? Number(m[1]) : 2));
  const parts = t.split("+").slice(1);
  return { bedrooms: rooms - 1, kitchenette: parts.includes("kk") || parts.includes("kt"), sauna: parts.includes("s"), wc: parts.includes("wc"), utility: parts.includes("khh"), closet: parts.includes("vh") };
}

function strip(defs, x0, z0, width, depth) {
  const total = defs.reduce((s, d) => s + d.weight, 0);
  let x = x0;
  return defs.map((d) => {
    const w = (d.weight / total) * width;
    const room = { id: d.id, type: d.type, name: d.name, x, z: z0, w, d: depth, doors: [], windows: [] };
    x += w;
    return room;
  });
}

const overlap = (a0, a1, b0, b1) => [Math.max(a0, b0), Math.min(a1, b1)];

/** Add a door on the wall two rooms share. Returns false when they don't share enough wall. */
function connect(a, b, width = 0.9, place = "middle") {
  const eps = 0.01;
  const pairs = [
    ["back", "front", Math.abs(a.z - (b.z + b.d)) < eps, "x"],
    ["front", "back", Math.abs(b.z - (a.z + a.d)) < eps, "x"],
    ["left", "right", Math.abs(a.x - (b.x + b.w)) < eps, "z"],
    ["right", "left", Math.abs(b.x - (a.x + a.w)) < eps, "z"],
  ];
  for (const [sideA, sideB, touching, axis] of pairs) {
    if (!touching) continue;
    const [lo, hi] = axis === "x" ? overlap(a.x, a.x + a.w, b.x, b.x + b.w) : overlap(a.z, a.z + a.d, b.z, b.z + b.d);
    const len = hi - lo;
    if (len < 0.85) continue;
    const size = Math.min(width, len - 0.15);
    const at = place === "front" ? hi - size / 2 - 0.08 : (lo + hi) / 2;
    a.doors.push({ side: sideA, at, width: size, to: b.id });
    b.doors.push({ side: sideB, at, width: size, to: a.id, noLeaf: true });
    return true;
  }
  return false;
}

export function generateLayout({ area, layout, sauna, balcony }) {
  const spec = parseLayout(layout);
  const hasSauna = sauna || spec.sauna;
  if (spec.wc || spec.utility || spec.closet) {
    const plan = largerLayout({ area, spec, hasSauna, balcony });
    const fits = !unreachable(plan).rooms.length && plan.cells.every((r) => r.outdoor || Math.min(r.w, r.d) >= 0.8);
    // A very small home can't hold them all: leave out what matters least.
    const spare = { closet: "+vh", utility: "+khh", wc: "+wc" }[["closet", "utility", "wc"].find((key) => spec[key])];
    return fits ? plan : generateLayout({ area, layout: layout.toLowerCase().replace(/\s/g, "").replaceAll(spare, ""), sauna, balcony });
  }
  const living = { id: "living", type: "living", name: NAMES.living, weight: spec.bedrooms ? 20 : 22 };
  const bedrooms = Array.from({ length: spec.bedrooms }, (_, i) => ({
    id: `bedroom${i + 1}`,
    type: "bedroom",
    name: spec.bedrooms > 1 ? `${NAMES.bedroom} ${i + 1}` : NAMES.bedroom,
    weight: i === 0 ? 12 : 10.5,
  }));
  const back = [
    ...(hasSauna ? [{ id: "sauna", type: "sauna", name: NAMES.sauna, weight: 3 }] : []),
    { id: "bathroom", type: "bathroom", name: NAMES.bathroom, weight: 4.6 },
    { id: "hall", type: "hall", name: NAMES.hall, weight: 6 },
    { id: "kitchen", type: "kitchen", name: spec.kitchenette ? "Kitchenette" : NAMES.kitchen, weight: spec.kitchenette ? 5.5 : 8.5 },
  ];
  const total = (list) => list.reduce((s, r) => s + r.weight, 0);
  const frontWeight = total([living, ...bedrooms]);

  const aspect = bedrooms.length > 1 ? 1.6 : 1.35;
  const width = Math.sqrt(area * aspect);
  const backDepth = Math.min(3, Math.max(1.9, (area / width) * 0.36));
  const frontDepth = area / width - backDepth;

  // Put the living room where it faces the hallway the most, so its door opens into the hall.
  const backRooms = strip(back, 0, 0, width, backDepth);
  const hall = backRooms.find((r) => r.id === "hall");
  let front;
  let best = -1;
  for (let i = 0; i <= bedrooms.length; i++) {
    const order = [...bedrooms.slice(0, i), living, ...bedrooms.slice(i)];
    const x = (order.slice(0, i).reduce((s, r) => s + r.weight, 0) / frontWeight) * width;
    const [lo, hi] = overlap(x, x + (living.weight / frontWeight) * width, hall.x, hall.x + hall.w);
    if (hi - lo > best + 0.01) [front, best] = [order, hi - lo];
  }

  const rooms = [...backRooms, ...strip(front, 0, backDepth, width, frontDepth)];
  const byId = Object.fromEntries(rooms.map((r) => [r.id, r]));

  // Service strip: sauna → bathroom → hall ← kitchen
  if (hasSauna) connect(byId.sauna, byId.bathroom, 0.7);
  connect(byId.bathroom, byId.hall, 0.8);
  // Toward the window end, clear of the kitchen cabinets on the back wall.
  connect(byId.kitchen, byId.hall, 1.25, "front");
  byId.hall.doors.push({ side: "back", at: byId.hall.x + byId.hall.w / 2, width: 1.0, to: "entry" });

  // Facade rooms open into the hall, else into a room that already has a way out, else the kitchen.
  const reached = new Set();
  const pending = [byId.living, ...bedrooms.map((b) => byId[b.id])].filter((r) => {
    if (!connect(r, byId.hall)) return true;
    reached.add(r.id);
    return false;
  });
  let progress = true;
  while (pending.length && progress) {
    progress = false;
    for (const room of [...pending]) {
      const via = [byId.living, ...bedrooms.map((b) => byId[b.id])].find((n) => n !== room && reached.has(n.id) && connect(room, n));
      if (via || connect(room, byId.kitchen) || connect(room, byId.bathroom)) {
        reached.add(room.id);
        pending.splice(pending.indexOf(room), 1);
        progress = true;
      }
    }
  }

  for (const def of front) {
    const r = byId[def.id];
    if (balcony && def.id === "living") continue;
    r.windows.push({ side: "front", at: r.x + r.w / 2, width: Math.min(1.9, r.w * 0.6) });
  }
  const k = byId.kitchen;
  k.windows.push({ side: "right", at: k.z + k.d / 2, width: Math.min(1.1, k.d * 0.55) });

  if (balcony) {
    const l = byId.living;
    const w = Math.min(3.4, l.w * 0.85);
    const b = { id: "balcony", type: "balcony", name: NAMES.balcony, x: l.x + (l.w - w) / 2, z: backDepth + frontDepth, w, d: 1.4, doors: [], windows: [], outdoor: true };
    rooms.push(b);
    // Balcony door on the left, window beside it.
    l.doors.push({ side: "front", at: b.x + 0.55, width: 0.9, to: "balcony" });
    const win = Math.max(0.8, w - 1.4);
    l.windows.push({ side: "front", at: b.x + 1.2 + win / 2, width: win });
  }

  return finished({ rooms, cells: rooms, width, depth: backDepth + frontDepth, ox: 0, oz: 0 });
}

/** The laundry machines stand in the utility room, or else in the bathroom. */
function finished(plan) {
  const laundry = plan.rooms.find((r) => r.type === "utility") || plan.rooms.find((r) => r.type === "bathroom");
  if (laundry) laundry.laundry = true;
  return plan;
}

/** Homes with a separate WC, utility room or walk-in closet. Small wet rooms share a column beside the hallway. */
function largerLayout({ area, spec, hasSauna, balcony }) {
  const room = (type, weight, id = type, name = NAMES[type]) => ({ id, type, name, weight });
  const bedrooms = Array.from({ length: spec.bedrooms }, (_, i) => room("bedroom", i ? 10.5 : 12, `bedroom${i + 1}`, spec.bedrooms > 1 ? `${NAMES.bedroom} ${i + 1}` : NAMES.bedroom));
  const beside = [spec.utility ? room("utility", 3.6) : room("bathroom", 4.6), ...(spec.wc ? [room("wc", 1.7)] : [])];
  const back = [...(hasSauna ? [[room("sauna", 3)]] : []), ...(spec.utility ? [[room("bathroom", 4.6)]] : []), beside, [room("hall", 6)], [room("kitchen", spec.kitchenette ? 5.5 : 8.5, "kitchen", spec.kitchenette ? "Kitchenette" : NAMES.kitchen)]];
  const front = [[room("living", spec.bedrooms ? 20 : 22)], ...bedrooms.map((b) => [b])];
  const width = Math.sqrt(area * (bedrooms.length > 1 ? 1.6 : 1.35));
  const backDepth = Math.min(3.1, Math.max(spec.wc ? 2.5 : 2, (area / width) * 0.38));
  const rooms = [];
  const row = (columns, z0, depth) => {
    const total = columns.flat().reduce((s, r) => s + r.weight, 0);
    let x = 0;
    for (const column of columns) {
      const weight = column.reduce((s, r) => s + r.weight, 0), w = (weight / total) * width;
      const small = column.length > 1 ? Math.max(0.95, (column[1].weight / weight) * depth) : 0;
      const [main, extra] = column;
      rooms.push({ id: main.id, type: main.type, name: main.name, x, z: z0 + small, w, d: depth - small });
      if (extra) rooms.push({ id: extra.id, type: extra.type, name: extra.name, x, z: z0, w, d: small });
      x += w;
    }
  };
  row(back, 0, backDepth);
  const frontDepth = area / width - backDepth;
  row(front, backDepth, frontDepth);
  const find = (id) => rooms.find((r) => r.id === id), hall = find("hall"), living = find("living");
  // With several bedrooms the hallway turns into a corridor along their doors.
  if (bedrooms.length > 1 && hall.x + hall.w - living.w > 0.9) {
    rooms.push({ id: "hall~1", of: "hall", type: "hall", name: NAMES.hall, x: living.w, z: backDepth, w: width - living.w, d: 1.05 });
    for (const b of bedrooms) Object.assign(find(b.id), { z: backDepth + 1.05, d: frontDepth - 1.05 });
  }
  if (spec.closet) {
    const host = find("bedroom1") || living, w = Math.min(1.4, host.w * 0.45), d = Math.min(1.9, host.d * 0.55);
    rooms.push({ id: "closet", type: "closet", name: NAMES.closet, x: host.x + host.w - w, z: host.z, w, d });
    rooms.push({ id: `${host.id}~1`, of: host.id, type: host.type, name: host.name, x: host.x + host.w - w, z: host.z + d, w, d: host.d - d });
    host.w -= w;
  }
  if (balcony) {
    const l = living, w = Math.min(3.4, l.w * 0.85);
    rooms.push({ id: "balcony", type: "balcony", name: NAMES.balcony, x: l.x + (l.w - w) / 2, z: l.z + l.d, w, d: 1.4 });
  }
  return buildPlan({ rooms, entry: { room: "hall", side: "back", t: 0.5 } });
}

/* ------------------------------------------------------------ your own layouts
 * A "spec" is what the editor stores: room rectangles plus the choices made about doors and windows.
 *   { rooms: [{id,type,name,x,z,w,d,of?}], links: {"d:a:b": {type: "door"|"open"|"wall", t, width}},
 *     entry: {room, side, t} | null, windows: {roomId: [{side, t, width}]} }
 * "of" names the room that a rectangle is an extra part of. buildPlan turns it into the same shape generateLayout returns.
 */

const EPS = 0.02;
export const OPPOSITE = { back: "front", front: "back", left: "right", right: "left" };
const WINDOW_ROOMS = new Set(["living", "bedroom", "kitchen", "dining", "study"]);
export const linkKey = (a, b) => `d:${[a, b].sort().join(":")}`;

/** The line a wall runs along and the stretch of it that a room covers. */
export function wallLine(room, side) {
  if (side === "back") return { axis: "x", at: room.z, from: room.x, to: room.x + room.w };
  if (side === "front") return { axis: "x", at: room.z + room.d, from: room.x, to: room.x + room.w };
  if (side === "left") return { axis: "z", at: room.x, from: room.z, to: room.z + room.d };
  return { axis: "z", at: room.x + room.w, from: room.z, to: room.z + room.d };
}

export const rootOf = (cell) => cell.of || cell.id;
/** The rectangles that make up a room. */
export const cellsOf = (room) => [room, ...(room.parts || [])];
export const areaOf = (room) => cellsOf(room).reduce((sum, c) => sum + c.w * c.d, 0);

/** Stretches of one wall that are shared with other rooms. */
export function neighbours(room, side, rooms) {
  const line = wallLine(room, side);
  const out = [];
  for (const other of rooms) {
    if (other === room || other.id === room.id || other.outdoor || other.type === "balcony") continue;
    const l = wallLine(other, OPPOSITE[side]);
    if (Math.abs(l.at - line.at) > EPS) continue;
    const from = Math.max(line.from, l.from), to = Math.min(line.to, l.to);
    if (to - from > 0.05) out.push({ from, to, room: other });
  }
  return out.sort((a, b) => a.from - b.from);
}

/** Stretches of one wall that face outside. */
export function exteriorSpans(room, side, rooms) {
  const line = wallLine(room, side);
  const out = [];
  let cursor = line.from;
  for (const n of neighbours(room, side, rooms)) {
    if (n.from - cursor > 0.05) out.push([cursor, n.from]);
    cursor = Math.max(cursor, n.to);
  }
  if (line.to - cursor > 0.05) out.push([cursor, line.to]);
  return out;
}

/** Every pair of indoor rectangles that share at least `least` metres of wall. By default enough for a door. */
export function adjacencies(rooms, least = 0.75) {
  const out = [];
  for (const a of rooms) {
    if (a.type === "balcony") continue;
    for (const side of ["front", "right"])
      for (const n of neighbours(a, side, rooms)) if (n.to - n.from >= least) out.push({ a, b: n.room, side, from: n.from, to: n.to, key: linkKey(a.id, n.room.id) });
  }
  return out;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function addDoor(pair, choice) {
  const { a, b, side, from, to } = pair;
  const len = to - from;
  const open = choice.type === "open";
  const width = open ? len - 0.12 : Math.min(choice.width || 0.9, len - 0.15);
  const wanted = choice.place === "end" ? to - width / 2 - 0.08 : from + (choice.t ?? 0.5) * len;
  const at = open ? (from + to) / 2 : clamp(wanted, from + width / 2 + 0.04, to - width / 2 - 0.04);
  a.doors.push({ side, at, width, to: b.id, ...(open ? { open: true, noLeaf: true } : {}) });
  b.doors.push({ side: OPPOSITE[side], at, width, to: a.id, noLeaf: true, ...(open ? { open: true } : {}) });
}

const DOOR_FROM = { hall: 0, utility: 1, living: 2, dining: 2, kitchen: 3, study: 5, bedroom: 5, bathroom: 6, sauna: 7, wc: 8, closet: 9, storage: 9 };
const DOOR_WIDTH = [["sauna", 0.7], ["wc", 0.7], ["closet", 0.7], ["storage", 0.7], ["bathroom", 0.8], ["utility", 0.8]];

function connectRooms(rooms, links) {
  // No wall at all between the parts of one room.
  for (const { a, b, side, from, to } of adjacencies(rooms, 0.3)) {
    if (rootOf(a) !== rootOf(b)) continue;
    const joint = { at: (from + to) / 2, width: to - from, open: true, noLeaf: true, joint: true };
    a.doors.push({ ...joint, side, to: b.id });
    b.doors.push({ ...joint, side: OPPOSITE[side], to: a.id });
  }
  const pairs = adjacencies(rooms).filter((p) => rootOf(p.a) !== rootOf(p.b));
  for (const pair of pairs) if (links[pair.key] && links[pair.key].type !== "wall") addDoor(pair, links[pair.key]);

  const indoor = rooms.filter((r) => !r.outdoor);
  const root = indoor.find((r) => r.type === "hall") || indoor[0];
  const reached = new Set();
  const grow = (id) => {
    if (reached.has(id)) return;
    reached.add(id);
    for (const d of indoor.find((r) => r.id === id)?.doors || []) grow(d.to);
  };
  if (root) grow(root.id);
  // Give every room a way in, unless the user has said a wall stays solid.
  for (;;) {
    let best = null;
    for (const pair of pairs) {
      if (links[pair.key] || reached.has(pair.a.id) === reached.has(pair.b.id)) continue;
      const [from, into] = reached.has(pair.a.id) ? [pair.a, pair.b] : [pair.b, pair.a];
      let rank = DOOR_FROM[from.type] ?? 8;
      if (into.type === "sauna") rank = from.type === "bathroom" ? -1 : from.type === "utility" ? 0 : 9;
      if (into.type === "closet" && from.type === "bedroom") rank = -1;
      const length = pair.to - pair.from;
      if (!best || rank < best.rank || (rank === best.rank && length > best.length)) best = { pair, rank, length, into };
    }
    if (!best) break;
    const types = [best.pair.a.type, best.pair.b.type];
    const width = DOOR_WIDTH.find(([type]) => types.includes(type))?.[1] ?? (types.includes("kitchen") && types.includes("hall") ? 1.25 : 0.9);
    // A utility room keeps its walls free for cabinets when the door is at the end of its wall.
    addDoor(best.pair, { width, ...(types.includes("utility") ? { place: "end" } : {}) });
    grow(best.into.id);
  }
  return reached;
}

/** A window on one side, moved to the outside part of that wall. Null when the side has none. */
function windowOn(room, choice, rooms) {
  const line = wallLine(room, choice.side);
  const wanted = line.from + choice.t * (line.to - line.from);
  const spans = exteriorSpans(room, choice.side, rooms).filter(([a, b]) => b - a >= 0.6);
  if (!spans.length) return null;
  const distance = ([a, b]) => Math.max(0, a - wanted, wanted - b);
  const [a, b] = spans.sort((p, q) => distance(p) - distance(q))[0];
  const width = Math.min(choice.width, b - a - 0.1);
  return { side: choice.side, at: clamp(wanted, a + width / 2 + 0.04, b - width / 2 - 0.04), width };
}

function autoWindow(room, rooms) {
  const limit = room.type === "kitchen" ? 1.1 : 1.9;
  for (const side of ["front", "right", "left", "back"]) {
    const doors = room.doors.filter((d) => d.side === side);
    for (const [from, to] of exteriorSpans(room, side, rooms).sort((p, q) => q[1] - q[0] - (p[1] - p[0]))) {
      // Keep clear of a balcony door on the same wall.
      let [a, b] = [from, to];
      for (const d of doors) if (d.at - a < b - d.at) a = Math.max(a, d.at + d.width / 2 + 0.1);
      else b = Math.min(b, d.at - d.width / 2 - 0.1);
      if (b - a < 1) continue;
      return { side, at: (a + b) / 2, width: Math.min(limit, (b - a) * 0.6) };
    }
  }
  return null;
}

export function buildPlan(spec) {
  const indoorSpec = spec.rooms.filter((r) => r.type !== "balcony");
  const ox = Math.min(...indoorSpec.map((r) => r.x)), oz = Math.min(...indoorSpec.map((r) => r.z));
  const rooms = spec.rooms.map((r) => ({ ...r, x: r.x - ox, z: r.z - oz, doors: [], windows: [], ...(r.type === "balcony" ? { outdoor: true } : {}) }));
  for (const r of rooms) {
    const whole = r.of && rooms.find((o) => o.id === r.of);
    if (whole) (whole.parts ??= []).push(r);
    else delete r.of;
  }
  const indoor = rooms.filter((r) => !r.outdoor);
  connectRooms(rooms, spec.links || {});

  // Balcony doors go into whichever room the balcony touches.
  for (const balcony of rooms.filter((r) => r.outdoor)) {
    let best = null;
    for (const side of ["back", "front", "left", "right"]) {
      const line = wallLine(balcony, side);
      for (const room of indoor) {
        const other = wallLine(room, OPPOSITE[side]);
        const from = Math.max(line.from, other.from), to = Math.min(line.to, other.to);
        if (Math.abs(other.at - line.at) > EPS || to - from < 0.85) continue;
        const rank = (room.type === "living" ? 0 : 1) * 100 - (to - from);
        if (!best || rank < best.rank) best = { room, side: OPPOSITE[side], from, to, rank };
      }
    }
    if (!best) continue;
    const choice = spec.links?.[linkKey(balcony.id, best.room.id)] || {};
    if (choice.type === "wall") continue;
    const width = Math.min(choice.width || 0.9, best.to - best.from - 0.1);
    const wanted = choice.t === undefined ? best.from + 0.55 : best.from + choice.t * (best.to - best.from);
    best.room.doors.push({ side: best.side, at: clamp(wanted, best.from + width / 2 + 0.03, best.to - width / 2 - 0.03), width, to: balcony.id });
  }

  // Front door.
  const hall = indoor.find((r) => r.type === "hall") || indoor[0];
  const chosen = spec.entry && indoor.find((r) => r.id === spec.entry.room);
  const options = [
    ...(chosen ? [[chosen, spec.entry.side, spec.entry.t]] : []),
    ...[hall, ...indoor].flatMap((r) => ["back", "left", "right", "front"].map((side) => [r, side, 0.5])),
  ];
  for (const [room, side, t] of options) {
    const line = room && wallLine(room, side);
    const spans = room ? exteriorSpans(room, side, rooms).filter(([a, b]) => b - a >= 1.05) : [];
    if (!spans.length) continue;
    const wanted = line.from + (t ?? 0.5) * (line.to - line.from);
    const distance = ([a, b]) => Math.max(0, a - wanted, wanted - b);
    const [a, b] = spans.sort((p, q) => distance(p) - distance(q))[0];
    room.doors.push({ side, at: clamp(wanted, a + 0.52, b - 0.52), width: 1, to: "entry" });
    break;
  }

  for (const room of indoor) {
    const picked = spec.windows?.[room.id];
    if (!picked && (room.of || !WINDOW_ROOMS.has(room.type))) continue;
    let list = (picked || []).map((w) => windowOn(room, w, rooms)).filter(Boolean);
    if (!picked || (picked.length && !list.length)) list = [autoWindow(room, rooms)].filter(Boolean);
    room.windows.push(...list);
  }

  return finished({ rooms: rooms.filter((r) => !r.of), cells: rooms, width: Math.max(...indoor.map((r) => r.x + r.w)), depth: Math.max(...indoor.map((r) => r.z + r.d)), ox, oz });
}

/** Rooms you can't get to from the front door. */
export function unreachable(plan) {
  const indoor = plan.cells.filter((r) => !r.outdoor);
  const start = indoor.find((r) => r.doors.some((d) => d.to === "entry"));
  const seen = new Set();
  const visit = (id) => {
    const room = indoor.find((r) => r.id === id);
    if (!room || seen.has(id)) return;
    seen.add(id);
    room.doors.forEach((d) => visit(d.to));
  };
  if (start) visit(start.id);
  return { noEntry: !start, rooms: plan.rooms.filter((r) => !r.outdoor && !seen.has(r.id)) };
}

/** Write a generated plan down as an editable spec that rebuilds to the same doors and windows. */
export function toSpec(plan) {
  const rooms = plan.cells.map(({ id, type, name, x, z, w, d, of }) => ({ id, type, name, x: x + (plan.ox || 0), z: z + (plan.oz || 0), w, d, ...(of ? { of } : {}) }));
  const links = {}, windows = {};
  let entry = null;
  for (const room of plan.cells) {
    for (const door of room.doors) {
      if (door.joint) continue;
      const line = wallLine(room, door.side);
      if (door.to === "entry") {
        entry = { room: room.id, side: door.side, t: (door.at - line.from) / (line.to - line.from) };
        continue;
      }
      const other = plan.cells.find((r) => r.id === door.to);
      if (!other || (door.noLeaf && !door.open)) continue;
      const theirs = wallLine(other, OPPOSITE[door.side]);
      const from = Math.max(line.from, theirs.from), to = Math.min(line.to, theirs.to);
      links[linkKey(room.id, other.id)] = { type: door.open ? "open" : "door", t: (door.at - from) / (to - from), width: door.width };
    }
    if (room.windows.length || (!room.of && WINDOW_ROOMS.has(room.type)))
      windows[room.id] = room.windows.map((w) => {
        const line = wallLine(room, w.side);
        return { side: w.side, t: (w.at - line.from) / (line.to - line.from), width: w.width };
      });
  }
  return { rooms, links, entry, windows };
}

export const todayPlan = (project) => (project.plan ? buildPlan(project.plan) : generateLayout(project));
export const afterPlan = (project) => (project.planAfter ? buildPlan(project.planAfter) : todayPlan(project));
export const todaySpec = (project) => project.plan || toSpec(generateLayout(project));
export const afterSpec = (project) => project.planAfter || todaySpec(project);

/** Inner walls as straight segments, in the spec's own coordinates. */
function partitions(plan) {
  const out = [];
  for (const room of plan.cells) {
    if (room.outdoor) continue;
    for (const side of ["front", "right"]) {
      const line = wallLine(room, side);
      const [along, across] = line.axis === "x" ? [plan.ox || 0, plan.oz || 0] : [plan.oz || 0, plan.ox || 0];
      for (const n of neighbours(room, side, plan.cells)) {
        let pieces = [[n.from, n.to]];
        for (const d of room.doors) if (d.open && d.side === side && d.to === n.room.id) pieces = cut(pieces, [[d.at - d.width / 2, d.at + d.width / 2]]);
        for (const [from, to] of pieces) out.push({ axis: line.axis, at: line.at + across, from: from + along, to: to + along });
      }
    }
  }
  return out;
}

function cut(pieces, holes) {
  for (const [a, b] of holes) pieces = pieces.flatMap(([from, to]) => (b <= from || a >= to ? [[from, to]] : [[from, a], [b, to]].filter(([p, q]) => q - p > 0.08)));
  return pieces;
}

const lengthOnlyIn = (these, those) =>
  these.reduce((total, s) => {
    const holes = those.filter((o) => o.axis === s.axis && Math.abs(o.at - s.at) < 0.08).map((o) => [o.from, o.to]);
    return total + cut([[s.from, s.to]], holes).reduce((sum, [a, b]) => sum + b - a, 0);
  }, 0);

/** What building the new layout involves, compared with today's. */
export function layoutDiff(today, after) {
  const before = partitions(today), next = partitions(after);
  const rect = (plan, r) => [r.x + (plan.ox || 0), r.z + (plan.oz || 0), r.w, r.d];
  const moved = (r, limit) => {
    const old = today.rooms.find((o) => o.id === r.id && o.type === r.type);
    const [was, is] = [old && cellsOf(old), cellsOf(r)];
    return !old || was.length !== is.length || was.some((c, k) => rect(today, c).some((v, i) => Math.abs(v - rect(after, is[k])[i]) > limit));
  };
  return {
    removed: lengthOnlyIn(before, next),
    added: lengthOnlyIn(next, before),
    wet: after.rooms.filter((r) => WET.includes(r.type) && today.rooms.some((o) => o.id === r.id) && moved(r, 0.08)),
    newWet: after.rooms.filter((r) => WET.includes(r.type) && !today.rooms.some((o) => o.id === r.id && WET.includes(o.type))),
    kitchen: after.rooms.filter((r) => r.type === "kitchen" && moved(r, 0.5)),
  };
}

/** Floor, wall (net of openings) and perimeter measurements used for quantities. */
export function roomMetrics(room) {
  let wall = 0;
  for (const c of cellsOf(room)) {
    const openings = c.doors.reduce((s, d) => s + d.width * (d.joint ? WALL_H : 2.1), 0) + c.windows.reduce((s, w) => s + w.width * 1.2, 0);
    wall += Math.max(0, 2 * (c.w + c.d) * WALL_H - openings);
  }
  return { floor: areaOf(room), wall };
}
