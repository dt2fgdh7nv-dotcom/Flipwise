// "Check today's prices" and "Check today's market": search, review, then apply.
import { useEffect, useRef, useState } from "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js";
import { ITEMS, TIER_LABEL } from "../catalog.js";
import { GROUPS, wanted, pricePrompt, priceChanges, applyPrices, marketPrompt, marketResult, today } from "../live.js";
import { capability } from "../claude.js";
import { setState, updateProject, useStore, model, currentProject } from "../store.js";
import { BELOW_AVERAGE, STATFIN, TOP_ABOVE_AVERAGE, officialMarket, officialPrice } from "../statfin.js";
import { html, eur, num, pct, day, Source } from "../ui.js";

const explain = (e) =>
  e?.code === "rate_limited" ? "Too many requests, or your Claude usage limit is reached. Try again later."
  : ["not_granted", "sampling_disabled", "not_declared", "capability_disabled", "capability_removed"].includes(e?.code) ? "AI is not allowed for this page. Reload and choose Allow when asked."
  : e?.code === "cancelled" ? "Stopped."
  : "The search did not finish. Please try again.";

/** null while loading, false when there is no web search here, otherwise the sample function. */
function useWebSearch() {
  const [search, setSearch] = useState(null);
  useEffect(() => {
    capability("sample").then(async (sample) => {
      const limits = sample && (await sample.limits().catch(() => null));
      setSearch(() => (limits?.webSearch ? sample : false));
    });
  }, []);
  return search;
}

function useSearch() {
  const [state, setLocal] = useState({ busy: false, message: "", result: null });
  const abort = useRef(null);
  useEffect(() => () => abort.current?.abort(), []);
  const run = async (work) => {
    abort.current = new AbortController();
    setLocal({ busy: true, message: "", result: null });
    try {
      const result = await work(abort.current.signal);
      setLocal({ busy: false, message: "", result });
    } catch (e) {
      console.warn(e);
      setLocal({ busy: false, message: explain(e), result: null });
    }
  };
  return { ...state, run, stop: () => abort.current?.abort(), set: setLocal };
}

const unavailable = html`<p class="muted small">Live checks work when the app is opened on claude.ai, where Claude can search the web. In this copy you can type prices yourself.</p>`;

export function PriceCheck() {
  const s = useStore();
  const project = currentProject();
  const sample = useWebSearch();
  const search = useSearch();
  const [group, setGroup] = useState("plan");
  const rows = wanted(group, model(project).a.est);
  const changes = search.result;

  const check = () =>
    search.run(async (signal) => {
      const reply = await sample.json(pricePrompt(rows, s.prices), { signal, webSearch: true, cache: false });
      return priceChanges(reply, rows, s.prices);
    });
  const toggle = (id) => search.set({ busy: false, message: "", result: changes.map((c) => (c.id === id ? { ...c, use: !c.use } : c)) });
  const apply = () => {
    setState({ prices: applyPrices(s.prices, changes) });
    search.set({ busy: false, message: `Updated ${changes.filter((c) => c.use).length} prices. Every estimate now uses them.`, result: null });
  };

  return html`
    <section class="card live">
      <h2>Check today's prices</h2>
      <p class="muted">Claude searches Finnish shops and price guides, and shows you each figure with its source before anything changes.</p>
      ${sample === false ? unavailable : html`
        <div class="row">
          <label>What to check <select id="price-group" value=${group} onChange=${(e) => setGroup(e.target.value)}>
            ${Object.entries(GROUPS).map(([key, g]) => html`<option value=${key}>${g.label}</option>`)}
          </select></label>
          <button type="button" class="primary" id="check-prices" disabled=${!sample || search.busy || !rows.length} onClick=${check}>${search.busy ? "Searching…" : `Check ${rows.length} prices`}</button>
          ${search.busy ? html`<button type="button" onClick=${search.stop}>Stop</button>` : null}
        </div>
        <p class="muted small">${search.busy ? "This can take a minute or two." : "Uses your own Claude usage."}</p>`}
      ${search.message ? html`<p class="notice" role="status">${search.message}</p>` : null}
      ${changes && !changes.length ? html`<p class="notice">No prices with a source were found. Nothing was changed.</p>` : null}
      ${changes?.length ? html`
        <div class="scroll"><table class="changes">
          <thead><tr><th></th><th>Job</th><th>Now, incl. VAT</th><th>Found</th><th>Source</th></tr></thead>
          <tbody>${changes.map((c) => html`
            <tr key=${c.id}>
              <td><input type="checkbox" aria-label=${`Use new price for ${c.name}`} checked=${c.use} onChange=${() => toggle(c.id)} /></td>
              <td>${c.name}<small>${[ITEMS[c.code].flat ? "" : TIER_LABEL[c.tier], c.note].filter(Boolean).join(" · ")}</small></td>
              <td>${eur(c.old)}</td>
              <td><b>${eur(c.next)}</b>${c.far ? html`<small class="bad">Very different. Check the page.</small>` : null}</td>
              <td><a href=${c.url} target="_blank" rel="noopener noreferrer">${c.source}</a></td>
            </tr>`)}</tbody>
        </table></div>
        <div class="row">
          <button type="button" class="primary" id="apply-prices" onClick=${apply}>Use the ticked prices</button>
          <button type="button" onClick=${() => search.set({ busy: false, message: "", result: null })}>Discard</button>
        </div>
        <p class="muted small">${changes.length} of ${rows.length} found on ${day(today())}. Web prices can be wrong or out of date: open a few sources before relying on them.</p>` : null}
    </section>`;
}

/** Official averages for the postal code. Part of the app's own data, so this works everywhere, offline too. */
export function OfficialPrices({ project }) {
  const o = officialPrice(project);
  if (!o) return html`<p class="muted small">${project.postal ? `Statistics Finland has no published price for ${project.postal}.` : "Add a postal code to see official sale prices."}</p>`;
  const market = officialMarket(project);
  const own = project.market.asIs / project.area;
  const gap = own / o.perM2 - 1;
  return html`
    <div class="found" id="official">
      <p><b>Official sale prices</b></p>
      <p><b>${eur(o.perM2)}/m²</b> on average for ${o.kind} in ${o.place}.</p>
      <p class="muted small">${num(o.sales)} sales in ${o.year}, average ${eur(o.average)}/m²${o.quarter ? `, moved ${o.change > 0 ? "up" : "down"} ${Math.abs(o.change)} % with the city's prices to ${o.quarter}` : ""}.${o.few ? " Few sales, so treat it as rough." : ""}${o.spread ? ` Half of all ${project.type === "rowhouse" ? "terraced houses" : "flats"} in ${project.city} sold for ${eur(o.spread[0])} to ${eur(o.spread[2])}/m².` : ""}</p>
      <p class="small">Your value as it is today is ${eur(own)}/m², ${Math.abs(gap) < 0.01 ? "the same as" : `${pct(Math.abs(gap), 0)} ${gap > 0 ? "above" : "below"}`} that average.</p>
      <div class="row"><button type="button" id="use-official" onClick=${() => updateProject(project.id, (p) => ({ market: { ...p.market, ...market } }))}>Use ${eur(market.asIs)} as it is, ${eur(market.ceilingPerM2)}/m² at the top</button></div>
      <p class="muted small">Assumes a home needing renovation sells ${Math.round(BELOW_AVERAGE * 100)} % under the average and a top one ${Math.round(TOP_ABOVE_AVERAGE * 100)} % over.</p>
      <${Source} source=${STATFIN.name} date=${STATFIN.fetched} />
    </div>`;
}

export function MarketCheck({ project }) {
  const sample = useWebSearch();
  const search = useSearch();
  const found = search.result;
  useEffect(() => search.set({ busy: false, message: "", result: null }), [project.id]);

  const check = () =>
    search.run(async (signal) => {
      const reply = await sample.json(marketPrompt(project), { signal, webSearch: true, cache: false });
      const result = marketResult(reply, project);
      return result || { none: true };
    });
  const apply = () => {
    updateProject(project.id, (p) => ({
      market: {
        ...p.market,
        ...(found.asIs ? { asIs: found.asIs } : {}),
        ...(found.renovatedPerM2 ? { ceilingPerM2: found.renovatedPerM2 } : {}),
        source: `Web check: ${found.sources[0].title}${found.period ? `, ${found.period}` : ""}`,
        url: found.sources[0].url,
        date: today(),
      },
    }));
    search.set({ busy: false, message: "Updated the market figures.", result: null });
  };

  return html`
    <div class="market-check">
      ${sample === false ? unavailable : html`
        <div class="row">
          <button type="button" id="check-market" disabled=${!sample || search.busy} onClick=${check}>${search.busy ? "Searching…" : "Check today's market"}</button>
          ${search.busy ? html`<button type="button" onClick=${search.stop}>Stop</button>` : null}
        </div>`}
      ${search.message ? html`<p class="notice" role="status">${search.message}</p>` : null}
      ${found?.none ? html`<p class="notice">No sourced figure was found for this area. Nothing was changed.</p>` : null}
      ${found && !found.none ? html`
        <div class="found">
          ${found.asIs ? html`<p>Older home: <b>${eur(found.asIsPerM2)}/m²</b>, so about <b>${eur(found.asIs)}</b> as it is.</p>` : null}
          ${found.renovatedPerM2 ? html`<p>Renovated: <b>${eur(found.renovatedPerM2)}/m²</b> (used as the top price in the area).</p>` : null}
          <p class="muted small">${found.period} ${found.note}</p>
          <ul>${found.sources.map((x) => html`<li><a href=${x.url} target="_blank" rel="noopener noreferrer">${x.title}</a></li>`)}</ul>
          <div class="row">
            <button type="button" class="primary" id="apply-market" onClick=${apply}>Use these figures</button>
            <button type="button" onClick=${() => search.set({ busy: false, message: "", result: null })}>Discard</button>
          </div>
        </div>` : null}
    </div>`;
}
