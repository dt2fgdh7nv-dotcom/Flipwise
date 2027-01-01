// Drag-and-drop floor plan: move and resize rooms, doors and windows, and place the furniture.
import { useEffect, useRef, useState } from "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js";
import { NAMES, adjacencies, afterSpec, areaOf, buildPlan, cellsOf, exteriorSpans, layoutDiff, linkKey, rootOf, todayPlan, todaySpec, unreachable, wallLine, OPPOSITE } from "../layout.js";
import { addRoom, blankSpec, drawRoom, footprint, moveRoom, moveWall, relocate, removePart, removeRoom, resizeRoom, rotateRoom, scaleTo, setLink, setRoom, setWindows, splitRoom } from "../edit.js";
import { ADDABLE, FURNITURE, arrange, furnitureFor, keepInside, footprint as itemBox, T } from "../arrange.js";
import { currentTier, packagesFor, setPackage } from "../engine.js";
import { setState, updateProject, useStore } from "../store.js";
import { lean } from "../device.js";
import { html, num, Segmented } from "../ui.js";

const SIDE_NAMES = { back: "Top", front: "Bottom", left: "Left", right: "Right" };
const FILL = {
  living: "#f3efe4", bedroom: "#eceaf3", kitchen: "#f6ecdc", dining: "#f5f0d8", study: "#e6ebf3", hall: "#ececea", bathroom: "#e0eef2",
  wc: "#d3e8ea", utility: "#dfeae4", sauna: "#efe0cf", closet: "#efe6ea", storage: "#e6e2da", balcony: "#e4efe2",
};
// What people most often split off from each kind of room.
const SPLIT_INTO = { bathroom: "wc", hall: "wc", living: "bedroom", bedroom: "closet", kitchen: "dining", utility: "wc" };

/* ------------------------------------------------------------ saving and undo */

const history = new Map();
const past = (id) => history.get(id) || history.set(id, { undo: [], redo: [] }).get(id);
const keep = (p) => ({ plan: p.plan, planAfter: p.planAfter, furniture: p.furniture, scope: p.scope });

function save(project, patch) {
  const h = past(project.id);
  h.undo = [...h.undo.slice(-39), keep(project)];
  h.redo = [];
  updateProject(project.id, patch);
}

function step(project, from, to) {
  const h = past(project.id);
  const snapshot = h[from].pop();
  if (!snapshot) return;
  h[to].push(keep(project));
  updateProject(project.id, snapshot);
}

/** Save a changed layout, switching on the work that the change makes unavoidable. */
function saveSpec(project, editing, spec) {
  const level = currentTier(project.scope);
  const tier = level && level !== "mixed" ? level : "mid";
  let scope = project.scope;
  if (editing === "today") {
    // A room that turns out to be there already gets the same kind of work as the others.
    const old = todayPlan(project), planned = new Set(Object.values(scope).flatMap((work) => Object.keys(work)));
    if (planned.has("bathroom")) ["wc", "utility"].forEach((pkg) => planned.add(pkg));
    if (!project.planAfter)
      for (const room of buildPlan(spec).rooms)
        if (!old.rooms.some((r) => r.id === room.id && r.type === room.type))
          for (const pkg of ["floor", "paint", "lights", "bathroom", "wc", "utility", "sauna", "kitchen"]) if (planned.has(pkg) && packagesFor(room).includes(pkg) && !scope[room.id]?.[pkg]) scope = setPackage(scope, room.id, pkg, tier);
    return save(project, { plan: spec, scope });
  }
  const today = todayPlan(project), after = buildPlan(spec);
  const add = (room, pkg) => {
    if (packagesFor(room).includes(pkg) && !scope[room.id]?.[pkg]) scope = setPackage(scope, room.id, pkg, tier);
  };
  for (const room of after.rooms) if (!today.rooms.some((r) => r.id === room.id && r.type === room.type)) for (const pkg of ["floor", "paint", "bathroom", "wc", "utility", "sauna", "kitchen", "fitted"]) add(room, pkg);
  const diff = layoutDiff(today, after);
  for (const room of diff.wet) add(room, room.type);
  for (const room of diff.kitchen) add(room, "kitchen");
  save(project, { planAfter: spec, scope });
}

/* ------------------------------------------------------------ the drawing */

const along = (side) => side === "back" || side === "front";

/** Start and end points of a stretch of wall, in plan metres. */
function segment(room, side, a, b) {
  const line = wallLine(room, side);
  return line.axis === "x" ? [a, line.at, b, line.at] : [line.at, a, line.at, b];
}

function Opening({ room, o, kind, onPointerDown }) {
  const [x1, y1, x2, y2] = segment(room, o.side, o.at - o.width / 2, o.at + o.width / 2);
  const inward = o.side === "back" || o.side === "left" ? 1 : -1;
  let swing = null;
  if (kind === "door" && !o.open && !o.noLeaf && o.to !== "entry") {
    const end = along(o.side) ? [x1, y1 + inward * o.width] : [x1 + inward * o.width, y1];
    swing = html`<path class="swing" d=${`M${x1} ${y1}L${end[0]} ${end[1]}A${o.width} ${o.width} 0 0 ${(inward > 0) === along(o.side) ? 0 : 1} ${x2} ${y2}`} />`;
  }
  return html`<g class=${`opening ${kind} ${o.open ? "open" : ""} ${o.to === "entry" ? "entry" : ""}`} onPointerDown=${onPointerDown}>
    <line class="gap" x1=${x1} y1=${y1} x2=${x2} y2=${y2} />
    <line class="mark" x1=${x1} y1=${y1} x2=${x2} y2=${y2} />
    <line class="grab" x1=${x1} y1=${y1} x2=${x2} y2=${y2} />
    ${swing}
    ${o.to === "entry" ? html`<text x=${(x1 + x2) / 2} y=${(y1 + y2) / 2 - inward * 0.16}>Front door</text>` : null}
  </g>`;
}

export function LayoutEditor({ project }) {
  const s = useStore();
  const furnishing = s.editor === "furniture";
  const editing = furnishing ? "after" : s.editing;
  const today = todaySpec(project);
  const saved = editing === "today" ? today : afterSpec(project);
  const limit = editing === "after" ? footprint(today) : null;
  const svg = useRef(null);
  const [draft, setDraft] = useState(null); // while dragging
  const [drawing, setDrawing] = useState(null); // { type } or { into }: the next drag draws a room, or more of one
  const [part, setPart] = useState(null); // which rectangle of an L-shaped room the handles are on
  const [zoom, setZoom] = useState({ k: 1, x: 0, z: 0 });
  const [width, setWidth] = useState(380);
  const [news, setNews] = useState("");
  const spec = draft?.spec || saved;
  const plan = buildPlan(spec);
  const selectedRoom = plan.rooms.find((r) => r.id === s.room);
  const [piece, setPiece] = useState(null); // { roomId, id }
  const itemsIn = (room) => (draft?.items?.roomId === room.id ? draft.items.list : furnitureFor(project, room));

  const cell = (selectedRoom && cellsOf(selectedRoom).find((c) => c.id === part)) || selectedRoom;

  // Keep the view still while dragging: it follows the saved layout, not the draft.
  const home = footprint(saved);
  const all = [...saved.rooms, { x: home.x, z: home.z, w: home.w, d: home.d }];
  const edge = drawing && editing === "today" ? 2 : 0.7;
  const fit = { x: Math.min(...all.map((r) => r.x)) - edge, z: Math.min(...all.map((r) => r.z)) - edge };
  fit.w = Math.max(...all.map((r) => r.x + r.w)) + edge - fit.x;
  fit.d = Math.max(...all.map((r) => r.z + r.d)) + edge - fit.z;
  const view = { w: fit.w / zoom.k, d: fit.d / zoom.k };
  view.x = fit.x + (fit.w - view.w) / 2 + zoom.x;
  view.z = fit.z + (fit.d - view.d) / 2 + zoom.z;
  const zoomTo = (k, x = zoom.x, z = zoom.z) => {
    const n = Math.max(1, Math.min(5, k)), hold = (v, size) => Math.max(-(size - size / n) / 2, Math.min((size - size / n) / 2, v));
    setZoom({ k: n, x: hold(x, fit.w), z: hold(z, fit.d) });
  };
  // Metres on the plan that make a target big enough for a finger.
  const metre = width / view.w, finger = Math.min(0.5, (lean ? 15 : 8) / metre);

  useEffect(() => {
    const watch = new ResizeObserver(() => svg.current && setWidth(svg.current.getBoundingClientRect().width || 380));
    watch.observe(svg.current);
    return () => watch.disconnect();
  }, []);
  useEffect(() => { setDrawing(null); setZoom({ k: 1, x: 0, z: 0 }); }, [project.id, s.editor, s.editing]);
  useEffect(() => { if (s.room !== rootOf({ id: part || "", of: saved.rooms.find((r) => r.id === part)?.of })) setPart(null); }, [s.room]);

  const point = (e) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current.getScreenCTM().inverse());
    return [p.x, p.y];
  };

  /** Follow the pointer until release. `change` returns the new draft, or null if that spot isn't allowed. */
  const dragging = (e, change, commit) => {
    e.preventDefault();
    e.stopPropagation();
    const start = point(e);
    let last = null;
    const move = (ev) => {
      const p = point(ev);
      if (!last && Math.hypot(p[0] - start[0], p[1] - start[1]) < 0.06) return;
      const next = change(p[0] - start[0], p[1] - start[1], p);
      if (next) setDraft((last = next));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (last) commit(last);
      setDraft(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const dragSpec = (e, change) => dragging(e, (...a) => { const next = change(...a); return next && { spec: next }; }, (d) => saveSpec(project, editing, d.spec));

  const original = (id) => saved.rooms.find((r) => r.id === id);
  const dragRoom = (id) => (e) => {
    const r = original(id);
    setState({ room: rootOf(r) });
    setPart(id);
    setNews("");
    // Slide where there is space. Dragged well into other rooms, they make way for it.
    dragSpec(e, (dx, dz) => {
      const [x, z] = [r.x + dx, r.z + dz];
      const slid = moveRoom(saved, id, x, z, limit), at = slid?.rooms.find((o) => o.id === id);
      const short = Math.hypot(x - (at?.x ?? r.x), z - (at?.z ?? r.z));
      return (short > 0.5 && relocate(saved, id, x, z, limit)) || slid;
    });
  };

  /** Drag a rectangle to make a room, or to add to one. */
  const startDrawing = (e) => {
    const from = point(e);
    const make = (p) => {
      const rect = { x: from[0], z: from[1], w: p[0] - from[0], d: p[1] - from[1] };
      const into = drawing.into || null;
      const made = drawRoom(saved, rect, drawing.type, limit, { into });
      return { spec: made?.spec || saved, made, rect };
    };
    dragging(e, (dx, dz, p) => make(p), (d) => {
      if (!d.made) return setNews(drawing.into ? "Draw it so that it touches the room, at least half a metre wide." : "That spot doesn't work. Draw it at least 0.9 m wide, and leave something of the rooms around it.");
      saveSpec(project, editing, d.made.spec);
      setState({ room: d.made.id });
      setDrawing(null);
      setNews("");
    });
  };

  /** Two fingers zoom and move the plan; one finger on the empty background moves it when zoomed in. */
  const fingers = useRef(new Map());
  const pan = (e) => {
    fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.current.size > 1) return;
    const start = { ...zoom }, [cx, cy] = [e.clientX, e.clientY];
    let pinch = 0;
    const move = (ev) => {
      if (!fingers.current.has(ev.pointerId)) return;
      fingers.current.set(ev.pointerId, [ev.clientX, ev.clientY]);
      const [a, b] = [...fingers.current.values()];
      if (b) {
        const spread = Math.hypot(a[0] - b[0], a[1] - b[1]);
        pinch ||= spread / start.k;
        zoomTo(spread / pinch, start.x, start.z);
      } else if (!pinch) zoomTo(start.k, start.x - (ev.clientX - cx) / metre, start.z - (ev.clientY - cy) / metre);
    };
    const up = (ev) => {
      fingers.current.delete(ev.pointerId);
      if (fingers.current.size) return;
      for (const [type, f] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]]) window.removeEventListener(type, f);
    };
    for (const [type, f] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]]) window.addEventListener(type, f);
  };

  const dragEdge = (id, sides) => (e) => {
    const r = original(id);
    const at = { left: r.x, right: r.x + r.w, back: r.z, front: r.z + r.d };
    dragSpec(e, (dx, dz) => {
      let next = saved, moved = false;
      for (const side of sides) {
        const result = moveWall(next, id, side, at[side] + (side === "left" || side === "right" ? dx : dz), limit);
        if (result) [next, moved] = [result, true];
      }
      return moved ? next : null;
    });
  };

  const dragDoor = (room, door) => (e) => {
    const built = buildPlan(saved);
    if (door.to === "entry") {
      // The front door can go to any outside wall.
      return dragSpec(e, (dx, dz, [px, pz]) => {
        let best = null;
        for (const r of built.cells) {
          if (r.outdoor) continue;
          for (const side of ["back", "front", "left", "right"]) {
            const line = wallLine(r, side);
            const u = line.axis === "x" ? px - built.ox : pz - built.oz, v = line.axis === "x" ? pz - built.oz : px - built.ox;
            for (const [a, b] of exteriorSpans(r, side, built.cells)) {
              if (b - a < 1.05) continue;
              const distance = Math.hypot(Math.max(0, a - u, u - b), v - line.at);
              if (!best || distance < best.distance) best = { distance, room: r.id, side, t: (u - line.from) / (line.to - line.from) };
            }
          }
        }
        return best && { ...saved, entry: { room: best.room, side: best.side, t: best.t } };
      });
    }
    const here = built.cells.find((r) => r.id === room.id), there = built.cells.find((r) => r.id === door.to);
    const mine = wallLine(here, door.side), theirs = wallLine(there, OPPOSITE[door.side]);
    const from = Math.max(mine.from, theirs.from), to = Math.min(mine.to, theirs.to);
    dragSpec(e, (dx, dz, [px, pz]) => {
      const u = mine.axis === "x" ? px - built.ox : pz - built.oz;
      return setLink(saved, linkKey(room.id, door.to), { type: "door", width: door.width, t: Math.max(0, Math.min(1, (u - from) / (to - from))) });
    });
  };

  const windowList = (built, id) => built.cells.find((r) => r.id === id).windows.map((w) => {
    const line = wallLine(built.cells.find((r) => r.id === id), w.side);
    return { side: w.side, t: (w.at - line.from) / (line.to - line.from), width: w.width };
  });

  const dragWindow = (room, index) => (e) => {
    const built = buildPlan(saved);
    const list = windowList(built, room.id);
    const r = built.cells.find((x) => x.id === room.id);
    dragSpec(e, (dx, dz, [px, pz]) => {
      let best = null;
      for (const side of ["back", "front", "left", "right"]) {
        const line = wallLine(r, side);
        const u = line.axis === "x" ? px - built.ox : pz - built.oz, v = line.axis === "x" ? pz - built.oz : px - built.ox;
        for (const [a, b] of exteriorSpans(r, side, built.cells)) {
          if (b - a < 0.7) continue;
          const distance = Math.hypot(Math.max(0, a - u, u - b), v - line.at);
          if (!best || distance < best.distance) best = { distance, side, t: (u - line.from) / (line.to - line.from) };
        }
      }
      return best && setWindows(saved, room.id, list.map((w, i) => (i === index ? { ...w, side: best.side, t: best.t } : w)));
    });
  };

  const saveItems = (roomId, list) => save(project, { furniture: { ...project.furniture, [roomId]: list } });

  const dragItem = (room, item) => (e) => {
    setPiece({ roomId: room.id, id: item.id });
    setState({ room: room.id });
    const list = furnitureFor(project, room);
    dragging(
      e,
      (dx, dz) => {
        const snap = (v) => Math.round(v * 20) / 20;
        const next = keepInside(room, { ...item, x: snap(item.x + dx), z: snap(item.z + dz) });
        return { spec: saved, items: { roomId: room.id, list: list.map((i) => (i.id === item.id ? next : i)) } };
      },
      (d) => saveItems(room.id, d.items.list),
    );
  };

  const onKey = (e) => {
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const dir = arrows[e.key];
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      return step(project, e.shiftKey ? "redo" : "undo", e.shiftKey ? "undo" : "redo");
    }
    if (!dir || !selectedRoom) return;
    e.preventDefault();
    if (furnishing) {
      const list = furnitureFor(project, selectedRoom);
      const item = piece?.roomId === selectedRoom.id && list.find((i) => i.id === piece.id);
      if (item) saveItems(selectedRoom.id, list.map((i) => (i === item ? keepInside(selectedRoom, { ...i, x: i.x + dir[0] * 0.05, z: i.z + dir[1] * 0.05 }) : i)));
      return;
    }
    const r = original(cell.id);
    const next = e.shiftKey
      ? resizeRoom(saved, r.id, dir[0] ? "w" : "d", (dir[0] ? r.w : r.d) + (dir[0] || dir[1]) * 0.1, limit)
      : moveRoom(saved, r.id, r.x + dir[0] * 0.2, r.z + dir[1] * 0.2, limit);
    if (next) saveSpec(project, editing, next);
  };

  const nameSize = (r) => Math.min(0.24, (r.w - 0.1) / (r.name.length * 0.58), r.d / 3.4);

  return html`
    <div class="editor">
      <svg ref=${svg} style=${`--shape:${(fit.d / fit.w).toFixed(3)}`} viewBox=${`${view.x} ${view.z} ${view.w} ${view.d}`} preserveAspectRatio="xMidYMid meet" tabindex="0" role="application" aria-label="Floor plan editor" onKeyDown=${onKey}
        onPointerDown=${(e) => { setState({ room: null }); setPiece(null); setNews(""); pan(e); }}>
        <defs>
          <pattern id="grid" width="0.5" height="0.5" patternUnits="userSpaceOnUse"><path d="M0.5 0H0V0.5" class="grid-line" /></pattern>
        </defs>
        <rect x=${fit.x - 5} y=${fit.z - 5} width=${fit.w + 10} height=${fit.d + 10} fill="url(#grid)" />
        ${limit ? html`<rect class="limit" x=${limit.x} y=${limit.z} width=${limit.w} height=${limit.d} />` : null}
        <g transform=${`translate(${plan.ox} ${plan.oz})`}>
          ${plan.cells.map((r) => html`
            <g key=${r.id} class=${`plan-room ${s.room === rootOf(r) ? "on" : ""}`} data-room=${r.id}>
              <rect x=${r.x} y=${r.z} width=${r.w} height=${r.d} fill=${FILL[r.type]} onPointerDown=${furnishing ? (e) => { e.stopPropagation(); setState({ room: rootOf(r) }); setPiece(null); } : dragRoom(r.id)} />
            </g>`)}
          ${plan.cells.flatMap((r) => r.doors.filter((d) => d.joint && r.id < d.to).map((d) => {
            const [x1, y1, x2, y2] = segment(r, d.side, d.at - d.width / 2 + 0.035, d.at + d.width / 2 - 0.035);
            return html`<line key=${`j${r.id}${d.to}`} class="joint" x1=${x1} y1=${y1} x2=${x2} y2=${y2} stroke=${FILL[r.type]} />`;
          }))}
          ${furnishing ? null : plan.rooms.map((r) => html`<g key=${`n${r.id}`}>
            <text class="room-name" font-size=${nameSize(r)} x=${r.x + r.w / 2} y=${r.z + r.d / 2 - 0.02}>${r.name}</text>
            <text class="room-size" font-size=${nameSize(r) * 0.8} x=${r.x + r.w / 2} y=${r.z + r.d / 2 + nameSize(r)}>${num(areaOf(r))} m²</text>
          </g>`)}
          ${plan.cells.map((r) => html`<g key=${`o${r.id}`}>
            ${r.windows.map((w, i) => html`<${Opening} room=${r} o=${w} kind="window" onPointerDown=${furnishing ? null : dragWindow(r, i)} />`)}
            ${r.doors.filter((d) => !d.joint && (d.to === "entry" || !d.noLeaf || (d.open && r.id < d.to))).map((d) => html`<${Opening} room=${r} o=${d} kind="door" onPointerDown=${furnishing || d.open ? null : dragDoor(r, d)} />`)}
          </g>`)}
          ${furnishing ? plan.rooms.map((r) => html`<g key=${`f${r.id}`}>
            ${itemsIn(r).map((item) => {
              const on = piece?.roomId === r.id && piece.id === item.id;
              const box = itemBox(item);
              return html`<g key=${item.id} class=${`item ${FURNITURE[item.type].flat ? "flat" : ""} ${on ? "on" : ""}`} data-item=${`${r.id}:${item.id}`} onPointerDown=${dragItem(r, item)}>
                <g transform=${`translate(${r.x + item.x} ${r.z + item.z}) rotate(${-item.r})`}>
                  <rect x=${-item.w / 2} y=${-item.d / 2} width=${item.w} height=${item.d} rx="0.06" />
                  <line class="back" x1=${-item.w / 2 + 0.05} y1=${-item.d / 2 + 0.05} x2=${item.w / 2 - 0.05} y2=${-item.d / 2 + 0.05} />
                </g>
                ${on || (box.w > 0.8 && !FURNITURE[item.type].flat) ? html`<text x=${r.x + item.x} y=${r.z + item.z + 0.05}>${FURNITURE[item.type].name.split(" ").slice(0, 2).join(" ")}</text>` : null}
              </g>`;
            })}
          </g>`) : null}
          ${!furnishing && !drawing && cell ? html`<g class="handles">
            ${["back", "front", "left", "right"].map((side) => {
              const line = wallLine(cell, side), flat = line.axis === "x", out = side === "back" || side === "left" ? -1 : 1;
              // On a small room the handles sit just outside it, so that they don't cover each other.
              const mid = (line.from + line.to) / 2, at = line.at + out * (Math.min(cell.w, cell.d) < finger * 5 ? finger * 0.8 : 0);
              const [x, y] = flat ? [mid, at] : [at, mid], long = Math.min(0.22, (line.to - line.from) / 4);
              return html`<g key=${side} data-edge=${side} class=${`handle ${flat ? "ns" : "ew"}`} onPointerDown=${dragEdge(cell.id, [side])}>
                <rect class="reach" x=${x - (flat ? long : 0) - finger * 0.9} y=${y - (flat ? 0 : long) - finger * 0.9} width=${(flat ? long * 2 : 0) + finger * 1.8} height=${(flat ? 0 : long * 2) + finger * 1.8} />
                <rect x=${x - (flat ? long : 0.06)} y=${y - (flat ? 0.06 : long)} width=${flat ? long * 2 : 0.12} height=${flat ? 0.12 : long * 2} rx="0.05" />
              </g>`;
            })}
            ${[["left", "back"], ["right", "back"], ["left", "front"], ["right", "front"]].map(([h, v]) => {
              const away = Math.min(cell.w, cell.d) < finger * 5 ? finger * 0.8 : 0;
              const x = h === "left" ? cell.x - away : cell.x + cell.w + away, y = v === "back" ? cell.z - away : cell.z + cell.d + away;
              return html`<g key=${h + v} data-corner=${`${h}-${v}`} class=${`handle ${(h === "left") === (v === "back") ? "nwse" : "nesw"}`} onPointerDown=${dragEdge(cell.id, [h, v])}>
                <circle class="reach" cx=${x} cy=${y} r=${finger} /><circle cx=${x} cy=${y} r="0.1" />
              </g>`;
            })}
          </g>` : null}
        </g>
        ${drawing ? html`<rect class="canvas-cover" x=${view.x - 5} y=${view.z - 5} width=${view.w + 10} height=${view.d + 10} onPointerDown=${startDrawing} />` : null}
        ${draft?.rect ? html`<rect class=${`sketch ${draft.made ? "" : "no"}`} x=${Math.min(draft.rect.x, draft.rect.x + draft.rect.w)} y=${Math.min(draft.rect.z, draft.rect.z + draft.rect.d)} width=${Math.abs(draft.rect.w)} height=${Math.abs(draft.rect.d)} />` : null}
      </svg>
      <div class="zoom" role="group" aria-label="Zoom">
        <button type="button" id="zoom-in" aria-label="Zoom in" disabled=${zoom.k >= 5} onClick=${() => { const r = cell && original(cell.id); zoomTo(zoom.k * 1.5, r ? r.x + r.w / 2 - fit.x - fit.w / 2 : zoom.x, r ? r.z + r.d / 2 - fit.z - fit.d / 2 : zoom.z); }}>+</button>
        <button type="button" id="zoom-out" aria-label="Zoom out" disabled=${zoom.k <= 1} onClick=${() => zoomTo(zoom.k / 1.5)}>−</button>
      </div>
      ${drawing ? html`<div class="draw-bar" role="status">
        <span>${drawing.into ? `Drag over the area to add to ${plan.rooms.find((r) => r.id === drawing.into)?.name}.` : html`Drag a rectangle for the <select id="draw-type" aria-label="Kind of room" value=${drawing.type} onChange=${(e) => setDrawing({ type: e.target.value })}>${Object.entries(NAMES).map(([type, name]) => html`<option value=${type} selected=${type === drawing.type}>${name}</option>`)}</select>`}</span>
        <button type="button" id="stop-drawing" onClick=${() => { setDrawing(null); setNews(""); }}>Cancel</button>
      </div>` : null}
      <div class="editor-bar">
        <${Segmented} id="editor" label="What to move" value=${s.editor} onChange=${(editor) => { setState({ editor }); setPiece(null); }} options=${[["rooms", "Rooms"], ["furniture", "Furniture"]]} />
        ${furnishing ? null : html`<${Segmented} id="editing" label="Which layout" value=${s.editing} onChange=${(value) => setState({ editing: value })} options=${[["today", "As it is today"], ["after", "After renovation"]]} />`}
        <button type="button" disabled=${!past(project.id).undo.length} onClick=${() => step(project, "undo", "redo")}>Undo</button>
        <button type="button" disabled=${!past(project.id).redo.length} onClick=${() => step(project, "redo", "undo")}>Redo</button>
      </div>
      <${EditorPanelSlot} project=${project} plan=${plan} saved=${saved} editing=${editing} limit=${limit} piece=${piece} setPiece=${setPiece} saveItems=${saveItems} cell=${cell} setDrawing=${setDrawing} news=${news} setNews=${setNews} />
    </div>`;
}

/** Controls for whatever is selected, shown under the drawing. */
function EditorPanelSlot({ project, plan, saved, editing, limit, piece, setPiece, saveItems, cell, setDrawing, news, setNews }) {
  const s = useStore();
  const room = plan.rooms.find((r) => r.id === s.room);
  const furnishing = s.editor === "furniture";
  const apply = (next) => next && saveSpec(project, editing, next);
  const [refused, setRefused] = useState("");
  useEffect(() => setRefused(""), [s.room, s.editor, s.editing]);
  const attempt = (next, why) => (next ? (setRefused(""), apply(next)) : setRefused(why));

  const drawn = plan.rooms.filter((r) => !r.outdoor).reduce((sum, r) => sum + areaOf(r), 0), off = Math.abs(drawn - project.area) / project.area > 0.03;
  const select = (id) => setState({ room: id });
  /** Use a made room, or say why it couldn't be made. */
  const use = (made, why, done) => {
    if (!made) return setRefused(why);
    setRefused("");
    apply(made.spec);
    select(made.id);
    setNews(done(made));
  };

  const notes = [];
  if (!furnishing) {
    const reach = unreachable(plan);
    if (reach.noEntry) notes.push("No outside wall is long enough for a front door.");
    else if (reach.rooms.length) notes.push(`No way into ${reach.rooms.map((r) => r.name).join(", ")}. Set a wall next to it to Door or Open.`);
    if (off) notes.push(`Drawn area is ${num(drawn)} m², listed area ${num(project.area)} m².`);
    if (editing === "after") {
      const diff = layoutDiff(todayPlan(project), plan);
      if (diff.removed > 0.05) notes.push(`${num(diff.removed)} m of wall comes out: needs a structural check and the housing company's approval.`);
      if (diff.added > 0.05) notes.push(`${num(diff.added)} m of new wall.`);
      if (diff.newWet.length) notes.push(`New ${diff.newWet.map((r) => r.name).join(" and ")}: needs water, a drain and exhaust air, and the housing company's permission.`);
      if (diff.wet.length) notes.push(`${diff.wet.map((r) => r.name).join(", ")} moved or resized. Moving wet rooms is often refused.`);
      if (diff.kitchen.length) notes.push("The kitchen moved: water and drains have to follow.");
    }
  }

  let body;
  if (furnishing) {
    if (!room) body = html`<p class="muted">Click a room, then drag its furniture. Arrow keys nudge the selected piece.</p>`;
    else {
      const list = furnitureFor(project, room);
      const item = piece?.roomId === room.id && list.find((i) => i.id === piece.id);
      const add = (type) => {
        const def = FURNITURE[type];
        const id = `${type}-${Date.now().toString(36)}`;
        saveItems(room.id, [...list, keepInside(room, { id, type, x: room.w / 2, z: room.d / 2, r: 0, w: def.w, d: def.d })]);
        setPiece({ roomId: room.id, id });
      };
      body = html`
        <h3>${room.name}</h3>
        <div class="row">
          <select id="add-item" aria-label="Add furniture" value="" onChange=${(e) => { if (e.target.value) add(e.target.value); e.target.value = ""; }}>
            <option value="">Add furniture…</option>
            ${ADDABLE[room.type].map((type) => html`<option value=${type}>${FURNITURE[type].name}</option>`)}
          </select>
          ${project.furniture?.[room.id] ? html`<button type="button" onClick=${() => { const furniture = { ...project.furniture }; delete furniture[room.id]; save(project, { furniture }); }}>Arrange automatically</button>` : null}
        </div>
        ${item ? html`<div class="row">
          <b>${FURNITURE[item.type].name}</b>
          <button type="button" id="turn-item" onClick=${() => saveItems(room.id, list.map((i) => (i === item ? keepInside(room, { ...i, r: (i.r + 90) % 360 }) : i)))}>Turn 90°</button>
          <button type="button" id="remove-item" onClick=${() => { saveItems(room.id, list.filter((i) => i !== item)); setPiece(null); }}>Remove</button>
        </div>
        ${FURNITURE[item.type].plumbed ? html`<p class="muted">Moving this needs plumbing or wiring work. Check with a plumber before relying on it.</p>` : null}` : html`<p class="muted">Drag a piece to move it. Click it to turn or remove it.</p>`}`;
    }
  } else if (!room) {
    body = html`<p class="muted">Tap a room to change, split or delete it. Drag it to move it; other rooms make way. Doors and windows slide along the walls.${editing === "after" ? " The dashed line is the outer wall, which stays." : ""}</p>`;
  } else {
    const balcony = room.type === "balcony";
    const cells = cellsOf(room), ids = new Set(cells.map((c) => c.id));
    const doorsOf = (list) => list.flatMap((c) => c.doors);
    // One line per neighbour, even when an L-shaped room touches it in two places.
    const beside = new Map();
    for (const p of adjacencies(plan.cells)) {
      const [mine, other] = ids.has(p.a.id) ? [p.a, p.b] : [p.b, p.a];
      if (!ids.has(mine.id) || ids.has(other.id)) continue;
      const root = plan.rooms.find((r) => r.id === rootOf(other));
      if (!beside.has(root.id)) beside.set(root.id, { other: root, walls: [] });
      beside.get(root.id).walls.push({ key: p.key, length: p.to - p.from, door: mine.doors.find((d) => d.to === other.id) });
    }
    const connect = (walls, type) => {
      const main = walls.find((w) => w.door) || walls.sort((a, b) => b.length - a.length)[0];
      return walls.reduce((next, w) => setLink(next, w.key, { ...saved.links?.[w.key], type: w === main ? type : "wall" }), saved);
    };
    const outdoorPairs = plan.rooms.filter((r) => r.type === "balcony").flatMap((b) => plan.cells.filter((c) => !c.outdoor && c.doors.some((d) => d.to === b.id) && (balcony ? b.id === room.id : ids.has(c.id))).map((c) => ({ key: linkKey(b.id, c.id), other: balcony ? plan.rooms.find((r) => r.id === rootOf(c)) : b })));
    const connections = [
      ...[...beside.values()].map(({ other, walls }) => {
        const door = walls.map((w) => w.door).find(Boolean);
        return { key: other.id, other, value: door ? (door.open ? "open" : "door") : "wall", options: [["wall", "Wall"], ["door", "Door"], ["open", "Open"]], set: (type) => apply(connect(walls, type)) };
      }),
      ...outdoorPairs.map(({ key, other }) => ({ key, other, value: "door", options: [["wall", "Wall"], ["door", "Door"]], set: (type) => apply(setLink(saved, key, { ...saved.links?.[key], type })) })),
    ];
    const outside = ["back", "front", "left", "right"].filter((side) => exteriorSpans(cell, side, plan.cells).some(([a, b]) => b - a >= 0.7));
    const toggleWindow = (side, on) => {
      const current = cell.windows.map((w) => { const line = wallLine(cell, w.side); return { side: w.side, t: (w.at - line.from) / (line.to - line.from), width: w.width }; });
      apply(setWindows(saved, cell.id, on ? [...current, { side, t: 0.5, width: 1.2 }] : current.filter((w) => w.side !== side)));
    };
    const split = (across) => {
      const type = document.getElementById("split-type").value;
      use(splitRoom(saved, room.id, across, type, limit), `${room.name} is too narrow to split that way: each side needs at least 0.9 m.`, () => `${NAMES[type]} split off from ${room.name}. Drag the wall between them to adjust.`);
    };
    const size = (axis) => (e) => {
      const value = Number(String(e.target.value).replace(",", "."));
      attempt(resizeRoom(saved, cell.id, axis, value, limit), "That size doesn't fit: it would overlap another room or leave a room under 0.9 m.");
      e.target.value = (axis === "w" ? cell.w : cell.d).toFixed(2);
    };
    body = html`
      <div class="row">
        <label>Name <input id="room-name" type="text" value=${room.name} onChange=${(e) => apply(setRoom(saved, room.id, { name: e.target.value.trim() || NAMES[room.type] }))} /></label>
        <label>Use <select id="room-type" value=${room.type} onChange=${(e) => apply(setRoom(saved, room.id, { type: e.target.value, name: NAMES[e.target.value] }))}>
          ${Object.entries(NAMES).map(([type, name]) => html`<option value=${type}>${name}</option>`)}
        </select></label>
        <label>Width m <input id="room-w" type="number" step="0.1" min="0.9" value=${cell.w.toFixed(2)} onChange=${size("w")} /></label>
        <label>Depth m <input id="room-d" type="number" step="0.1" min="0.9" value=${cell.d.toFixed(2)} onChange=${size("d")} /></label>
      </div>
      ${balcony ? null : html`<div class="row">
        <label>Split off <select id="split-type" key=${`split${room.id}`}>${Object.entries(NAMES).filter(([type]) => type !== "balcony").map(([type, name]) => html`<option value=${type} selected=${type === (SPLIT_INTO[room.type] || "storage")}>${name}</option>`)}</select></label>
        <button type="button" id="split-x" onClick=${() => split("x")}>Side by side</button>
        <button type="button" id="split-z" onClick=${() => split("z")}>Top and bottom</button>
      </div>`}
      <div class="row">
        ${balcony ? null : html`<button type="button" id="extend-room" onClick=${() => { setDrawing({ into: room.id }); setNews(""); }}>Add a part (L-shape)</button>`}
        ${cell.of ? html`<button type="button" id="remove-part" onClick=${() => apply(removePart(saved, cell.id))}>Remove this part</button>` : null}
        ${cells.length === 1 ? html`<button type="button" onClick=${() => attempt(rotateRoom(saved, room.id, limit), "Turned, the room would overlap its neighbours.")}>Swap width and depth</button>` : null}
        ${!balcony && outside.length ? html`<button type="button" onClick=${() => apply({ ...saved, entry: { room: cell.id, side: outside[0], t: 0.5 } })}>Front door here</button>` : null}
        <button type="button" id="delete-room" onClick=${() => { const next = removeRoom(saved, room.id); if (!next) return setRefused("This is the only room."); apply(next); select(null); setNews(balcony ? "" : `${room.name} deleted. Its space went to a room next to it.`); }}>Delete room</button>
      </div>
      ${connections.length ? html`<div class="connections">${connections.map((c) => html`
        <div class="row" key=${c.key}><span>To ${c.other.name}</span>
          <${Segmented} id=${`link-${c.other.id}`} label=${`Wall to ${c.other.name}`} value=${c.value} options=${c.options} onChange=${c.set} />
        </div>`)}</div>` : null}
      ${!balcony ? html`<div class="row"><span>Windows</span>${outside.length ? outside.map((side) => html`
        <label class="check"><input type="checkbox" id=${`window-${side}`} checked=${cell.windows.some((w) => w.side === side)} onChange=${(e) => toggleWindow(side, e.target.checked)} />${SIDE_NAMES[side]}</label>`) : html`<span class="muted">No outside wall</span>`}</div>` : null}`;
  }

  return html`
    <div class="editor-panel">
      ${furnishing ? null : html`<div class="row make">
        <select id="add-room" class="primary" aria-label="Add a room" value="" onChange=${(e) => {
          const type = e.target.value;
          e.target.value = "";
          if (!type) return;
          const spare = editing === "today" ? project.area - drawn : 0;
          use(addRoom(saved, type, limit, { spare }), type === "balcony" ? "There is no space for a balcony here." : "No room can spare the space for it. Draw it where you want it instead, or make another room larger first.",
            ({ from }) => `${NAMES[type]} added${from ? `, taken from ${from}` : ""}. Drag it or its walls to where you want them.`);
        }}>
          <option value="">+ Add a room…</option>
          ${Object.entries(NAMES).map(([type, name]) => html`<option value=${type}>${name}</option>`)}
        </select>
        <button type="button" id="draw-room" onClick=${() => { select(null); setNews(""); setDrawing({ type: "wc" }); }}>Draw a room</button>
        ${off && editing === "today" ? html`<button type="button" id="fit-area" onClick=${() => attempt(scaleTo(saved, project.area), "A room would become too small.")}>Scale to ${num(project.area)} m²</button>` : null}
        ${editing === "today" ? html`<button type="button" id="start-blank" onClick=${() => { const blank = blankSpec(); apply(blank); select(null); setDrawing({ type: "living" }); setNews("Draw your rooms one by one around the hallway. Undo brings the old layout back."); }}>Start from scratch</button>` : null}
        <button type="button" id="reset-layout" disabled=${editing === "after" ? !project.planAfter : !project.plan}
          onClick=${() => { select(null); setNews(""); save(project, editing === "after" ? { planAfter: undefined } : { plan: undefined }); }}>${editing === "after" ? "Same as today" : "Back to standard layout"}</button>
      </div>`}
      ${!furnishing && !room ? html`<p class="muted" id="which-layout">${editing === "after"
        ? html`This is the plan for after the renovation, so a new room here counts as work to be done. Is the room there already? <button type="button" class="link" id="go-today" onClick=${() => setState({ editing: "today" })}>Edit today's layout</button>`
        : project.planAfter
          ? html`This is the home as it is now. The after layout has its own changes and does not follow this one. <button type="button" class="link" id="follow-today" onClick=${() => save(project, { planAfter: undefined })}>Make it the same as today</button>`
          : "This is the home as it is now. The after layout follows it until you change that one."}</p>` : null}
      ${news ? html`<p class="good-note" role="status">${news}</p>` : null}
      ${body}
      ${refused ? html`<p class="warn-note" role="alert">${refused}</p>` : null}
      ${notes.map((n) => html`<p class="warn-note" key=${n}>${n}</p>`)}
    </div>`;
}
