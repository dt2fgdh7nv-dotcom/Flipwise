// All projects at a glance, and adding a new property (which gets its own 3D model).
import { useState } from "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js";
import { STATUSES } from "../engine.js";
import { newProject } from "../data.js";
import { model, setState, updateProject, useStore, go } from "../store.js";
import { html, eur, pct, num, Stat, MiniPlan, Disclaimer } from "../ui.js";

const INVESTED = new Set(["purchased", "renovating", "listed"]);

export function PortfolioView() {
  const s = useStore();
  const [adding, setAdding] = useState(false);
  const rows = s.projects.map((p) => ({ p, ...model(p, s.prices) }));
  const active = rows.filter((r) => r.p.status !== "sold");
  const sold = rows.filter((r) => r.a.actual);
  const soldCost = sold.reduce((sum, r) => sum + r.a.actual.totalCost, 0);
  const open = (id) => {
    setState({ currentId: id, room: null, view: "dollhouse", mode: "compare" });
    go("studio");
  };

  return html`
    <div class="page">
      <header class="page-head">
        <div><h1>Portfolio</h1><p class="muted">Demo data. Addresses, companies and sales are fictional.</p></div>
        <button type="button" class="primary" onClick=${() => setAdding((v) => !v)}>${adding ? "Close" : "Add a property"}</button>
      </header>
      ${adding ? html`<${NewPropertyForm} onDone=${open} />` : null}
      <div class="kpis wide">
        <${Stat} label="Active projects" value=${active.length} />
        <${Stat} label="Cash tied up" value=${eur(rows.filter((r) => INVESTED.has(r.p.status)).reduce((sum, r) => sum + r.a.expected.equity, 0))} sub="bought, not yet sold" />
        <${Stat} label="Expected profit, active" value=${eur(active.reduce((sum, r) => sum + r.a.expected.profit, 0))} />
        <${Stat} label="Return on sold deals" value=${soldCost ? pct(sold.reduce((sum, r) => sum + r.a.actual.profit, 0) / soldCost) : "–"} sub="actual figures" />
      </div>
      <ul class="projects">
        ${rows.map(({ p, a }) => {
          const r = a.actual || a.expected;
          return html`
            <li key=${p.id} class="card">
              <button type="button" class="thumb" onClick=${() => open(p.id)} aria-label=${`Open ${p.name} in 3D`}><${MiniPlan} project=${p} /></button>
              <div class="project-body">
                <h2>${p.name}</h2>
                <p class="muted small">${[p.district, p.city].filter(Boolean).join(", ")} · ${num(p.area)} m² · ${p.layout} · ${p.buildYear}</p>
                <dl>
                  <div><dt>${a.actual ? "Actual profit" : "Expected profit"}</dt><dd class=${r.profit < 0 ? "bad" : "good"}>${eur(r.profit)}</dd></div>
                  <div><dt>Return</dt><dd>${pct(r.roi)}</dd></div>
                  <div><dt>Asking</dt><dd>${eur(p.deal.price)}</dd></div>
                </dl>
                <div class="project-actions">
                  <label for=${`status-${p.id}`}><span class="visually-hidden">Stage of ${p.name}</span>
                    <select id=${`status-${p.id}`} value=${p.status} onChange=${(e) => updateProject(p.id, { status: e.target.value })}>
                      ${Object.entries(STATUSES).map(([k, label]) => html`<option value=${k}>${label}</option>`)}
                    </select>
                  </label>
                  ${!p.demo ? html`<button type="button" class="link" onClick=${() => setState((st) => ({ projects: st.projects.filter((x) => x.id !== p.id), currentId: "kallio" }))}>Delete</button>` : null}
                  <button type="button" onClick=${() => open(p.id)}>Open</button>
                </div>
              </div>
            </li>`;
        })}
      </ul>
      <${Disclaimer} />
    </div>`;
}

const EMPTY = { name: "", district: "", city: "Helsinki", type: "apartment", ownership: "share", area: "", layout: "2h+k", buildYear: "", condition: "fair", price: "", debtShare: "", hoitovastike: "", asIs: "", balcony: false, wc: false, utility: false, closet: false };

function NewPropertyForm({ onDone }) {
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState("");
  const set = (key) => (e) => setF({ ...f, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const n = (v) => Number(String(v).replace(",", "."));

  function submit(e) {
    e.preventDefault();
    const area = n(f.area), price = n(f.price), buildYear = n(f.buildYear);
    if (!(area >= 15 && area <= 300)) return setError("Enter a size between 15 and 300 m².");
    if (!(price >= 10000)) return setError("Enter the asking price in euros.");
    if (!(buildYear >= 1800 && buildYear <= 2030)) return setError("Enter the build year.");
    const extras = [["utility", "khh"], ["wc", "wc"], ["closet", "vh"]].filter(([key]) => f[key]).map(([, code]) => `+${code}`).join("");
    const layout = f.layout.replace(/(\+s)?$/, (sauna) => extras + sauna);
    const project = newProject({ ...f, layout, area, price, buildYear, debtShare: n(f.debtShare) || 0, hoitovastike: n(f.hoitovastike) || Math.round(area * 5), asIs: n(f.asIs) || 0 });
    setState((s) => ({ projects: [...s.projects, project] }));
    onDone(project.id);
  }

  const input = (key, label, props = {}) => html`<label class="field" for=${`new-${key}`}><span>${label}</span><input id=${`new-${key}`} value=${f[key]} onInput=${set(key)} ...${props} /></label>`;
  const select = (key, label, options) => html`<label class="field" for=${`new-${key}`}><span>${label}</span><select id=${`new-${key}`} value=${f[key]} onChange=${set(key)}>${options.map(([v, t]) => html`<option value=${v}>${t}</option>`)}</select></label>`;

  return html`
    <form class="card new-property" onSubmit=${submit}>
      <h2>New property</h2>
      <p class="muted small">Type the basics from a listing. FlipWise draws a 3D floor plan and fills in a first renovation plan.</p>
      <div class="field-grid">
        ${input("district", "District", { placeholder: "Vallila" })}
        ${input("city", "City")}
        ${select("type", "Building", [["apartment", "Apartment (kerrostalo)"], ["rowhouse", "Rowhouse (rivitalo)"]])}
        ${select("ownership", "Ownership", [["share", "Housing company shares"], ["real", "Real estate (kiinteistö)"]])}
        ${input("area", "Size, m²", { inputmode: "decimal", required: true })}
        ${select("layout", "Layout", ["1h+kk", "1h+k", "2h+k", "2h+k+s", "3h+k", "3h+k+s", "4h+k", "4h+k+s", "5h+k+s"].map((v) => [v, v]))}
        ${input("buildYear", "Build year", { inputmode: "numeric", required: true })}
        ${select("condition", "Condition today", [["good", "Good"], ["satisfactory", "Satisfactory"], ["fair", "Fair"], ["poor", "Poor"]])}
        ${input("price", "Asking price, €", { inputmode: "numeric", required: true })}
        ${input("debtShare", "Velkaosuus, €", { inputmode: "numeric", placeholder: "0" })}
        ${input("hoitovastike", "Hoitovastike, €/mo", { inputmode: "numeric", placeholder: "about 5 €/m²" })}
        ${input("asIs", "Market value as it is, €", { inputmode: "numeric", placeholder: "optional" })}
      </div>
      <fieldset class="extras"><legend>Also has</legend>
        ${[["wc", "Separate WC"], ["utility", "Utility room (khh)"], ["closet", "Walk-in closet (vh)"], ["balcony", "Balcony"]].map(([key, label]) => html`<label class="check" for=${`new-${key}`}><input id=${`new-${key}`} type="checkbox" checked=${f[key]} onChange=${set(key)} /> ${label}</label>`)}
      </fieldset>
      <p class="muted small">Any other layout: create it first, then open Edit layout to add, split, draw and move rooms.</p>
      ${error ? html`<p class="error" role="alert">${error}</p>` : null}
      <button type="submit" class="primary">Create and open in 3D</button>
    </form>`;
}
