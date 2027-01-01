// Editing a layout spec. Every function returns a new spec (or { spec, id }), or null when the change isn't possible.
import { NAMES, OPPOSITE, adjacencies, buildPlan, neighbours, rootOf, unreachable, wallLine } from "./layout.js";

export const MIN_SIDE = 0.9;
/** An extra part of a room may be narrower than a room of its own. */
const MIN_PART = 0.5;
const GRID = 0.05;
const SNAP = 0.18;

const snapGrid = (v) => Math.round(v / GRID) * GRID;
const tidy = (v) => Math.round(v * 1000) / 1000;
const outdoor = (r) => r.type === "balcony";
const area = (r) => r.w * r.d;
const sum = (list, of) => list.reduce((total, item) => total + of(item), 0);

export const overlaps = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.02 && Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z) > 0.02;
const clashes = (rooms) => rooms.some((a, i) => rooms.some((b, j) => j > i && overlaps(a, b)));

/** Metres of edge that two rectangles share. */
function touching(a, b) {
  const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), z = Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z);
  if (Math.abs(x) < 0.03) return Math.max(0, z);
  return Math.abs(z) < 0.03 ? Math.max(0, x) : 0;
}

/** The box the home must stay inside: used when redesigning, because outer walls can't move. */
export function footprint(spec) {
  const indoor = spec.rooms.filter((r) => !outdoor(r));
  const x = Math.min(...indoor.map((r) => r.x)), z = Math.min(...indoor.map((r) => r.z));
  return { x, z, w: Math.max(...indoor.map((r) => r.x + r.w)) - x, d: Math.max(...indoor.map((r) => r.z + r.d)) - z };
}

const inside = (r, box) => !box || outdoor(r) || (r.x >= box.x - 0.02 && r.z >= box.z - 0.02 && r.x + r.w <= box.x + box.w + 0.02 && r.z + r.d <= box.z + box.d + 0.02);

/** The rectangles of the same room that can be reached from `start` without leaving the room. */
function connected(start, cells) {
  const found = [start];
  for (const c of found) for (const other of cells) if (!found.includes(other) && touching(c, other) >= 0.3) found.push(other);
  return found;
}
const inOnePiece = (rooms) => rooms.every((r) => !r.of || connected(rooms.find((o) => o.id === r.of), rooms.filter((o) => rootOf(o) === r.of)).includes(r));

const valid = (rooms, box) =>
  !clashes(rooms) && inOnePiece(rooms) && rooms.every((r) => Math.min(r.w, r.d) >= (r.of ? MIN_PART : MIN_SIDE) - 1e-6 && inside(r, box));

/** Parts of one room that together make a rectangle become a single rectangle again. */
function merged(rooms) {
  const same = (a, b) => Math.abs(a - b) < 0.03;
  for (const a of rooms)
    for (const b of rooms) {
      if (a === b || b.id === rootOf(b) || rootOf(a) !== rootOf(b)) continue;
      const beside = same(a.z, b.z) && same(a.d, b.d) && (same(a.x + a.w, b.x) || same(b.x + b.w, a.x));
      const behind = same(a.x, b.x) && same(a.w, b.w) && (same(a.z + a.d, b.z) || same(b.z + b.d, a.z));
      if (!beside && !behind) continue;
      const x = Math.min(a.x, b.x), z = Math.min(a.z, b.z);
      const whole = { ...a, x, z, w: Math.max(a.x + a.w, b.x + b.w) - x, d: Math.max(a.z + a.d, b.z + b.d) - z };
      return merged(rooms.filter((r) => r !== b).map((r) => (r === a ? whole : r)));
    }
  return rooms;
}

const withRooms = (spec, rooms) => {
  const whole = merged(rooms);
  const next = { ...spec, rooms: whole.map((r) => ({ ...r, x: tidy(r.x), z: tidy(r.z), w: tidy(r.w), d: tidy(r.d) })) };
  return whole.length < rooms.length ? cleaned(next) : next;
};

/** Forget doors, windows and the front door of rectangles that are gone. */
function cleaned(spec) {
  const ids = new Set(spec.rooms.map((r) => r.id));
  const keep = (object, test) => Object.fromEntries(Object.entries(object || {}).filter(([key]) => test(key)));
  return {
    ...spec,
    links: keep(spec.links, (key) => key.split(":").slice(1).every((id) => ids.has(id))),
    windows: keep(spec.windows, (id) => ids.has(id)),
    entry: spec.entry && ids.has(spec.entry.room) ? spec.entry : null,
  };
}

/** Nearest wall line of another room, so edges click together. */
function magnet(value, lines, reach = SNAP) {
  let best = null;
  for (const line of lines) if (Math.abs(line - value) < reach && (best === null || Math.abs(line - value) < Math.abs(best - value))) best = line;
  return best;
}

const linesOf = (rooms, axis, box) => [...rooms.flatMap((r) => (axis === "x" ? [r.x, r.x + r.w] : [r.z, r.z + r.d])), ...(box ? (axis === "x" ? [box.x, box.x + box.w] : [box.z, box.z + box.d]) : [])];

/** Move a whole room, with its extra parts, by dragging one of its rectangles. Slides along obstacles instead of stopping dead. */
export function moveRoom(spec, id, x, z, box) {
  const room = spec.rooms.find((r) => r.id === id);
  if (!room) return null;
  const mine = (r) => rootOf(r) === rootOf(room);
  const others = spec.rooms.filter((r) => !mine(r));
  const snapped = (v, size, axis) => {
    const lines = linesOf(others, axis, box);
    const near = magnet(v, lines), far = magnet(v + size, lines);
    if (near !== null && (far === null || Math.abs(near - v) <= Math.abs(far - v - size))) return near;
    return far !== null ? far - size : snapGrid(v);
  };
  const nx = snapped(x, room.w, "x"), nz = snapped(z, room.d, "z");
  for (const [tx, tz] of [[nx, nz], [nx, room.z], [room.x, nz]]) {
    const rooms = spec.rooms.map((r) => (mine(r) ? { ...r, x: r.x + tx - room.x, z: r.z + tz - room.z } : r));
    if ((tx !== room.x || tz !== room.z) && valid(rooms, box)) return withRooms(spec, rooms);
  }
  return null;
}

/**
 * Move one wall of a room to a new position. Rooms that share that wall line move their edge with it,
 * so pushing a wall into a neighbour shrinks the neighbour instead of overlapping it.
 */
export function moveWall(spec, id, side, to, box) {
  const room = spec.rooms.find((r) => r.id === id);
  if (!room) return null;
  const line = wallLine(room, side);
  // Collect every edge on the same line that is connected to this one.
  const group = [{ id, side }];
  let lo = line.from, hi = line.to, grew = true;
  while (grew) {
    grew = false;
    for (const other of spec.rooms)
      for (const s of [side, OPPOSITE[side]]) {
        if (group.some((g) => g.id === other.id && g.side === s)) continue;
        const l = wallLine(other, s);
        if (Math.abs(l.at - line.at) > 0.03 || Math.min(l.to, hi) - Math.max(l.from, lo) < 0.05) continue;
        group.push({ id: other.id, side: s });
        [lo, hi, grew] = [Math.min(lo, l.from), Math.max(hi, l.to), true];
      }
  }
  const others = spec.rooms.filter((r) => !group.some((g) => g.id === r.id));
  const axis = line.axis === "x" ? "z" : "x";
  const target = magnet(to, linesOf(others, axis, box)) ?? snapGrid(to);
  if (Math.abs(target - line.at) < 0.001) return null;
  const rooms = spec.rooms.map((r) => {
    const mine = group.filter((g) => g.id === r.id);
    return mine.reduce((next, g) => {
      if (g.side === "left") return { ...next, x: target, w: next.x + next.w - target };
      if (g.side === "right") return { ...next, w: target - next.x };
      if (g.side === "back") return { ...next, z: target, d: next.z + next.d - target };
      return { ...next, d: target - next.z };
    }, r);
  });
  return valid(rooms, box) ? withRooms(spec, rooms) : null;
}

/** Type a size in: the right or front wall moves. */
export function resizeRoom(spec, id, axis, size, box) {
  const room = spec.rooms.find((r) => r.id === id);
  if (!room || !(size >= (room.of ? MIN_PART : MIN_SIDE))) return null;
  const end = axis === "w" ? room.x + size : room.z + size;
  return moveWall(spec, id, axis === "w" ? "right" : "front", end, box) || moveWall(spec, id, axis === "w" ? "left" : "back", axis === "w" ? room.x + room.w - size : room.z + room.d - size, box);
}

export function rotateRoom(spec, id, box) {
  const rooms = spec.rooms.map((r) => (r.id === id ? { ...r, w: r.d, d: r.w } : r));
  return valid(rooms, box) ? withRooms(spec, rooms) : null;
}

/* ------------------------------------------------------------ new rooms */

const SIZES = {
  living: [3.6, 3.4], bedroom: [2.8, 3], kitchen: [3, 2.2], dining: [2.8, 2.6], study: [2.2, 2.4], hall: [2.2, 1.8],
  bathroom: [2, 2], wc: [0.95, 1.5], utility: [1.8, 1.8], sauna: [1.6, 1.8], closet: [1.4, 1.8], storage: [1.2, 1.4], balcony: [2.8, 1.4],
};

const named = (spec, type) => {
  const count = spec.rooms.filter((r) => !r.of && r.type === type).length;
  return count ? `${NAMES[type]} ${count + 1}` : NAMES[type];
};
const newRoom = (spec, type, stamp) => ({ id: `${type}-${stamp.toString(36)}`, type, name: named(spec, type) });

/** What is left of `r` when `hole` is cut out: up to four rectangles, arranged so that the largest is as large as possible. */
function subtract(r, hole) {
  const x0 = Math.max(r.x, hole.x), x1 = Math.min(r.x + r.w, hole.x + hole.w), z0 = Math.max(r.z, hole.z), z1 = Math.min(r.z + r.d, hole.z + hole.d);
  const rect = (a, b, c, d) => ({ x: a, z: b, w: c - a, d: d - b });
  const R = r.x + r.w, F = r.z + r.d;
  const ways = [
    [rect(r.x, r.z, x0, F), rect(x1, r.z, R, F), rect(x0, r.z, x1, z0), rect(x0, z1, x1, F)],
    [rect(r.x, r.z, R, z0), rect(r.x, z1, R, F), rect(r.x, z0, x0, z1), rect(x1, z0, R, z1)],
  ].map((list) => list.filter((p) => p.w > 0.02 && p.d > 0.02).sort((a, b) => area(b) - area(a)));
  return ways.sort((a, b) => (b[0] ? area(b[0]) : 0) - (a[0] ? area(a[0]) : 0) || a.length - b.length)[0];
}

/**
 * Put a room where `rect` is and take the space from the rooms under it. They keep what is left, as an L-shape if need be;
 * a room that gets cut in two becomes two rooms. Strips too narrow to use are added to the new room.
 */
export function carve(spec, rect, room, box) {
  let hole = { x: rect.x, z: rect.z, w: rect.w, d: rect.d };
  if (box) {
    const x = Math.max(hole.x, box.x), z = Math.max(hole.z, box.z);
    hole = { x, z, w: Math.min(hole.x + hole.w, box.x + box.w) - x, d: Math.min(hole.z + hole.d, box.z + box.d) - z };
  }
  const under = () => spec.rooms.filter((r) => overlaps(r, hole));
  for (let n = 0; n < 6; n++) {
    const strip = under().flatMap((r) => subtract(r, hole)).find((p) => Math.min(p.w, p.d) < MIN_PART);
    if (!strip) break;
    const x = Math.min(hole.x, strip.x), z = Math.min(hole.z, strip.z);
    hole = { x, z, w: Math.max(hole.x + hole.w, strip.x + strip.w) - x, d: Math.max(hole.z + hole.d, strip.z + strip.d) - z };
  }
  if (Math.min(hole.w, hole.d) < (room.of ? MIN_PART : MIN_SIDE) - 1e-6 || under().some(outdoor)) return null;

  let count = 0;
  const part = (root) => `${root}~${room.id.split(/[-~]/).pop()}${count++ || ""}`;
  let rooms = spec.rooms.flatMap((r) => (overlaps(r, hole) ? subtract(r, hole).map((p, i) => ({ ...r, ...p, ...(i ? { id: part(rootOf(r)), of: rootOf(r) } : {}) })) : [r]));
  // Put each room back together: its id stays with its largest part, and a piece that got cut off becomes a room of its own.
  for (const root of new Set(under().map(rootOf))) {
    const cells = rooms.filter((r) => rootOf(r) === root);
    if (!cells.length) continue;
    const main = cells.find((c) => c.id === root) || cells.sort((a, b) => area(b) - area(a))[0];
    const rename = new Map();
    if (main.id !== root) rename.set(main, { ...main, id: root, of: undefined });
    let loose = cells.filter((c) => !connected(main, cells).includes(c));
    while (loose.length) {
      const first = loose.sort((a, b) => area(b) - area(a))[0], group = connected(first, loose);
      const id = part(root).replace("~", "-");
      for (const c of group) rename.set(c, c === first ? { ...c, id, of: undefined, name: named({ rooms: [...rooms, ...rename.values()] }, c.type) } : { ...c, of: id });
      loose = loose.filter((c) => !group.includes(c));
    }
    rooms = rooms.map((r) => rename.get(r) || r);
  }
  rooms = [...rooms, { ...room, ...hole }].map(({ of, ...r }) => (of ? { ...r, of } : r));
  return valid(rooms, box) ? cleaned(withRooms(spec, rooms)) : null;
}

/** Draw a room over the plan. With `into`, the rectangle is added to that room instead, which makes it L-shaped. */
export function drawRoom(spec, rect, type, box, { into = null, stamp = Date.now() } = {}) {
  const x0 = Math.min(rect.x, rect.x + rect.w), z0 = Math.min(rect.z, rect.z + rect.d);
  const snap = (v, axis) => magnet(v, linesOf(spec.rooms, axis, box), 0.22) ?? snapGrid(v);
  let [x, z, r, f] = [snap(x0, "x"), snap(z0, "z"), snap(x0 + Math.abs(rect.w), "x"), snap(z0 + Math.abs(rect.d), "z")];
  let next = { x, z, w: r - x, d: f - z };
  if (type === "balcony") {
    const room = { ...newRoom(spec, type, stamp), ...next };
    return Math.min(next.w, next.d) >= MIN_SIDE && !spec.rooms.some((o) => overlaps(o, room)) ? { spec: withRooms(spec, [...spec.rooms, room]), id: room.id } : null;
  }
  if (!into) {
    const room = newRoom(spec, type, stamp), done = carve(spec, next, room, box);
    return done && { spec: done, id: room.id };
  }
  const whole = spec.rooms.find((o) => o.id === into);
  for (const own of spec.rooms.filter((o) => rootOf(o) === into)) if (overlaps(own, next)) next = subtract(next, own)[0] || { ...next, w: 0 };
  const done = carve(spec, next, { id: `${into}~${stamp.toString(36)}`, of: into, type: whole.type, name: whole.name }, box);
  return done && { spec: done, id: into };
}

// Which rooms to take space from, best first, and which rooms the new one should open into.
const TAKE_FROM = {
  wc: ["bathroom", "hall", "utility", "storage", "closet", "bedroom", "living", "kitchen"], closet: ["bedroom", "hall", "living", "storage"],
  utility: ["bathroom", "hall", "kitchen", "storage", "bedroom", "living"], storage: ["hall", "closet", "utility", "bedroom", "living"],
  sauna: ["bathroom", "utility", "hall", "storage", "bedroom", "living"], bathroom: ["bedroom", "hall", "living", "utility", "kitchen"],
  hall: ["living", "kitchen", "bedroom"], kitchen: ["living", "dining", "bedroom"], dining: ["living", "kitchen"],
};
const OPENS_TO = { wc: ["hall", "utility", "living", "bathroom"], closet: ["bedroom", "hall"], sauna: ["bathroom", "utility"], utility: ["hall", "bathroom", "kitchen"], storage: ["hall", "utility", "kitchen"] };
// A room that gives up space has to stay at least this wide to be usable.
const KEEP = { living: 2.5, bedroom: 2.1, kitchen: 1.7, bathroom: 1.35, hall: 1.05, utility: 1.3, sauna: 1.3, study: 1.8, dining: 1.8 };

/** Find the best corner of an existing room to make a new one in. `hosts` limits which rooms may give up space. */
function carveSomewhere(spec, type, box, room, { hosts = null, sizes = null } = {}) {
  const [w, d] = SIZES[type];
  const shapes = sizes || [1, 0.88, 0.75].flatMap((k) => [[w, d], [d, w]].map((s) => s.map((v) => Math.max(type === "wc" ? 0.9 : 1.1, v * k))));
  const ranks = TAKE_FROM[type] || ["living", "bedroom", "hall", "kitchen"];
  // Rooms that open into the hallway now should still do so, and the front door should stay in its room.
  const now = buildPlan(spec), doorway = (plan) => rootOf(plan.cells.find((r) => r.doors.some((e) => e.to === "entry")) || {});
  const offHall = (plan) => new Set(plan.cells.filter((r) => r.type === "hall").flatMap((r) => r.doors.map((e) => rootOf(plan.cells.find((o) => o.id === e.to) || {}))));
  const entry = doorway(now), before = [...offHall(now)];
  let best = null;
  for (const host of spec.rooms) {
    if (outdoor(host) || (hosts ? !hosts.includes(rootOf(host)) : !ranks.includes(host.type))) continue;
    for (const [sw, sd] of shapes)
      for (const [x, z] of [[host.x, host.z], [host.x + host.w - sw, host.z], [host.x, host.z + host.d - sd], [host.x + host.w - sw, host.z + host.d - sd]]) {
        if (sw > host.w + 0.01 || sd > host.d + 0.01) continue;
        const next = carve(spec, { x, z, w: sw, d: sd }, room, box);
        if (!next) continue;
        const plan = buildPlan(next), reach = unreachable(plan);
        if (reach.noEntry || reach.rooms.length) continue;
        const left = next.rooms.find((r) => r.id === rootOf(host));
        if (!left) continue;
        const made = plan.cells.find((r) => r.id === room.id);
        const beyond = made.doors.map((door) => plan.cells.find((r) => r.id === door.to)?.type).filter(Boolean);
        const opens = Math.min(...beyond.map((t) => { const at = (OPENS_TO[type] || ["hall", "living"]).indexOf(t); return at < 0 ? 5 : at; }), 6);
        const narrow = Math.max(0, (KEEP[host.type] ?? 1) - Math.min(left.w, left.d));
        const after = offHall(plan), cutOff = before.filter((id) => !after.has(id)).length;
        const penalty = cutOff * 2.5 + (doorway(plan) === entry ? 0 : 15) + (hosts ? 0 : ranks.indexOf(host.type) * 0.7) + opens * 1.1 + narrow * 25 + (next.rooms.length - spec.rooms.length - 1) * 0.5
          + (area({ w: sw, d: sd }) / area(host)) * 4 + Math.abs(sw * sd - w * d) + beyond.length * 0.1;
        if (!best || penalty < best.penalty) best = { penalty, spec: next, id: room.id, from: host.name };
      }
  }
  return best && { spec: best.spec, id: best.id, from: best.from };
}

/**
 * Add a room. It goes into free space if there is any; otherwise it takes a corner of a room that can spare it.
 * `spare` is how many square metres the drawing may still grow by when there is no outer limit.
 */
export function addRoom(spec, type, box, { stamp = Date.now(), spare = Infinity } = {}) {
  const [w, d] = SIZES[type];
  const home = footprint(spec), room = newRoom(spec, type, stamp);
  const grows = !box && (type === "balcony" || spare >= w * d * 0.7);
  for (const shrink of [1, 0.75, 0.5]) {
    const size = { w: Math.max(MIN_SIDE, w * shrink), d: Math.max(MIN_SIDE, d * shrink) };
    const spots = [];
    for (let z = home.z; z <= home.z + home.d; z += 0.25) for (let x = home.x; x <= home.x + home.w; x += 0.25) spots.push([x, z]);
    const around = [[home.x + home.w, home.z], [home.x - size.w, home.z], [home.x, home.z + home.d], [home.x, home.z - size.d]];
    for (const [x, z] of type === "balcony" ? around.reverse() : grows ? [...spots, ...around] : spots) {
      const next = { ...room, ...size, x, z };
      if (inside(next, grows ? null : box || home) && !spec.rooms.some((r) => overlaps(r, next))) return { spec: withRooms(spec, [...spec.rooms, next]), id: room.id };
    }
    if (type === "balcony") return null;
  }
  return carveSomewhere(spec, type, box, room);
}

/** Put a wall through a room: `across` is "x" for side by side, "z" for front and back. The smaller side becomes the new room. */
export function splitRoom(spec, id, across, type, box, stamp = Date.now()) {
  const host = spec.rooms.filter((r) => rootOf(r) === id).sort((a, b) => area(b) - area(a))[0];
  if (!host || outdoor(host)) return null;
  const length = across === "x" ? host.w : host.d, other = across === "x" ? host.d : host.w;
  const wanted = Math.min(length / 2, Math.max(MIN_SIDE, (SIZES[type][0] * SIZES[type][1] * 1.15) / other));
  const sizes = [wanted, length / 2].filter((s) => s >= MIN_SIDE && length - s >= MIN_SIDE - 1e-6).map((s) => (across === "x" ? [s, host.d] : [host.w, s]));
  const room = newRoom(spec, type, stamp);
  const found = sizes.length ? carveSomewhere(spec, type, box, room, { hosts: [id], sizes }) : null;
  if (found) return found;
  // No split leaves every room with a way in, so make it anyway and let the notes say what is missing.
  for (const [w, d] of sizes) {
    const next = carve(spec, { x: host.x + host.w - w, z: host.z + host.d - d, w, d }, room, box);
    if (next) return { spec: next, id: room.id };
  }
  return null;
}

/** Remove a room. Its space goes to a neighbour, so that no hole is left. */
export function removeRoom(spec, id) {
  const gone = spec.rooms.filter((r) => rootOf(r) === id);
  let rooms = spec.rooms.filter((r) => rootOf(r) !== id);
  if (!rooms.some((r) => !outdoor(r))) return null;
  for (const [n, hole] of gone.filter((r) => !outdoor(r)).entries()) {
    const beside = ["back", "front", "left", "right"].flatMap((side) => neighbours(hole, side, rooms).map((b) => ({ ...b, side, length: b.to - b.from })));
    const same = (a, b) => Math.abs(a - b) < 0.03;
    // Best is a neighbour that stays rectangular; otherwise the one with the longest shared wall becomes L-shaped.
    const score = ({ room, side, length }) => {
      const mine = wallLine(hole, side), theirs = wallLine(room, OPPOSITE[side]);
      return length + (same(length, mine.to - mine.from) && same(length, theirs.to - theirs.from) ? 100 : 0);
    };
    const into = beside.sort((a, b) => score(b) - score(a))[0];
    if (!into || into.length < 0.3 || Math.min(hole.w, hole.d) < MIN_PART) continue;
    const { type, name } = into.room, root = rootOf(into.room);
    rooms = merged([...rooms, { id: `${root}~${id.replace(/[~:]/g, "")}${n}`, of: root, type, name, x: hole.x, z: hole.z, w: hole.w, d: hole.d }]);
  }
  return cleaned(withRooms(spec, rooms));
}

/**
 * Put a room somewhere else even if other rooms are in the way: they make space for it, and a neighbour gets the place
 * it leaves. Used when a room is dragged further than it can slide.
 */
export function relocate(spec, id, x, z, box) {
  const room = spec.rooms.find((r) => r.id === id);
  if (!room || outdoor(room) || spec.rooms.some((r) => r.of === id) || room.of) return null;
  const rest = removeRoom(spec, id);
  if (!rest) return null;
  const inner = box || footprint(spec), lines = { x: linesOf(rest.rooms, "x", inner), z: linesOf(rest.rooms, "z", inner) };
  const place = (v, size, axis, reach) => {
    const near = magnet(v, lines[axis], reach), far = magnet(v + size, lines[axis], reach);
    return near ?? (far !== null ? far - size : snapGrid(v));
  };
  const within = (v, size, from, length) => Math.max(from, Math.min(from + length - size, v));
  // If what is left beside it would be too narrow, look for a wall a little further away to put it against.
  for (const reach of [0.25, 0.7, 1.3]) {
    const spot = { x: within(place(x, room.w, "x", reach), room.w, inner.x, inner.w), z: within(place(z, room.d, "z", reach), room.d, inner.z, inner.d), w: room.w, d: room.d };
    const done = carve(rest, spot, room, inner);
    // No other room may disappear under it.
    if (done && rest.rooms.every((r) => r.of || done.rooms.some((o) => o.id === r.id))) return cleaned({ ...done, links: { ...spec.links }, windows: { ...spec.windows }, entry: spec.entry });
  }
  return null;
}

/** Make the whole drawing larger or smaller, so that the indoor area comes to `m2`. */
export function scaleTo(spec, m2) {
  const k = Math.sqrt(m2 / sum(spec.rooms.filter((r) => !outdoor(r)), area));
  const rooms = spec.rooms.map((r) => ({ ...r, x: r.x * k, z: r.z * k, w: r.w * k, d: r.d * k }));
  return valid(rooms, null) ? withRooms(spec, rooms) : null;
}

/** Take one extra part off an L-shaped room. */
export const removePart = (spec, id) => cleaned({ ...spec, rooms: spec.rooms.filter((r) => r.id !== id) });

/** A single hallway to start drawing around. */
export const blankSpec = (stamp = Date.now()) => ({ rooms: [{ id: `hall-${stamp.toString(36)}`, type: "hall", name: NAMES.hall, x: 0, z: 0, w: 2, d: 2 }], links: {}, windows: {}, entry: null });

export const setRoom = (spec, id, patch) => ({ ...spec, rooms: spec.rooms.map((r) => (rootOf(r) === id ? { ...r, ...patch } : r)) });
export const setLink = (spec, key, value) => ({ ...spec, links: { ...spec.links, [key]: value } });
export const setWindows = (spec, id, list) => ({ ...spec, windows: { ...spec.windows, [id]: list } });
export { adjacencies };
