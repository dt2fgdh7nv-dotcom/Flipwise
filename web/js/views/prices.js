// The price list every estimate uses. Edits apply to all projects in this browser.
import { useState } from "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js";
import { CERTS, ITEMS, PRICE_DATE, PRICE_SOURCE, TIERS, TIER_LABEL } from "../catalog.js";
import { RATES } from "../engine.js";
import { PriceCheck } from "./live.js";
import { setState, useStore } from "../store.js";
import { html, eur, day, Disclaimer } from "../ui.js";

export function PricesView() {
  const s = useStore();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const rows = Object.entries(ITEMS).filter(([, i]) => !q || i.name.toLowerCase().includes(q) || i.fi.toLowerCase().includes(q));

  const set = (code, tier, value) =>
    setState((st) => {
      const entry = { ...(st.prices[code] || {}) };
      if (value === "") delete entry[tier];
      else entry[tier] = Number(value);
      const prices = { ...st.prices, [code]: entry };
      if (!Object.keys(entry).length) delete prices[code];
      return { prices };
    });

  const cell = (code, item, t) => {
    const saved = s.prices[code]?.[t];
    const checked = typeof saved === "object" ? saved : null;
    return html`
      <input id=${`price-${code}-${t}`} aria-label=${`${item.name}, ${TIER_LABEL[t]}`} type="number" min="0" placeholder=${`${item[t][0]}–${item[t][1]}`} value=${checked ? checked.v : saved ?? ""} onChange=${(e) => set(code, t, e.target.value)} />
      ${checked ? html`<small><a href=${checked.url} target="_blank" rel="noopener noreferrer">${checked.source}</a> · ${day(checked.date)}</small>` : null}`;
  };

  return html`
    <div class="page">
      <header class="page-head">
        <div><h1>Price list</h1><p class="muted">Euros per unit, excluding VAT ${RATES.vat.value} %. Labour and materials together.</p></div>
        ${Object.keys(s.prices).length ? html`<button type="button" onClick=${() => setState({ prices: {} })}>Clear my prices</button>` : null}
      </header>
      <p class="notice">${PRICE_SOURCE}, ${day(PRICE_DATE)}. Type your own quote in any box to replace the estimate.</p>
      <${PriceCheck} />
      <label class="field search" for="price-search"><span>Search</span><input id="price-search" value=${query} onInput=${(e) => setQuery(e.target.value)} placeholder="tiling, laatoitus…" /></label>
      <div class="scroll card">
        <table class="price-table">
          <thead><tr><th>Job</th>${TIERS.map((t) => html`<th>${TIER_LABEL[t]}</th>`)}<th>Labour</th></tr></thead>
          <tbody>
            ${rows.map(([code, item]) => html`
              <tr key=${code}>
                <td><b>${item.name}</b><small lang="fi">${item.fi} · per ${item.unit}</small>${item.cert ? html`<span class="chip warn">${CERTS[item.cert].label}</span>` : null}</td>
                ${item.flat
                  ? html`<td colspan="3">${cell(code, item, "mid")}<small>Same at every level</small></td>`
                  : TIERS.map((t) => html`<td>${cell(code, item, t)}</td>`)}
                <td>${Math.round(item.labor * 100)} %</td>
              </tr>`)}
          </tbody>
        </table>
      </div>
      <${Disclaimer} />
    </div>`;
}
