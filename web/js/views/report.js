// A clean client view of one project, with before/after pictures and a PDF download.
import { useEffect, useState } from "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js";
import { CERTS } from "../catalog.js";
import { RATES } from "../engine.js";
import { buildReport } from "../pdf.js";
import { load3D } from "../load3d.js";
import { priceNote } from "../live.js";
import { capability } from "../claude.js";
import { model, useStore, currentProject } from "../store.js";
import { html, eur, pct, num, day, Stat, Source, Disclaimer } from "../ui.js";

export function ReportView() {
  const s = useStore();
  const project = currentProject();
  const { plan, today, a } = model(project);
  const [pictures, setPictures] = useState(undefined); // undefined while they are being made, null when 3D doesn't work
  useEffect(() => {
    let here = true;
    load3D().then(({ studio }) => studio().pictures(plan, project, today)).catch((error) => (console.warn(error), null)).then((made) => here && setPictures(made));
    return () => { here = false; };
  }, [project]);
  const [downloads, setDownloads] = useState(undefined);
  const [status, setStatus] = useState("");
  useEffect(() => { capability("downloads").then(setDownloads); }, []);
  const vat = 1 + RATES.vat.value / 100;

  async function download() {
    setStatus("Building the PDF…");
    try {
      const data = await buildReport({ project, a, pictures, note: priceNote(a.est.lines, s.prices) });
      await downloads.save({ filename: `flipwise-${project.id}-report.pdf`, data });
      setStatus("PDF saved.");
    } catch (error) {
      setStatus(error?.code === "declined" ? "Download cancelled." : "The PDF could not be saved here. Try opening the page in a browser on claude.ai.");
    }
  }

  return html`
    <div class="page report">
      <header class="page-head">
        <div>
          <h1>${project.name}</h1>
          <p class="muted">${[project.street, project.postal, project.city].filter(Boolean).join(", ")} · ${num(project.area)} m² · ${project.layout} · built ${project.buildYear} · ${day(new Date())}</p>
        </div>
        ${downloads ? html`<button type="button" class="primary" disabled=${pictures === undefined} onClick=${download}>Download PDF</button>` : null}
      </header>
      ${status ? html`<p class="notice" role="status">${status}</p>` : null}
      ${downloads === null ? html`<p class="notice">PDF download works when this page is opened on claude.ai by someone signed in.</p>` : null}
      ${pictures ? html`
        <div class="pictures">
          <figure><img src=${pictures.before} alt="3D model of the home today" /><figcaption>Today</figcaption></figure>
          <figure><img src=${pictures.after} alt="3D model of the home after renovation" /><figcaption>After renovation</figcaption></figure>
        </div>` : pictures === undefined ? html`<div class="pictures waiting" role="status"><div>Drawing today…</div><div>Drawing after renovation…</div></div>` : null}
      <div class="kpis wide">
        <${Stat} label="Total investment" value=${eur(a.expected.totalCost)} sub="all costs" />
        <${Stat} label="Expected sale price" value=${eur(a.val.sale)} />
        <${Stat} label="Expected profit after tax" value=${eur(a.expected.profit)} tone=${a.expected.profit < 0 ? "bad" : "good"} />
        <${Stat} label="Return" value=${pct(a.expected.roi)} sub=${`over ${a.expected.months} months`} />
      </div>
      <section class="card">
        <h2>Renovation plan</h2>
        <div class="scroll"><table>
          <tbody>
            ${a.est.groups.map((g) => html`<tr><td>${g.roomName}</td><td>${g.name}</td><td>${g.pkg === "layout" || g.pkg === "appliances" ? "" : g.tier}</td><td>${eur(g.total * vat)}</td></tr>`)}
            ${a.est.auto.lines.length ? html`<tr><td>Whole home</td><td colspan="2">${a.est.auto.lines.map((l) => l.name).join(", ")}</td><td>${eur(a.est.auto.total * vat)}</td></tr>` : null}
            <tr><td colspan="3">Reserve for surprises, 10 %</td><td>${eur(a.expected.renovation - a.est.total * vat)}</td></tr>
            <tr class="strong"><td colspan="3">Total incl. VAT ${RATES.vat.value} %</td><td>${eur(a.expected.renovation)}</td></tr>
          </tbody>
        </table></div>
        ${a.est.certs.length ? html`<p class="muted small">Professionals required: ${a.est.certs.map((c) => CERTS[c].label).join(", ")}.</p>` : null}
      </section>
      <section class="card">
        <h2>Scenarios</h2>
        <div class="scroll"><table>
          <thead><tr><th></th><th>Worst</th><th>Expected</th><th>Best</th></tr></thead>
          <tbody>
            ${[["Sale price", "sale"], ["Total cost", "totalCost"], ["Profit after tax", "profit"]].map(([label, key]) => html`<tr><th>${label}</th>${["worst", "expected", "best"].map((k) => html`<td>${eur(a.scenarios[k][key])}</td>`)}</tr>`)}
          </tbody>
        </table></div>
      </section>
      <section class="card">
        <h2>Risks to check</h2>
        <ul class="risks">${a.risks.map((r) => html`<li class=${r.severity}><span class="severity">${r.severity}</span><div><b>${r.title}</b><p>${r.detail}</p></div></li>`)}</ul>
      </section>
      <${Source} source=${`Market value: ${project.market.source}. ${priceNote(a.est.lines, s.prices)}`} date=${project.market.date} />
      <${Disclaimer} />
    </div>`;
}
