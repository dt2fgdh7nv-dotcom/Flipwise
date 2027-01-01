// Client report as a PDF. jsPDF loads only when someone asks for a download.
import { CERTS } from "./catalog.js";
import { RATES } from "./engine.js";
import { attempt } from "./retry.js";
import { DISCLAIMER, eur, pct, num, day } from "./ui.js";

const JSPDF = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";

function loadJsPdf() {
  if (window.jspdf) return Promise.resolve(window.jspdf.jsPDF);
  return attempt(() => new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = JSPDF;
    script.onload = () => resolve(window.jspdf.jsPDF);
    script.onerror = () => (script.remove(), reject(new Error("Could not load the PDF library")));
    document.head.appendChild(script);
  }));
}

export async function buildReport({ project, a, pictures, note = "Renovation prices: provisional estimates" }) {
  const JsPDF = await loadJsPdf();
  const doc = new JsPDF({ unit: "mm", format: "a4" });
  const W = 210, M = 16;
  let y = M;
  const clean = (t) => String(t).replace(/\u2212/g, "-").replace(/\u00a0/g, " ");
  const room = (need) => {
    if (y + need > 282) {
      doc.addPage();
      y = M;
    }
  };
  const text = (value, { size = 10, bold = false, color = [32, 44, 42], gap = 1.5, x = M, width = W - 2 * M } = {}) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(clean(value), width);
    const h = lines.length * size * 0.42;
    room(h);
    doc.text(lines, x, y + size * 0.35);
    y += h + gap;
  };
  const row = (label, values, { bold = false } = {}) => {
    room(6);
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(32, 44, 42);
    doc.text(clean(label), M, y + 3.5);
    values.forEach((v, i) => doc.text(clean(v), W - M - (values.length - 1 - i) * 34, y + 3.5, { align: "right" }));
    doc.setDrawColor(220, 226, 224);
    doc.line(M, y + 5.2, W - M, y + 5.2);
    y += 6;
  };
  const heading = (t) => {
    room(16);
    y += 4;
    text(t, { size: 13, bold: true, color: [15, 92, 85], gap: 2.5 });
  };

  text("FlipWise", { size: 10, bold: true, color: [15, 92, 85] });
  text(project.name, { size: 20, bold: true });
  text(`${[project.street, project.postal, project.city].filter(Boolean).join(", ")} · ${num(project.area)} m² · ${project.layout} · built ${project.buildYear}`, { color: [90, 106, 103] });
  text(`Deal report, ${day(new Date())}${project.demo ? " · Demo data, fictional property" : ""}`, { size: 9, color: [90, 106, 103], gap: 4 });

  if (pictures) {
    const w = (W - 2 * M - 4) / 2, h = (w * 780) / 1200;
    doc.addImage(pictures.before, "JPEG", M, y, w, h);
    doc.addImage(pictures.after, "JPEG", M + w + 4, y, w, h);
    y += h + 1;
    text("Today (left) and after renovation (right). Illustrative model, not a survey drawing.", { size: 8, color: [90, 106, 103], gap: 3 });
  }

  const e = a.expected;
  heading("Numbers");
  row("", ["Worst", "Expected", "Best"], { bold: true });
  const s = [a.scenarios.worst, e, a.scenarios.best];
  row("Sale price (debt-free)", s.map((r) => eur(r.sale)));
  row("Purchase incl. loan share and transfer tax", s.map((r) => eur(r.acquisition)));
  row("Renovation incl. VAT", s.map((r) => eur(r.renovation)));
  row("Holding costs", s.map((r) => eur(r.holding)));
  row("Selling costs", s.map((r) => eur(r.selling)));
  row("Tax", s.map((r) => eur(r.tax)));
  row("Profit after tax", s.map((r) => eur(r.profit)), { bold: true });
  row("Return on total cost", s.map((r) => pct(r.roi)));
  if (a.actual) text(`Actual outcome: sold for ${eur(project.actual.sale)}, profit after tax ${eur(a.actual.profit)}.`, { bold: true });

  heading("Renovation plan");
  const vat = 1 + RATES.vat.value / 100;
  const rooms = [...new Set(a.est.groups.map((g) => g.roomName))];
  for (const name of rooms) {
    const groups = a.est.groups.filter((g) => g.roomName === name);
    const label = `${name}: ${groups.map((g) => `${g.name.toLowerCase()}${g.pkg === "layout" || g.pkg === "appliances" ? "" : ` (${g.tier})`}`).join(", ")}`;
    const cost = eur(groups.reduce((sum, g) => sum + g.total, 0) * vat);
    doc.setFontSize(9.5);
    const lines = doc.splitTextToSize(clean(label), W - 2 * M - 30);
    room(lines.length * 4.2 + 2);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(32, 44, 42);
    doc.text(lines, M, y + 3.5);
    doc.text(cost, W - M, y + 3.5, { align: "right" });
    y += lines.length * 4.2 + 2;
    doc.line(M, y - 0.6, W - M, y - 0.6);
  }
  if (a.est.auto.lines.length) row(`Whole home: ${a.est.auto.lines.map((l) => l.name.toLowerCase()).join(", ")}`, [eur(a.est.auto.total * vat)]);
  row("Reserve for surprises, 10 %", [eur(a.expected.renovation - a.est.total * vat)]);
  row("Total incl. VAT", [eur(a.expected.renovation)], { bold: true });
  if (a.est.certs.length) text(`Professionals required: ${a.est.certs.map((c) => CERTS[c].label).join(", ")}.`, { size: 9 });

  heading("Risks to check");
  for (const r of a.risks) {
    text(r.title, { bold: true, gap: 0.5 });
    text(r.detail, { size: 9, color: [90, 106, 103], gap: 2 });
  }

  heading("Basis");
  text(`Market value: ${project.market.source}, ${day(project.market.date)}. ${note}.`, { size: 9 });
  text(`Transfer tax ${project.ownership === "real" ? RATES.transferReal.value : RATES.transferShare.value} %, corporate tax ${RATES.corporate.value} %, capital income tax ${RATES.capitalLow.value}/${RATES.capitalHigh.value} %, VAT ${RATES.vat.value} % (Vero.fi).`, { size: 9 });
  text(DISCLAIMER, { size: 9, bold: true, color: [138, 90, 0] });
  return doc.output("blob");
}
