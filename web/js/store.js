// App state. Projects and price edits are remembered in this browser only.
import { useState, useEffect } from "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js";
import { demoProjects } from "./data.js";
import { todayPlan, afterPlan } from "./layout.js";
import { analyze } from "./engine.js";

const KEY = "flipwise.demo.v1";
export const NOW_YEAR = new Date().getFullYear();

function fresh() {
  return { projects: demoProjects(), currentId: "kallio", prices: {}, targetRoi: 0.1 };
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.projects?.length) return { ...fresh(), ...saved };
  } catch { /* storage unavailable or damaged: start from the demo */ }
  return fresh();
}

let state = { ...load(), view: "dollhouse", mode: "compare", room: null, assistant: false, editing: "after", editor: "rooms" };
const listeners = new Set();

export const getState = () => state;

export function setState(patch) {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  try {
    const { projects, currentId, prices, targetRoi } = state;
    localStorage.setItem(KEY, JSON.stringify({ projects, currentId, prices, targetRoi }));
  } catch { /* private window */ }
  listeners.forEach((l) => l());
}

export function resetDemo() {
  setState({ ...fresh(), room: null });
}

export function useStore() {
  const [, force] = useState(0);
  useEffect(() => {
    const listener = () => force((n) => n + 1);
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, []);
  return state;
}

export const currentProject = () => state.projects.find((p) => p.id === state.currentId) || state.projects[0];

export function updateProject(id, change) {
  setState((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, ...(typeof change === "function" ? change(p) : change) } : p)) }));
}
export const updateDeal = (id, patch) => updateProject(id, (p) => ({ deal: { ...p.deal, ...patch } }));

/** Layout + every number for a project, recomputed only when its inputs change. */
const cache = new WeakMap();
export function model(project, prices = state.prices) {
  let entry = cache.get(project);
  if (!entry || entry.prices !== prices) {
    const today = todayPlan(project);
    const plan = afterPlan(project);
    entry = { prices, plan, today, a: analyze(project, plan, prices, NOW_YEAR, today) };
    cache.set(project, entry);
  }
  return entry;
}

export function go(route) {
  location.hash = route;
}
