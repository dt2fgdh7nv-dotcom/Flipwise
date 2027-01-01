// The 3D studio: model on the left, renovation switches on the right, live numbers underneath.
import { useEffect, useRef, useState } from "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js";
import { CERTS, ITEMS, TIERS, TIER_LABEL } from "../catalog.js";
import { maxOffer, packagesFor, packageValue, packageLines, setPackage, unitPrice, PACKAGES, RATES } from "../engine.js";
import { Studio3D, STYLES } from "../scene.js";
import { NOW_YEAR, model, setState, updateProject, useStore, currentProject, go } from "../store.js";
import { furnitureFor } from "../arrange.js";
import { LayoutEditor } from "./editor.js";
import { PhotoOverlay } from "./photo.js";
import { Appliances, FinishLevel, Finishes } from "./finishes.js";
import { html, eur, signed, pct, num, Segmented, Stat, Disclaimer, useDetail } from "../ui.js";

const withVat = (n) => n * (1 + RATES.vat.value / 100);

export function StudioView() {
  const s = useStore();
  const project = currentProject();
  const { plan, today, a } = model(project);
  const editing = s.view === "edit";
  const host = useRef(null);
  const viewer = useRef(null);
  const labels = useRef({});
  const [split, setSplit] = useState(0.5);
  const [failed, setFailed] = useState(false);
  const [photo, setPhoto] = useState(false);
  const detail = useDetail();

  useEffect(() => {
    try {
      viewer.current = new Studio3D(host.current, {
        onMoveItem: (roomId, itemId, to) => {
          const p = currentProject();
          const here = model(p).plan.rooms.find((r) => r.id === roomId);
          const list = furnitureFor(p, here).map((i) => (i.id === itemId ? { ...i, ...to } : i));
          updateProject(p.id, { furniture: { ...p.furniture, [roomId]: list } });
        },
        onSelect: (room) => setState({ room }),
        onFrame: (points) => {
          const seen = new Set();
          for (const p of points) {
            const el = labels.current[p.id];
            if (!el) continue;
            seen.add(p.id);
            el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
          }
          for (const [id, el] of Object.entries(labels.current)) if (el) el.hidden = !seen.has(id);
        },
      });
      window.__studio = viewer.current;
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
    return () => viewer.current?.dispose();
  }, []);

  // The 3D model isn't rebuilt while the floor plan editor covers it.
  useEffect(() => { if (!editing) viewer.current?.setModel(plan, project, today); }, [editing, plan, project.scope, project.style, project.finishes, project.appliances, project.furniture, detail]);
  useEffect(() => { if (!editing) viewer.current?.setSelected(s.room); }, [editing, s.room, plan]);
  useEffect(() => { if (!editing) viewer.current?.setView(s.view, s.room); }, [editing, s.view, s.room, plan]);
  useEffect(() => viewer.current?.setMode(s.mode), [s.mode]);
  useEffect(() => viewer.current?.setSplit(split), [split]);
  // A photo shows one moment. Anything that changes the picture goes back to the live view.
  useEffect(() => setPhoto(false), [project, s.view, s.room]);

  const dragDivider = (e) => {
    const stage = e.currentTarget.parentElement.getBoundingClientRect();
    const move = (ev) => setSplit(Math.max(0.03, Math.min(0.97, (ev.clientX - stage.left) / stage.width)));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    e.preventDefault();
  };

  const offer = maxOffer(project, a.base, s.targetRoi);
  const room = plan.rooms.find((r) => r.id === s.room);

  return html`
    <div class="studio">
      <section class="stage-column" aria-label="3D model">
        <div class=${`stage ${editing ? "editing" : ""}`}>
          <div class="canvas-host" ref=${host}></div>
          ${editing ? html`<${LayoutEditor} project=${project} />` : null}
          ${failed ? html`<p class="stage-message">The 3D model needs WebGL, which this browser has switched off. Costs and money views still work.</p>` : null}
          <div class="room-labels">
            ${plan.rooms.map((r) => {
              const cost = a.est.groups.filter((g) => g.roomId === r.id).reduce((sum, g) => sum + g.total, 0);
              return html`<button type="button" key=${project.id + r.id} class=${`room-label ${s.room === r.id ? "on" : ""}`} ref=${(el) => (labels.current[r.id] = el)} onClick=${() => setState({ room: r.id })}>
                <span>${r.name}</span>${cost && s.mode !== "before" ? html`<b>${eur(withVat(cost))}</b>` : null}
              </button>`;
            })}
          </div>
          ${s.mode === "compare" && !failed ? html`
            <div class="divider" style=${`left:${split * 100}%`} onPointerDown=${dragDivider} role="slider" aria-label="Before and after divider" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(split * 100)} tabindex="0"
              onKeyDown=${(e) => { if (e.key === "ArrowLeft") setSplit((v) => Math.max(0.03, v - 0.05)); if (e.key === "ArrowRight") setSplit((v) => Math.min(0.97, v + 0.05)); }}>
              <span class="tag left">Today</span><span class="knob">⇔</span><span class="tag right">After</span>
            </div>` : null}
          ${photo && !editing ? html`<${PhotoOverlay} viewer=${viewer} name=${project.id} onClose=${() => setPhoto(false)} />` : null}
          <div class="stage-tools top-left">
            <${Segmented} id="view" label="Camera" value=${s.view} onChange=${(view) => setState({ view, room: view === "walk" && !s.room ? "kitchen" : s.room })}
              options=${[["dollhouse", "3D"], ["plan", "Plan"], ["walk", "Walk in"], ["edit", "Edit layout"]]} />
          </div>
          ${editing || failed ? null : html`<div class="stage-tools photo-tool">
            <button type="button" id="take-photo" onClick=${() => { if (s.mode === "compare") setState({ mode: "after" }); setPhoto(true); }}>Photo</button>
          </div>`}
          ${editing ? null : html`<div class="stage-tools top-right">
            <${Segmented} id="mode" label="Before or after" value=${s.mode} onChange=${(mode) => setState({ mode })}
              options=${[["before", "Today"], ["compare", "Compare"], ["after", "After"]]} />
            <select id="style" aria-label="Interior style" value=${project.style} onChange=${(e) => updateProject(project.id, { style: e.target.value })}>
              ${Object.entries(STYLES).map(([key, st]) => html`<option value=${key}>${st.label}</option>`)}
            </select>
          </div>
          <p class="stage-hint" role="status">${detail === false ? "Loading real materials and furniture…" : s.view === "walk" ? "Drag to look around. Pick a room below to move." : s.view === "plan" ? "Click a room to edit it. Drag furniture to move it." : "Drag to rotate, scroll to zoom. Drag furniture to move it."}</p>`}
          ${s.view === "walk" ? html`<div class="walk-rooms">${plan.rooms.filter((r) => !r.outdoor).map((r) => html`<button type="button" class=${s.room === r.id ? "on" : ""} onClick=${() => setState({ room: r.id })}>${r.name}</button>`)}</div>` : null}
        </div>
        <div class="kpis">
          <${Stat} label="Renovation" value=${eur(a.expected.renovation)} sub="incl. VAT + 10 % reserve" />
          <${Stat} label="Sale price" value=${eur(a.val.sale)} sub=${a.val.overridden ? "your figure" : `as is ${eur(a.val.asIs)}`} />
          <${Stat} label="Profit after tax" value=${eur(a.expected.profit)} tone=${a.expected.profit < 0 ? "bad" : "good"} sub=${`worst ${eur(a.scenarios.worst.profit)}`} />
          <${Stat} label="Return" value=${pct(a.expected.roi)} sub=${`${pct(a.expected.annualRoi, 0)} a year`} />
          <${Stat} label=${`Max offer for ${Math.round(s.targetRoi * 100)} %`} value=${eur(offer)} tone=${offer < project.deal.price ? "bad" : ""} sub=${`asking ${eur(project.deal.price)}`} />
        </div>
      </section>

      <aside class="panel" aria-label="Renovation plan">
        <div class="room-tabs" role="tablist">
          <button type="button" role="tab" class=${!room ? "on" : ""} onClick=${() => setState({ room: null })}>All rooms</button>
          ${plan.rooms.map((r) => html`<button type="button" role="tab" key=${r.id} class=${s.room === r.id ? "on" : ""} onClick=${() => setState({ room: r.id })}>${r.name}</button>`)}
        </div>
        ${room ? html`<${RoomEditor} project=${project} plan=${plan} room=${room} />` : html`<${PlanSummary} project=${project} plan=${plan} today=${today} a=${a} />`}
        <div class="panel-actions">
          <button type="button" class="primary" onClick=${() => setState({ assistant: true })}>Ask AI what to renovate</button>
          <button type="button" onClick=${() => go("money")}>Open the money model</button>
        </div>
        <${Disclaimer} />
      </aside>
    </div>`;
}

function RoomEditor({ project, plan, room }) {
  const s = useStore();
  const scope = project.scope[room.id] || {};
  const set = (pkg, tier) => updateProject(project.id, { scope: setPackage(project.scope, room.id, pkg, tier) });
  return html`
    <div class="room-editor">
      <h2>${room.name} <span>${num(room.w * room.d)} m²</span></h2>
      <${Finishes} project=${project} plan=${plan} room=${room} />
      <${Appliances} project=${project} room=${room} />
      <h3>Work in this room</h3>
      <ul class="packages">
        ${packagesFor(room).map((pkg) => {
          const tier = scope[pkg] || "mid";
          const on = !!scope[pkg];
          const lines = packageLines(room, pkg, tier, project);
          const cost = withVat(lines.reduce((sum, [code, qty, level]) => sum + qty * unitPrice(code, level, s.prices).typical, 0));
          const value = packageValue(project, plan, room, pkg, tier, NOW_YEAR);
          return html`
            <li key=${project.id + room.id + pkg} class=${on ? "on" : ""}>
              <label class="switch" for=${`pkg-${pkg}`}>
                <input id=${`pkg-${pkg}`} type="checkbox" checked=${on} onChange=${(e) => set(pkg, e.target.checked ? tier : "off")} />
                <span class="track"></span>
                <span class="package-name">${PACKAGES[pkg].name}</span>
              </label>
              <div class="package-figures">
                <span>Cost <b>${eur(cost)}</b></span>
                <span>Adds <b>${eur(value)}</b></span>
                <span class=${value >= cost ? "good" : "bad"}>${signed(value - cost)}</span>
              </div>
              ${on ? html`
                <${Segmented} id=${`tier-${pkg}`} label=${`${PACKAGES[pkg].name} quality`} value=${tier} onChange=${(t) => set(pkg, t)} options=${TIERS.map((t) => [t, TIER_LABEL[t]])} />
                <details>
                  <summary>${lines.length} items and who can do them</summary>
                  <table class="lines">
                    ${lines.map(([code, qty, level]) => {
                      const price = unitPrice(code, level, s.prices);
                      return html`<tr>
                        <td>${ITEMS[code].name}${ITEMS[code].cert ? html`<span class="chip warn">${CERTS[ITEMS[code].cert].label}</span>` : null}</td>
                        <td>${num(qty)} ${ITEMS[code].unit}</td>
                        <td>${eur(withVat(qty * price.typical))}</td>
                      </tr>`;
                    })}
                  </table>
                </details>` : null}
            </li>`;
        })}
      </ul>
    </div>`;
}

function PlanSummary({ project, plan, today, a }) {
  const rooms = plan.rooms.map((r) => ({ r, groups: a.est.groups.filter((g) => g.roomId === r.id) }));
  return html`
    <div class="plan-summary">
      <h2>Renovation plan <span>${eur(withVat(a.est.total))}</span></h2>
      <p class="muted">Range ${eur(withVat(a.est.low))} to ${eur(withVat(a.est.high))} incl. VAT ${RATES.vat.value} %. Labour ${a.est.total ? Math.round((a.est.labor / a.est.total) * 100) : 0} %. With a 10 % reserve the deal counts ${eur(a.expected.renovation)}.</p>
      <${FinishLevel} project=${project} plan=${plan} today=${today} />
      <ul class="summary-rooms">
        ${rooms.map(({ r, groups }) => html`
          <li key=${r.id}>
            <button type="button" onClick=${() => setState({ room: r.id })}>
              <span><b>${r.name}</b><small>${groups.length ? groups.map((g) => g.name).join(", ") : "Nothing planned"}</small></span>
              <span>${eur(withVat(groups.reduce((sum, g) => sum + g.total, 0)))}</span>
            </button>
          </li>`)}
        ${a.est.groups.filter((g) => !g.roomId).map((g) => html`<li class="auto"><div><span><b>${g.roomName}</b><small>${g.lines.map((l) => l.name).join(", ")}</small></span><span>${eur(withVat(g.total))}</span></div></li>`)}
        ${a.est.auto.lines.length ? html`<li class="auto"><div><span><b>Whole home</b><small>${a.est.auto.lines.map((l) => l.name).join(", ")}</small></span><span>${eur(withVat(a.est.auto.total))}</span></div></li>` : null}
      </ul>
      ${a.est.certs.length ? html`<div class="certs"><h3>Professionals you need</h3>${a.est.certs.map((c) => html`<p><b>${CERTS[c].label}.</b> ${CERTS[c].detail}</p>`)}</div>` : null}
      <p class="muted">Prices are provisional estimates. <button type="button" class="link" onClick=${() => go("prices")}>Edit the price list</button></p>
    </div>`;
}
