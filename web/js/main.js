// App shell and navigation.
import { Component, render, useEffect, useState } from "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js";
import { getState, setState, useStore, currentProject } from "./store.js";
import { html } from "./ui.js";
import { StudioView } from "./views/studio.js";
import { MoneyView } from "./views/money.js";
import { PortfolioView } from "./views/portfolio.js";
import { ReportView } from "./views/report.js";
import { PricesView } from "./views/prices.js";
import { Assistant } from "./views/assistant.js";
import { capability } from "./claude.js";

const ROUTES = { studio: ["3D studio", StudioView], money: ["Money", MoneyView], report: ["Client report", ReportView], portfolio: ["Portfolio", PortfolioView], prices: ["Prices", PricesView] };
const routeFromHash = () => (ROUTES[location.hash.slice(1)] ? location.hash.slice(1) : "studio");

function appIcon() {
  const canvas = Object.assign(document.createElement("canvas"), { width: 256, height: 256 });
  const g = canvas.getContext("2d");
  g.fillStyle = "#0f5c55";
  g.beginPath();
  g.roundRect(8, 8, 240, 240, 56);
  g.fill();
  g.strokeStyle = "#fff";
  g.lineWidth = 16;
  g.lineJoin = "round";
  g.stroke(new Path2D("M64 184V100L128 52l64 48v84h-42v-44h-44v44z"));
  return canvas.toDataURL("image/png");
}

/** In the Claude desktop app this page can be installed as an app with its own window. */
function useInstall() {
  const [install, setInstall] = useState(null);
  useEffect(() => {
    capability("desktop").then(async (desktop) => {
      desktop?.app?.dock?.setIcon(appIcon()).catch(() => {});
      if ((await desktop?.install?.state().catch(() => null)) === "available") setInstall(() => desktop.install);
    });
  }, []);
  if (!install) return null;
  return () => install.request().then((result) => result === "installed" && setInstall(null), console.warn);
}

/** If a page breaks, say so and offer a way on instead of leaving an empty screen. */
class Safe extends Component {
  constructor() {
    super();
    this.state = { broken: false };
  }
  componentDidCatch(error) {
    console.error(error);
    this.setState({ broken: true });
  }
  render({ children }, { broken }) {
    if (!broken) return children;
    return html`<div class="page trouble" role="alert">
      <h1>This page stopped working</h1>
      <p class="muted">Your projects and changes are saved in this browser.</p>
      <div class="row"><button type="button" class="primary" onClick=${() => location.reload()}>Reload</button><button type="button" onClick=${() => this.setState({ broken: false })}>Try without reloading</button></div>
    </div>`;
  }
}

function App() {
  const s = useStore();
  const [route, setRoute] = useState(routeFromHash());
  useEffect(() => {
    const change = () => {
      setRoute(routeFromHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const install = useInstall();
  const View = ROUTES[route][1];
  const project = currentProject();

  return html`
    <header class="topbar">
      <a class="brand" href="#studio">
        <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><rect width="24" height="24" rx="6" fill="var(--accent)" /><path d="M6 17V9.5L12 5l6 4.5V17h-4v-4h-4v4z" fill="none" stroke="var(--accent-ink)" stroke-width="1.7" stroke-linejoin="round" /></svg>
        FlipWise
        <span class="demo-chip" title="All properties, companies and sales in this demo are fictional">Demo data</span>
      </a>
      <nav aria-label="Main">${Object.entries(ROUTES).map(([key, [label]]) => html`<a href=${`#${key}`} class=${route === key ? "on" : ""} aria-current=${route === key ? "page" : null}>${label}</a>`)}</nav>
      <div class="top-actions">
        <label class="visually-hidden" for="project-select">Project</label>
        <select id="project-select" value=${project.id} onChange=${(e) => setState({ currentId: e.target.value, room: null, view: "dollhouse" })}>
          ${s.projects.map((p) => html`<option value=${p.id}>${p.name}</option>`)}
        </select>
        ${install ? html`<button type="button" onClick=${install}>Install as app</button>` : null}
        <button type="button" class="primary" aria-expanded=${s.assistant} onClick=${() => setState({ assistant: !getState().assistant })}>Ask AI</button>
      </div>
    </header>
    <main class=${s.assistant ? "with-assistant" : ""}><${Safe} key=${route === "report" ? `report-${project.id}` : route}><${View} /></${Safe}></main>
    ${s.assistant ? html`<${Assistant} />` : null}`;
}

// Keep where the viewer was when a new version of the page is published.
const start = (saved) => {
  if (saved?.ui) setState(saved.ui);
  const root = document.getElementById("app");
  root.textContent = "";
  window.__flipwiseStarted = true;
  render(html`<${App} />`, root);
};
window.claude?.hot?.snapshot?.(() => {
  const { view, mode, room, assistant } = getState();
  return { ui: { view, mode, room, assistant } };
});
if (window.claude?.hot?.ready) window.claude.hot.ready(start);
else start(window.claude?.hot?.data);
