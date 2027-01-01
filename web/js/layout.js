// Turns "2h+k, 48.5 m²" into a floor plan: rooms as rectangles with doors and windows.
// x runs left→right, z runs from the back wall (z=0) to the window facade (z=depth). Metres.
export const WALL_H = 2.6;

const NAMES = { living: "Living room", bedroom: "Bedroom", kitchen: "Kitchen", bathroom: "Bathroom", sauna: "Sauna", hall: "Hallway", balcony: "Balcony" };

/** Parse Finnish layout notation: 1h+kk, 2h+k, 3h+k+s, 4h+kt+s … */
export function parseLayout(text) {
  const t = String(text || "").toLowerCase().replace(/\s/g, "");
  const m = t.match(/^(\d)h/);
  const rooms = Math.min(6, Math.max(1, m ? Number(m[1]) : 2));
  const parts = t.split("+").slice(1);
  return { bedrooms: rooms - 1, kitchenette: parts.includes("kk") || parts.includes("kt"), sauna: parts.includes("s") };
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

  return { rooms, width, depth: backDepth + frontDepth };
}

/** Floor, wall (net of openings) and perimeter measurements used for quantities. */
export function roomMetrics(room) {
  const floor = room.w * room.d;
  const openings =
    room.doors.reduce((s, d) => s + d.width * 2.1, 0) + room.windows.reduce((s, w) => s + w.width * 1.2, 0);
  const wall = Math.max(0, 2 * (room.w + room.d) * WALL_H - openings);
  return { floor, wall };
}
