// The money model: sliders, scenarios, where the money goes, sensitivity and what pays off.
import { analyzeDeal, maxOffer, payoff, setPackage, RATES, maintenanceName } from "../engine.js";
import { NOW_YEAR, model, setState, updateDeal, updateProject, useStore, currentProject, resetDemo } from "../store.js";
import { html, eur, signed, pct, num, day, Stat, Slider, NumberField, Segmented, Source, Disclaimer } from "../ui.js";
import { MarketCheck, OfficialPrices } from "./live.js";

export function MoneyView() {
  const s = useStore();
  const project = currentProject();
  const { plan, a } = model(project);
  const d = project.deal;
  const e = a.expected;
  const set = (key) => (value) => updateDeal(project.id, { [key]: value });
  const isShare = project.ownership !== "real";
  const offer = maxOffer(project, a.base, s.targetRoi);

  return html`
    <div class="page money">
      <header class="page-head">
        <div><h1>Money model</h1><p class="muted">${project.name} · ${num(project.area)} m² · ${project.street || project.city}</p></div>
      </header>

      <div class="kpis wide">
        <${Stat} label="Profit after tax" value=${eur(e.profit)} tone=${e.profit < 0 ? "bad" : "good"} sub=${d.taxProfile === "company" ? `Company, ${RATES.corporate.value} % tax` : "Private person, capital income tax"} />
        <${Stat} label="Return on cost" value=${pct(e.roi)} sub=${`${pct(e.annualRoi, 0)} a year`} />
        <${Stat} label="Break-even sale price" value=${eur(e.breakEven)} sub=${`${eur(e.breakEven / project.area)} / m²`} />
        <${Stat} label="Cash you need" value=${eur(e.equity)} sub=${`plus ${eur(e.loan)} loan`} />
        <${Stat} label=${`Max offer for ${Math.round(s.targetRoi * 100)} % return`} value=${eur(offer)} tone=${offer < d.price ? "bad" : "good"} sub=${offer < d.price ? `${eur(d.price - offer)} under asking` : "asking price works"} />
      </div>

      <div class="money-grid">
        <section class="card controls" aria-label="Assumptions">
          <h2>Change the deal</h2>
          <${Slider} id="price" label="Purchase price" value=${d.price} min=${Math.round(project.market.asIs * 0.5 / 1000) * 1000} max=${Math.round(project.market.asIs * 1.3 / 1000) * 1000} step=${1000} format=${eur} onChange=${set("price")} />
          <${Slider} id="sale" label="Sale price (debt-free)" value=${Math.round(a.val.sale)} min=${Math.round(project.market.asIs * 0.8)} max=${Math.round(a.val.ceiling * 1.15)} step=${500} format=${eur} onChange=${set("saleOverride")} />
          ${a.val.overridden
            ? html`<button type="button" class="link" onClick=${() => set("saleOverride")(null)}>Go back to the modelled price ${eur(a.val.modelled)}</button>`
            : html`<p class="muted small">Modelled: as-is ${eur(a.val.asIs)} plus ${eur(a.val.modelled - a.val.asIs)} from the renovations you switched on.</p>`}
          <${Slider} id="months" label="Months you hold it" value=${d.months} min=${1} max=${18} step=${1} format=${(v) => `${v} mo`} onChange=${set("months")} />
          <${Slider} id="rate" label="Loan interest" value=${d.rate} min=${0} max=${10} step=${0.1} format=${(v) => `${v.toFixed(1)} %`} onChange=${set("rate")} />
          <${Slider} id="ltv" label="Loan share of price" value=${d.ltv} min=${0} max=${85} step=${5} format=${(v) => `${v} %`} onChange=${set("ltv")} />
          <${Slider} id="agent" label="Agent fee, excl. VAT" value=${d.agentPct} min=${0} max=${6} step=${0.1} format=${(v) => `${v.toFixed(1)} %`} onChange=${set("agentPct")} />
          <${Slider} id="target" label="Your target return" value=${Math.round(s.targetRoi * 100)} min=${0} max=${30} step=${1} format=${(v) => `${v} %`} onChange=${(v) => setState({ targetRoi: v / 100 })} />
          <${Segmented} id="tax" label="Who is buying" value=${d.taxProfile} onChange=${set("taxProfile")} options=${[["company", "Company (Oy)"], ["individual", "Private person"]]} />
          <div class="field-grid" key=${project.id}>
            ${isShare ? html`<${NumberField} id="debtShare" label="Velkaosuus (company loan share)" unit="€" value=${d.debtShare} onChange=${set("debtShare")} />` : null}
            <${NumberField} id="hoito" label="Hoitovastike" unit="€/mo" value=${d.hoitovastike} onChange=${set("hoitovastike")} />
            ${isShare ? html`<${NumberField} id="rahoitus" label="Rahoitusvastike" unit="€/mo" value=${d.rahoitusvastike} onChange=${set("rahoitusvastike")} />` : null}
            <${NumberField} id="utilities" label="Utilities and insurance" unit="€/mo" value=${d.utilities} onChange=${set("utilities")} />
            <${NumberField} id="asIs" label="Value as it is today" unit="€" value=${project.market.asIs} onChange=${(v) => updateProject(project.id, (p) => ({ market: { ...p.market, asIs: v, source: "Your estimate", date: new Date().toISOString().slice(0, 10) } }))} />
            <${NumberField} id="ceiling" label="Top price in the area" unit="€/m²" value=${project.market.ceilingPerM2} onChange=${(v) => updateProject(project.id, (p) => ({ market: { ...p.market, ceilingPerM2: v } }))} />
          </div>
          <${Source} source=${project.market.source} date=${project.market.date} />
          ${project.market.url ? html`<a class="small" href=${project.market.url} target="_blank" rel="noopener noreferrer">Open the source</a>` : null}
          <${OfficialPrices} project=${project} />
          <${MarketCheck} project=${project} />
        </section>

        <div class="money-main">
          ${project.actual && a.actual ? html`
            <section class="card actual">
              <h2>How it actually went</h2>
              <p>Sold for <b>${eur(project.actual.sale)}</b> after ${num(project.actual.months)} months. Profit after tax <b class=${a.actual.profit < 0 ? "bad" : "good"}>${eur(a.actual.profit)}</b> (${pct(a.actual.roi)}), ${signed(a.actual.profit - e.profit)} against the plan.</p>
            </section>` : null}
          <${Waterfall} r=${e} />
          <${Scenarios} a=${a} />
          <${Heatmap} project=${project} a=${a} />
          <${Payoff} project=${project} plan=${plan} prices=${s.prices} />
          <section class="card">
            <h2>Risks to check</h2>
            <ul class="risks">
              ${a.risks.map((r) => html`<li class=${r.severity}><span class="severity">${r.severity}</span><div><b>${r.title}</b><p>${r.detail}</p></div></li>`)}
              ${a.risks.length ? null : html`<li class="info"><div><p>No flags from these rules. Still read the isännöitsijäntodistus.</p></div></li>`}
            </ul>
          </section>
          ${project.comps?.length ? html`
            <section class="card">
              <h2>Comparable sales</h2>
              <div class="scroll"><table>
                <thead><tr><th>Address</th><th>m²</th><th>Price</th><th>€/m²</th><th>Sold</th></tr></thead>
                <tbody>${project.comps.map((c) => html`<tr><td>${c.street}</td><td>${num(c.area)}</td><td>${eur(c.price)}</td><td>${eur(c.price / c.area)}</td><td>${day(c.date)}</td></tr>`)}</tbody>
              </table></div>
              <${Source} source=${project.market.source} date=${project.market.date} />
            </section>` : null}
          <section class="card">
            <h2>Tax rates used</h2>
            <ul class="rates">${Object.values(RATES).map((r) => html`<li><span>${r.label}</span><b>${r.value} ${r.unit}</b><${Source} source=${r.source} date=${r.date} /></li>`)}</ul>
            ${project.pts?.length ? html`<p class="muted small">Housing company plan: ${project.pts.map((m) => `${maintenanceName(m.kind)} ${m.year}`).join(", ")}.</p>` : null}
          </section>
          <${Disclaimer} />
          <button type="button" class="link" onClick=${resetDemo}>Reset the demo data</button>
        </div>
      </div>
    </div>`;
}

function Waterfall({ r }) {
  const steps = [
    ["Sale price", r.sale, "total"],
    ["Purchase price", -r.purchase],
    ["Company loan share", -r.debt],
    ["Transfer tax and fees", -(r.transferTax + r.otherBuy)],
    ["Renovation incl. VAT", -r.renovation],
    ["Holding costs", -r.holding],
    ["Selling costs", -r.selling],
    ["Tax", -r.tax],
    ["Profit after tax", r.profit, "result"],
  ].filter(([, v, kind]) => kind || Math.abs(v) >= 1);
  let running = 0;
  const bars = steps.map(([label, value, kind]) => {
    const from = kind ? 0 : running + value;
    const to = kind ? value : running;
    if (kind !== "result") running += value;
    return { label, value, kind, lo: Math.min(from, to), hi: Math.max(from, to) };
  });
  const min = Math.min(0, ...bars.map((b) => b.lo));
  const span = Math.max(...bars.map((b) => b.hi)) - min;
  return html`
    <section class="card">
      <h2>Where the money goes</h2>
      <ol class="waterfall">
        ${bars.map((b) => html`
          <li class=${b.kind || "cost"}>
            <span>${b.label}</span>
            <span class="bar-track"><i class=${b.kind === "result" && b.value < 0 ? "negative" : ""} style=${`left:${((b.lo - min) / span) * 100}%;width:${Math.max(0.4, ((b.hi - b.lo) / span) * 100)}%`}></i></span>
            <b>${eur(b.value)}</b>
          </li>`)}
      </ol>
    </section>`;
}

function Scenarios({ a }) {
  const cols = [["Worst", a.scenarios.worst], ["Expected", a.scenarios.expected], ["Best", a.scenarios.best]];
  const rows = [["Sale price", "sale"], ["Renovation", "renovation"], ["Holding", "holding"], ["Total cost", "totalCost"], ["Tax", "tax"], ["Profit after tax", "profit"]];
  return html`
    <section class="card">
      <h2>Three scenarios</h2>
      <div class="scroll"><table class="scenarios">
        <thead><tr><th></th>${cols.map(([n]) => html`<th>${n}</th>`)}</tr></thead>
        <tbody>
          ${rows.map(([label, key]) => html`<tr class=${key === "profit" ? "strong" : ""}><th>${label}</th>${cols.map(([, r]) => html`<td class=${key === "profit" ? (r.profit < 0 ? "bad" : "good") : ""}>${eur(r[key])}</td>`)}</tr>`)}
          <tr><th>Return</th>${cols.map(([, r]) => html`<td>${pct(r.roi)}</td>`)}</tr>
          <tr><th>Months</th>${cols.map(([, r]) => html`<td>${r.months}</td>`)}</tr>
        </tbody>
      </table></div>
      <p class="muted small">Worst: sale −8 %, renovation at the top of the range, 3 months longer, interest +1 point. Best: sale +5 %, low end of the range, 1 month shorter.</p>
    </section>`;
}

function Heatmap({ project, a }) {
  const steps = [-0.08, -0.04, 0, 0.04, 0.08];
  const grid = steps.map((dp) => steps.map((ds) => analyzeDeal(project, { ...a.base, price: project.deal.price * (1 + dp), sale: a.val.sale * (1 + ds) }).profit));
  const max = Math.max(1, ...grid.flat().map(Math.abs));
  return html`
    <section class="card">
      <h2>Profit if the prices move</h2>
      <p class="muted small">Rows: what you pay. Columns: what you sell for.</p>
      <div class="scroll"><table class="heatmap">
        <thead><tr><th>Buy \\ Sell</th>${steps.map((ds) => html`<th>${eur(a.val.sale * (1 + ds))}</th>`)}</tr></thead>
        <tbody>
          ${grid.map((row, i) => html`<tr><th>${eur(project.deal.price * (1 + steps[i]))}</th>${row.map((v, j) => html`
            <td class=${i === 2 && j === 2 ? "current" : ""} style=${`--heat:${Math.round((Math.abs(v) / max) * 55)}%;--tone:var(${v < 0 ? "--heat-bad" : "--heat-good"})`}>${eur(v)}</td>`)}</tr>`)}
        </tbody>
      </table></div>
    </section>`;
}

function Payoff({ project, plan, prices }) {
  const rows = payoff(project, plan, prices, NOW_YEAR);
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.net)));
  return html`
    <section class="card">
      <h2>Which renovations pay off</h2>
      <p class="muted small">Value added minus cost for each job. Tick to include it. Value added is a modelling assumption, not an appraisal.</p>
      <ul class="payoff">
        ${rows.map((r) => html`
          <li key=${project.id + r.roomId + r.pkg}>
            <label for=${`pay-${r.roomId}-${r.pkg}`}>
              <input id=${`pay-${r.roomId}-${r.pkg}`} type="checkbox" checked=${r.active} onChange=${(ev) => updateProject(project.id, { scope: setPackage(project.scope, r.roomId, r.pkg, ev.target.checked ? r.tier : "off") })} />
              <span>${r.name}<small>${r.roomName} · costs ${eur(r.cost)}, adds ${eur(r.value)}</small></span>
            </label>
            <span class="diverging" aria-hidden="true"><i class=${r.net < 0 ? "neg" : "pos"} style=${`width:${(Math.abs(r.net) / max) * 50}%`}></i></span>
            <b class=${r.net < 0 ? "bad" : "good"}>${signed(r.net)}</b>
          </li>`)}
      </ul>
    </section>`;
}
