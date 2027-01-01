// Pickers for colours, materials and appliances, and the budget / mid / premium switch.
import { useMemo } from "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js";
import { APPLIANCES, PARTS, ROOM_PARTS, applianceCode, applianceFor, finish, finishId, standsIn } from "../materials.js";
import { TIERS, TIER_LABEL } from "../catalog.js";
import { RATES, analyze, atTier, currentTier, packagesFor, setPackage, unitPrice } from "../engine.js";
import { NOW_YEAR, updateProject, useStore } from "../store.js";
import { html, eur, Segmented } from "../ui.js";

const withVat = (n) => n * (1 + RATES.vat.value / 100);
const LEVEL_MARK = { budget: "€", mid: "€€", premium: "€€€" };

/** Picking a material also switches on the work that puts it in the home. */
function pick(project, rooms, part, id) {
  const finishes = { ...project.finishes };
  let scope = project.scope;
  const level = currentTier(project.scope);
  for (const room of rooms) {
    finishes[room.id] = { ...finishes[room.id], [part]: id };
    const wanted = PARTS[part].packages.filter((p) => packagesFor(room).includes(p));
    if (wanted.length && !wanted.some((p) => scope[room.id]?.[p])) {
      const tier = PARTS[part].table[id]?.tier || (level && level !== "mixed" ? level : "mid");
      scope = setPackage(scope, room.id, wanted[0], tier);
    }
  }
  updateProject(project.id, { finishes, scope });
}

export function Finishes({ project, plan, room }) {
  const scope = project.scope[room.id] || {};
  return html`
    <div class="finishes">
      <h3>Colours and materials</h3>
      ${ROOM_PARTS[room.type].map((part) => {
        const def = PARTS[part];
        const tier = def.packages.map((p) => scope[p]).find(Boolean) || "mid";
        const id = finishId(project, room.id, part, tier);
        const chosen = finish(project, room.id, part, tier);
        const inactive = def.packages.length && !def.packages.some((p) => scope[p]);
        const sharing = plan.rooms.filter((r) => ROOM_PARTS[r.type].includes(part));
        return html`
          <fieldset key=${project.id + room.id + part} data-part=${part}>
            <legend>${def.label}<span>${inactive ? "Kept as it is until you pick" : `${chosen ? chosen.name : "None"}${chosen && def.packages.length ? ` · ${LEVEL_MARK[chosen.tier]}` : ""}`}</span></legend>
            <div class="swatches">
              ${def.optional ? html`<button type="button" class=${`swatch none ${!inactive && id === "none" ? "on" : ""}`} title="No feature wall" aria-label="No feature wall" data-value="none" onClick=${() => pick(project, [room], part, "none")}>×</button>` : null}
              ${Object.values(def.table).map((m) => html`
                <button type="button" key=${m.id} class=${`swatch ${!inactive && id === m.id ? "on" : ""}`} style=${`background:${m.color}`} title=${def.packages.length ? `${m.name} (${TIER_LABEL[m.tier]})` : m.name} aria-label=${m.name} data-value=${m.id} onClick=${() => pick(project, [room], part, m.id)}></button>`)}
              ${def.custom ? html`<label class=${`swatch custom ${!inactive && id.startsWith("#") ? "on" : ""}`} title="Any colour">+<input type="color" aria-label=${`Any ${def.label.toLowerCase()}`} value=${id.startsWith("#") ? id : chosen?.color || "#ffffff"} onChange=${(e) => pick(project, [room], part, e.target.value)} /></label>` : null}
            </div>
            ${!inactive && sharing.length > 1 && (part === "floor" || part === "wall" || part === "door") ? html`<button type="button" class="link" data-all=${part} onClick=${() => pick(project, sharing, part, id)}>Use in every room</button>` : null}
          </fieldset>`;
      })}
    </div>`;
}

export function Appliances({ project, room }) {
  const s = useStore();
  const kitchenTier = room.type === "kitchen" ? project.scope[room.id]?.kitchen || null : null;
  const slots = Object.entries(APPLIANCES).filter(([, a]) => standsIn(a, room));
  if (!slots.length) return null;
  return html`
    <div class="appliances">
      <h3>Appliances</h3>
      ${slots.map(([slot, appliance]) => {
        const value = applianceFor(project, slot, kitchenTier);
        const ownHob = slot === "hob" && applianceFor(project, "oven", kitchenTier) === "cooker";
        return html`
          <label key=${project.id + slot} for=${`appliance-${slot}`}>
            <span>${appliance.name}</span>
            <select id=${`appliance-${slot}`} value=${value} disabled=${ownHob} onChange=${(e) => updateProject(project.id, { appliances: { ...project.appliances, [slot]: e.target.value } })}>
              ${appliance.options.map((o) => html`<option value=${o.id} selected=${o.id === value}>${o.name}${o.price ? ` — ${eur(withVat(unitPrice(applianceCode(slot, o.id), "mid", s.prices).typical))}` : ""}</option>`)}
            </select>
            ${ownHob ? html`<small class="muted">Part of the freestanding cooker.</small>` : null}
          </label>`;
      })}
    </div>`;
}

/** One click to see the whole plan at budget, mid or premium. */
export function FinishLevel({ project, plan, today }) {
  const s = useStore();
  const level = currentTier(project.scope);
  const compared = useMemo(
    () => (level ? TIERS.map((tier) => [tier, analyze(atTier(project, tier), plan, s.prices, NOW_YEAR, today)]) : []),
    [project, plan, s.prices],
  );
  if (!level) return null;
  const apply = (tier) => {
    const { scope, finishes, appliances } = atTier(project, tier);
    updateProject(project.id, { scope, finishes, appliances });
  };
  return html`
    <div class="finish-level">
      <h3>Finish level for the whole home</h3>
      <${Segmented} id="level" label="Finish level" value=${level} onChange=${apply} options=${TIERS.map((t) => [t, TIER_LABEL[t]])} />
      <table>
        <tr><th></th>${compared.map(([t]) => html`<th>${TIER_LABEL[t]}</th>`)}</tr>
        <tr><th>Cost</th>${compared.map(([t, a]) => html`<td class=${t === level ? "on" : ""}>${eur(a.expected.renovation)}</td>`)}</tr>
        <tr><th>Sale</th>${compared.map(([t, a]) => html`<td class=${t === level ? "on" : ""}>${eur(a.val.sale)}</td>`)}</tr>
        <tr><th>Profit</th>${compared.map(([t, a]) => html`<td class=${`${t === level ? "on" : ""} ${a.expected.profit < 0 ? "bad" : "good"}`}>${eur(a.expected.profit)}</td>`)}</tr>
      </table>
      <p class="muted">${level === "mixed" ? "Rooms are at different levels now. " : ""}Switching level resets the material and appliance picks. Colours stay.</p>
    </div>`;
}
