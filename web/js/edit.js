// Editing a layout spec. Every function returns a new spec, or null when the change isn't possible.
import { NAMES, wallLine, OPPOSITE } from "./layout.js";

export const MIN_SIDE = 0.9;
const GRID = 0.05;
const SNAP = 0.18;

const snapGrid = (v) => Math.round(v / GRID) * GRID;
const tidy = (v) => Math.round(v * 1000) / 1000;

export const overlaps = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.02 && Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z) > 0.02;
const clashes = (rooms) => rooms.some((a, i) => rooms.some((b, j) => j > i && overlaps(a, b)));

/** The box the home must stay inside: used when redesigning, because outer walls can't move. */
export function footprint(spec) {
  const indoor = spec.rooms.filter((r) => r.type !== "balcony");
  const x = Math.min(...indoor.map((r) => r.x)), z = Math.min(...indoor.map((r) => r.z));
  return { x, z, w: Math.max(...indoor.map((r) => r.x + r.w)) - x, d: Math.max(...indoor.map((r) => r.z + r.d)) - z };
}

const inside = (r, box) => !box || r.type === "balcony" || (r.x >= box.x - 0.02 && r.z >= box.z - 0.02 && r.x + r.w <= box.x + box.w + 0.02 && r.z + r.d <= box.z + box.d + 0.02);

const valid = (rooms, box) => !clashes(rooms) && rooms.every((r) => r.w >= MIN_SIDE - 1e-6 && r.d >= MIN_SIDE - 1e-6 && inside(r, box));

const withRooms = (spec, rooms) => ({ ...spec, rooms: rooms.map((r) => ({ ...r, x: tidy(r.x), z: tidy(r.z), w: tidy(r.w), d: tidy(r.d) })) });

/** Nearest wall line of another room, so edges click together. */
function magnet(value, lines) {
  let best = null;
  for (const line of lines) if (Math.abs(line - value) < SNAP && (best === null || Math.abs(line - value) < Math.abs(best - value))) best = line;
  return best;
}

const linesOf = (rooms, axis, box) => [...rooms.flatMap((r) => (axis === "x" ? [r.x, r.x + r.w] : [r.z, r.z + r.d])), ...(box ? (axis === "x" ? [box.x, box.x + box.w] : [box.z, box.z + box.d]) : [])];

/** Move a whole room. Slides along obstacles instead of stopping dead. */
export function moveRoom(spec, id, x, z, box) {
  const room = spec.rooms.find((r) => r.id === id);
  if (!room) return null;
  const others = spec.rooms.filter((r) => r.id !== id);
  const snapped = (v, size, axis) => {
    const lines = linesOf(others, axis, box);
    const near = magnet(v, lines), far = magnet(v + size, lines);
    if (near !== null && (far === null || Math.abs(near - v) <= Math.abs(far - v - size))) return near;
    return far !== null ? far - size : snapGrid(v);
  };
  const nx = snapped(x, room.w, "x"), nz = snapped(z, room.d, "z");
  for (const [tx, tz] of [[nx, nz], [nx, room.z], [room.x, nz]]) {
    const rooms = spec.rooms.map((r) => (r.id === id ? { ...r, x: tx, z: tz } : r));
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
  if (!room || !(size >= MIN_SIDE)) return null;
  const end = axis === "w" ? room.x + size : room.z + size;
  return moveWall(spec, id, axis === "w" ? "right" : "front", end, box) || moveWall(spec, id, axis === "w" ? "left" : "back", axis === "w" ? room.x + room.w - size : room.z + room.d - size, box);
}

export function rotateRoom(spec, id, box) {
  const rooms = spec.rooms.map((r) => (r.id === id ? { ...r, w: r.d, d: r.w } : r));
  return valid(rooms, box) ? withRooms(spec, rooms) : null;
}

const SIZES = { living: [3.6, 3.4], bedroom: [2.8, 3], kitchen: [3, 2.2], bathroom: [2, 2], sauna: [1.6, 1.8], hall: [2.2, 1.8], balcony: [2.8, 1.4] };

/** Add a room in the first free spot, preferring one that touches the home. */
export function addRoom(spec, type, box, stamp = Date.now()) {
  const [w, d] = SIZES[type];
  const home = footprint(spec);
  const count = spec.rooms.filter((r) => r.type === type).length;
  const room = { id: `${type}-${stamp.toString(36)}`, type, name: count ? `${NAMES[type]} ${count + 1}` : NAMES[type], w, d };
  for (const shrink of [1, 0.75, 0.5]) {
    const size = { w: Math.max(MIN_SIDE, w * shrink), d: Math.max(MIN_SIDE, d * shrink) };
    const spots = box
      ? []
      : [[home.x + home.w, home.z], [home.x - size.w, home.z], [home.x, home.z + home.d], [home.x, home.z - size.d]];
    for (let z = home.z; z <= home.z + home.d; z += 0.25) for (let x = home.x; x <= home.x + home.w; x += 0.25) spots.push([x, z]);
    for (const [x, z] of spots) {
      const next = { ...room, ...size, x, z };
      if (inside(next, box) && !spec.rooms.some((r) => overlaps(r, next))) return { spec: withRooms(spec, [...spec.rooms, next]), id: room.id };
    }
  }
  return null;
}

export function removeRoom(spec, id) {
  if (spec.rooms.filter((r) => r.type !== "balcony" && r.id !== id).length < 1) return null;
  const windows = { ...spec.windows };
  delete windows[id];
  return {
    ...spec,
    rooms: spec.rooms.filter((r) => r.id !== id),
    links: Object.fromEntries(Object.entries(spec.links || {}).filter(([key]) => !key.split(":").includes(id))),
    windows,
    entry: spec.entry?.room === id ? null : spec.entry,
  };
}

export const setRoom = (spec, id, patch) => ({ ...spec, rooms: spec.rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
export const setLink = (spec, key, value) => ({ ...spec, links: { ...spec.links, [key]: value } });
export const setWindows = (spec, id, list) => ({ ...spec, windows: { ...spec.windows, [id]: list } });
