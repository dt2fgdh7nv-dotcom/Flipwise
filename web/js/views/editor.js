// Drag-and-drop floor plan: move and resize rooms, doors and windows, and place the furniture.
import { useEffect, useRef, useState } from "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js";
import { NAMES, adjacencies, afterSpec, buildPlan, exteriorSpans, layoutDiff, linkKey, todayPlan, todaySpec, wallLine, OPPOSITE } from "../layout.js";
import { addRoom, footprint, moveRoom, moveWall, removeRoom, resizeRoom, rotateRoom, setLink, setRoom, setWindows } from "../edit.js";
import { ADDABLE, FURNITURE, arrange, furnitureFor, keepInside, footprint as itemBox, T } from "../arrange.js";
import { currentTier, packagesFor, setPackage } from "../engine.js";
import { setState, updateProject, useStore } from "../store.js";
import { html, num, Segmented } from "../ui.js";

const SIDE_NAMES = { back: "Top", front: "Bottom", left: "Left", right: "Right" };
const FILL = { living: "#f3efe4", bedroom: "#eceaf3", kitchen: "#f6ecdc", bathroom: "#e0eef2", sauna: "#efe0cf", hall: "#ececea", balcony: "#e4efe2" };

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
  if (editing === "today") return save(project, { plan: spec });
  const today = todayPlan(project), after = buildPlan(spec);
  const level = currentTier(project.scope);
  const tier = level && level !== "mixed" ? level : "mid";
  let scope = project.scope;
  const add = (room, pkg) => {
    if (packagesFor(room).includes(pkg) && !scope[room.id]?.[pkg]) scope = setPackage(scope, room.id, pkg, tier);
  };
  for (const room of after.rooms) if (!today.rooms.some((r) => r.id === room.id)) for (const pkg of ["floor", "paint", "bathroom", "sauna", "kitchen"]) add(room, pkg);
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
  const spec = draft?.spec || saved;
  const plan = buildPlan(spec);
  const selectedRoom = plan.rooms.find((r) => r.id === s.room);
  const [piece, setPiece] = useState(null); // { roomId, id }
  const itemsIn = (room) => (draft?.items?.roomId === room.id ? draft.items.list : furnitureFor(project, room));

  // Keep the view still while dragging: it follows the saved layout, not the draft.
  const home = footprint(saved);
  const all = [...saved.rooms, { x: home.x, z: home.z, w: home.w, d: home.d }];
  const x0 = Math.min(...all.map((r) => r.x)) - 0.7, z0 = Math.min(...all.map((r) => r.z)) - 0.7;
  const x1 = Math.max(...all.map((r) => r.x + r.w)) + 0.7, z1 = Math.max(...all.map((r) => r.z + r.d)) + 0.7;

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
    setState({ room: id });
    const r = original(id);
    dragSpec(e, (dx, dz) => moveRoom(saved, id, r.x + dx, r.z + dz, limit));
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
        for (const r of built.rooms) {
          if (r.outdoor) continue;
          for (const side of ["back", "front", "left", "right"]) {
            const line = wallLine(r, side);
            const u = line.axis === "x" ? px - built.ox : pz - built.oz, v = line.axis === "x" ? pz - built.oz : px - built.ox;
            for (const [a, b] of exteriorSpans(r, side, built.rooms)) {
              if (b - a < 1.05) continue;
              const distance = Math.hypot(Math.max(0, a - u, u - b), v - line.at);
              if (!best || distance < best.distance) best = { distance, room: r.id, side, t: (u - line.from) / (line.to - line.from) };
            }
          }
        }
        return best && { ...saved, entry: { room: best.room, side: best.side, t: best.t } };
      });
    }
    const here = built.rooms.find((r) => r.id === room.id), there = built.rooms.find((r) => r.id === door.to);
    const mine = wallLine(here, door.side), theirs = wallLine(there, OPPOSITE[door.side]);
    const from = Math.max(mine.from, theirs.from), to = Math.min(mine.to, theirs.to);
    dragSpec(e, (dx, dz, [px, pz]) => {
      const u = mine.axis === "x" ? px - built.ox : pz - built.oz;
      return setLink(saved, linkKey(room.id, door.to), { type: "door", width: door.width, t: Math.max(0, Math.min(1, (u - from) / (to - from))) });
    });
  };

  const windowList = (built, id) => built.rooms.find((r) => r.id === id).windows.map((w) => {
    const line = wallLine(built.rooms.find((r) => r.id === id), w.side);
    return { side: w.side, t: (w.at - line.from) / (line.to - line.from), width: w.width };
  });

  const dragWindow = (room, index) => (e) => {
    const built = buildPlan(saved);
    const list = windowList(built, room.id);
    const r = built.rooms.find((x) => x.id === room.id);
    dragSpec(e, (dx, dz, [px, pz]) => {
      let best = null;
      for (const side of ["back", "front", "left", "right"]) {
        const line = wallLine(r, side);
        const u = line.axis === "x" ? px - built.ox : pz - built.oz, v = line.axis === "x" ? pz - built.oz : px - built.ox;
        for (const [a, b] of exteriorSpans(r, side, built.rooms)) {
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
    const r = original(selectedRoom.id);
    const next = e.shiftKey
      ? resizeRoom(saved, r.id, dir[0] ? "w" : "d", (dir[0] ? r.w : r.d) + (dir[0] || dir[1]) * 0.1, limit)
      : moveRoom(saved, r.id, r.x + dir[0] * 0.2, r.z + dir[1] * 0.2, limit);
    if (next) saveSpec(project, editing, next);
  };

  return html`
    <div class="editor">
      <svg ref=${svg} viewBox=${`${x0} ${z0} ${x1 - x0} ${z1 - z0}`} preserveAspectRatio="xMidYMid meet" tabindex="0" role="application" aria-label="Floor plan editor" onKeyDown=${onKey}
        onPointerDown=${() => { setState({ room: null }); setPiece(null); }}>
        <defs>
          <pattern id="grid" width="0.5" height="0.5" patternUnits="userSpaceOnUse"><path d="M0.5 0H0V0.5" class="grid-line" /></pattern>
        </defs>
        <rect x=${x0} y=${z0} width=${x1 - x0} height=${z1 - z0} fill="url(#grid)" />
        ${limit ? html`<rect class="limit" x=${limit.x} y=${limit.z} width=${limit.w} height=${limit.d} />` : null}
        <g transform=${`translate(${plan.ox} ${plan.oz})`}>
          ${plan.rooms.map((r) => html`
            <g key=${r.id} class=${`plan-room ${s.room === r.id ? "on" : ""}`} data-room=${r.id}>
              <rect x=${r.x} y=${r.z} width=${r.w} height=${r.d} fill=${FILL[r.type]} onPointerDown=${furnishing ? (e) => { e.stopPropagation(); setState({ room: r.id }); setPiece(null); } : dragRoom(r.id)} />
              <rect class="wall" x=${r.x + T / 2} y=${r.z + T / 2} width=${Math.max(0, r.w - T)} height=${Math.max(0, r.d - T)} />
              ${furnishing ? null : html`
                <text class="room-name" x=${r.x + r.w / 2} y=${r.z + r.d / 2 - 0.04}>${r.name}</text>
                <text class="room-size" x=${r.x + r.w / 2} y=${r.z + r.d / 2 + 0.2}>${num(r.w * r.d)} m²</text>`}
            </g>`)}
          ${plan.rooms.map((r) => html`<g key=${`o${r.id}`}>
            ${r.windows.map((w, i) => html`<${Opening} room=${r} o=${w} kind="window" onPointerDown=${furnishing ? null : dragWindow(r, i)} />`)}
            ${r.doors.filter((d) => d.to === "entry" || !d.noLeaf || (d.open && r.id < d.to)).map((d) => html`<${Opening} room=${r} o=${d} kind="door" onPointerDown=${furnishing || d.open ? null : dragDoor(r, d)} />`)}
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
          ${!furnishing && selectedRoom ? html`<g class="handles">
            ${["back", "front", "left", "right"].map((side) => {
              const line = wallLine(selectedRoom, side);
              const mid = (line.from + line.to) / 2;
              const [x, y] = line.axis === "x" ? [mid, line.at] : [line.at, mid];
              return html`<rect key=${side} data-edge=${side} class=${`handle ${line.axis === "x" ? "ns" : "ew"}`} x=${x - (line.axis === "x" ? 0.22 : 0.07)} y=${y - (line.axis === "x" ? 0.07 : 0.22)} width=${line.axis === "x" ? 0.44 : 0.14} height=${line.axis === "x" ? 0.14 : 0.44} rx="0.05" onPointerDown=${dragEdge(selectedRoom.id, [side])} />`;
            })}
            ${[["left", "back"], ["right", "back"], ["left", "front"], ["right", "front"]].map(([h, v]) => html`
              <circle key=${h + v} data-corner=${`${h}-${v}`} class=${`handle ${(h === "left") === (v === "back") ? "nwse" : "nesw"}`} cx=${h === "left" ? selectedRoom.x : selectedRoom.x + selectedRoom.w} cy=${v === "back" ? selectedRoom.z : selectedRoom.z + selectedRoom.d} r="0.11" onPointerDown=${dragEdge(selectedRoom.id, [h, v])} />`)}
          </g>` : null}
        </g>
      </svg>
      <div class="editor-bar">
        <${Segmented} id="editor" label="What to move" value=${s.editor} onChange=${(editor) => { setState({ editor }); setPiece(null); }} options=${[["rooms", "Rooms"], ["furniture", "Furniture"]]} />
        ${furnishing ? null : html`<${Segmented} id="editing" label="Which layout" value=${s.editing} onChange=${(value) => setState({ editing: value })} options=${[["today", "As it is today"], ["after", "After renovation"]]} />`}
        <button type="button" disabled=${!past(project.id).undo.length} onClick=${() => step(project, "undo", "redo")}>Undo</button>
        <button type="button" disabled=${!past(project.id).redo.length} onClick=${() => step(project, "redo", "undo")}>Redo</button>
      </div>
      <${EditorPanelSlot} project=${project} plan=${plan} saved=${saved} editing=${editing} limit=${limit} piece=${piece} setPiece=${setPiece} saveItems=${saveItems} />
    </div>`;
}

/** Rooms you can't get to from the front door. */
function unreachable(plan) {
  const indoor = plan.rooms.filter((r) => !r.outdoor);
  const start = indoor.find((r) => r.doors.some((d) => d.to === "entry"));
  const seen = new Set();
  const visit = (id) => {
    const room = indoor.find((r) => r.id === id);
    if (!room || seen.has(id)) return;
    seen.add(id);
    room.doors.forEach((d) => visit(d.to));
  };
  if (start) visit(start.id);
  return { noEntry: !start, rooms: indoor.filter((r) => !seen.has(r.id)) };
}

/** Controls for whatever is selected, shown under the drawing. */
function EditorPanelSlot({ project, plan, saved, editing, limit, piece, setPiece, saveItems }) {
  const s = useStore();
  const room = plan.rooms.find((r) => r.id === s.room);
  const furnishing = s.editor === "furniture";
  const apply = (next) => next && saveSpec(project, editing, next);
  const [refused, setRefused] = useState("");
  useEffect(() => setRefused(""), [s.room, s.editor, s.editing]);
  const attempt = (next, why) => (next ? (setRefused(""), apply(next)) : setRefused(why));

  const notes = [];
  if (!furnishing) {
    const reach = unreachable(plan);
    if (reach.noEntry) notes.push("No outside wall is long enough for a front door.");
    else if (reach.rooms.length) notes.push(`No way into ${reach.rooms.map((r) => r.name).join(", ")}. Set a wall next to it to Door or Open.`);
    const area = plan.rooms.filter((r) => !r.outdoor).reduce((sum, r) => sum + r.w * r.d, 0);
    if (Math.abs(area - project.area) / project.area > 0.03) notes.push(`Drawn area is ${num(area)} m², listed area ${num(project.area)} m².`);
    if (editing === "after") {
      const diff = layoutDiff(todayPlan(project), plan);
      if (diff.removed > 0.05) notes.push(`${num(diff.removed)} m of wall comes out: needs a structural check and the housing company's approval.`);
      if (diff.added > 0.05) notes.push(`${num(diff.added)} m of new wall.`);
      if (diff.wet.length) notes.push(`${diff.wet.map((r) => r.name).join(", ")} moved or resized. Moving wet rooms is often refused.`);
      if (diff.kitchen.length) notes.push("The kitchen moved: water and drains have to follow.");
    } else if (project.planAfter) notes.push("The after layout was edited separately, so it does not follow changes made here.");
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
    body = html`<p class="muted">Drag a room to move it. Click a room, then drag its walls or corners to resize. Doors and windows can be dragged along the walls.${editing === "after" ? " The dashed line is the outer wall, which stays." : ""}</p>`;
  } else {
    const balcony = room.type === "balcony";
    const pairs = adjacencies(plan.rooms).filter((p) => p.a.id === room.id || p.b.id === room.id);
    const balconies = plan.rooms.filter((r) => r.type === "balcony");
    const connections = [
      ...pairs.map((p) => {
        const other = p.a.id === room.id ? p.b : p.a;
        const door = room.doors.find((d) => d.to === other.id);
        return { key: p.key, other, value: door ? (door.open ? "open" : "door") : "wall", options: [["wall", "Wall"], ["door", "Door"], ["open", "Open"]] };
      }),
      ...(balcony
        ? plan.rooms.filter((r) => room.doors.length === 0 && r.doors.some((d) => d.to === room.id)).map((other) => ({ other, key: linkKey(room.id, other.id), value: "door" }))
        : balconies.filter((b) => room.doors.some((d) => d.to === b.id)).map((other) => ({ other, key: linkKey(room.id, other.id), value: "door" }))
      ).map((c) => ({ ...c, options: [["wall", "Wall"], ["door", "Door"]] })),
    ];
    const outside = ["back", "front", "left", "right"].filter((side) => exteriorSpans(room, side, plan.rooms).some(([a, b]) => b - a >= 0.7));
    const toggleWindow = (side, on) => {
      const current = room.windows.map((w) => { const line = wallLine(room, w.side); return { side: w.side, t: (w.at - line.from) / (line.to - line.from), width: w.width }; });
      apply(setWindows(saved, room.id, on ? [...current, { side, t: 0.5, width: 1.2 }] : current.filter((w) => w.side !== side)));
    };
    const size = (axis) => (e) => {
      const value = Number(String(e.target.value).replace(",", "."));
      attempt(resizeRoom(saved, room.id, axis, value, limit), "That size doesn't fit: it would overlap another room or leave a room under 0.9 m.");
      e.target.value = (axis === "w" ? room.w : room.d).toFixed(2);
    };
    body = html`
      <div class="row">
        <label>Name <input id="room-name" type="text" value=${room.name} onChange=${(e) => apply(setRoom(saved, room.id, { name: e.target.value.trim() || NAMES[room.type] }))} /></label>
        <label>Use <select id="room-type" value=${room.type} onChange=${(e) => apply(setRoom(saved, room.id, { type: e.target.value, name: NAMES[e.target.value] }))}>
          ${Object.entries(NAMES).map(([type, name]) => html`<option value=${type}>${name}</option>`)}
        </select></label>
        <label>Width m <input id="room-w" type="number" step="0.1" min="0.9" value=${room.w.toFixed(2)} onChange=${size("w")} /></label>
        <label>Depth m <input id="room-d" type="number" step="0.1" min="0.9" value=${room.d.toFixed(2)} onChange=${size("d")} /></label>
      </div>
      <div class="row">
        <button type="button" onClick=${() => attempt(rotateRoom(saved, room.id, limit), "Turned, the room would overlap its neighbours.")}>Swap width and depth</button>
        ${!balcony && outside.length ? html`<button type="button" onClick=${() => apply({ ...saved, entry: { room: room.id, side: outside[0], t: 0.5 } })}>Front door here</button>` : null}
        <button type="button" id="delete-room" onClick=${() => { apply(removeRoom(saved, room.id)); setState({ room: null }); }}>Delete room</button>
      </div>
      ${connections.length ? html`<div class="connections">${connections.map((c) => html`
        <div class="row" key=${c.key}><span>To ${c.other.name}</span>
          <${Segmented} id=${`link-${c.other.id}`} label=${`Wall to ${c.other.name}`} value=${c.value} options=${c.options} onChange=${(type) => apply(setLink(saved, c.key, { ...saved.links?.[c.key], type }))} />
        </div>`)}</div>` : null}
      ${!balcony ? html`<div class="row"><span>Windows</span>${outside.length ? outside.map((side) => html`
        <label class="check"><input type="checkbox" id=${`window-${side}`} checked=${room.windows.some((w) => w.side === side)} onChange=${(e) => toggleWindow(side, e.target.checked)} />${SIDE_NAMES[side]}</label>`) : html`<span class="muted">No outside wall</span>`}</div>` : null}`;
  }

  return html`
    <div class="editor-panel">
      ${body}
      ${refused ? html`<p class="warn-note" role="alert">${refused}</p>` : null}
      ${notes.map((n) => html`<p class="warn-note" key=${n}>${n}</p>`)}
      ${furnishing ? null : html`<div class="row">
        <select id="add-room" aria-label="Add a room" value="" onChange=${(e) => {
          const type = e.target.value;
          e.target.value = "";
          if (!type) return;
          const result = addRoom(saved, type, limit);
          if (!result) return setRefused("There is no free space for it. Make another room smaller first.");
          setRefused("");
          apply(result.spec);
          setState({ room: result.id });
        }}>
          <option value="">Add a room…</option>
          ${Object.entries(NAMES).map(([type, name]) => html`<option value=${type}>${name}</option>`)}
        </select>
        <button type="button" id="reset-layout" disabled=${editing === "after" ? !project.planAfter : !project.plan}
          onClick=${() => save(project, editing === "after" ? { planAfter: undefined } : { plan: undefined })}>${editing === "after" ? "Same as today" : "Back to standard layout"}</button>
      </div>`}
    </div>`;
}
