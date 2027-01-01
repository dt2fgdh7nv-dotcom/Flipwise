// Formatting and small shared components.
import { html, useEffect, useState } from "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js";
import { assetsReady, loadAssets } from "./assets.js";
import { afterPlan } from "./layout.js";
export { html };

const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
export const eur = (n) => money.format(Math.round(n) || 0);
export const signed = (n) => (n > 0 ? "+" : "") + eur(n);
/** True once the photographed materials and furniture are in; redraws the view that uses it. */
export function useDetail() {
  const [detail, setDetail] = useState(assetsReady());
  useEffect(() => {
    let here = true;
    loadAssets().then((ok) => here && setDetail(ok || null));
    return () => { here = false; };
  }, []);
  return detail;
}

export const pct = (f, digits = 1) => `${(f * 100).toFixed(digits)} %`;
export const num = (n) => new Intl.NumberFormat("en-IE", { maximumFractionDigits: 1 }).format(n);
export const day = (d) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(d));

export const DISCLAIMER = "Estimates only — verify with a tax advisor, isännöitsijä, and licensed professionals.";

export const Disclaimer = () => html`<p class="disclaimer">${DISCLAIMER}</p>`;

export const Source = ({ source, date }) => html`<span class="source">Source: ${source}${date ? ` · ${day(date)}` : ""}</span>`;

export const Segmented = ({ id, label, options, value, onChange }) => html`
  <div class="segmented" role="group" aria-label=${label}>
    ${options.map(([key, text]) => html`<button type="button" id=${`${id}-${key}`} class=${value === key ? "on" : ""} aria-pressed=${value === key} onClick=${() => onChange(key)}>${text}</button>`)}
  </div>`;

export const Stat = ({ label, value, sub, tone }) => html`
  <div class=${`stat ${tone || ""}`}>
    <span class="stat-label">${label}</span>
    <strong class="stat-value">${value}</strong>
    ${sub ? html`<span class="stat-sub">${sub}</span>` : null}
  </div>`;

/** Number field that keeps what you type and reports valid numbers. */
export function NumberField({ id, label, value, onChange, unit, step = 1, min = 0, hint }) {
  const [text, setText] = useState(null);
  return html`
    <label class="field" for=${id}>
      <span>${label}</span>
      <span class="unit">
        <input id=${id} type="number" inputmode="decimal" step=${step} min=${min} value=${text ?? value}
          onInput=${(e) => {
            setText(e.target.value);
            const n = Number(e.target.value);
            if (e.target.value !== "" && Number.isFinite(n) && n >= min) onChange(n);
          }}
          onBlur=${() => setText(null)} />
        ${unit ? html`<i>${unit}</i>` : null}
      </span>
      ${hint ? html`<small>${hint}</small>` : null}
    </label>`;
}

export function Slider({ id, label, value, min, max, step, onChange, format }) {
  return html`
    <label class="slider" for=${id}>
      <span><span>${label}</span><output>${format(value)}</output></span>
      <input id=${id} type="range" min=${min} max=${max} step=${step} value=${value} onInput=${(e) => onChange(Number(e.target.value))} />
    </label>`;
}

/** Top-down plan drawing used as a thumbnail. */
export function MiniPlan({ project }) {
  const plan = afterPlan(project);
  const depth = Math.max(...plan.rooms.map((r) => r.z + r.d));
  return html`
    <svg class="mini-plan" viewBox=${`-0.2 -0.2 ${plan.width + 0.4} ${depth + 0.4}`} role="img" aria-label=${`Floor plan of ${project.name}`}>
      ${plan.rooms.map((r) => html`<rect x=${r.x} y=${r.z} width=${r.w} height=${r.d} class=${`mini-${r.type} ${Object.keys(project.scope[r.id] || {}).length ? "renovated" : ""}`} />`)}
    </svg>`;
}
