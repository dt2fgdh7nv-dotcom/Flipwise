// The 3D part is its own download, so the numbers and menus work before it arrives.
// The single-file build swaps this module for one that has both parts inside.
import { again, attempt } from "./retry.js";

const part = (path) => {
  let loading = null;
  return () => (loading ??= attempt((n) => import(again(new URL(path, import.meta.url).href, n))).catch((error) => {
    loading = null;
    throw error;
  }));
};
export const load3D = part("./three-d.js");
export const loadTracer = part("../vendor/pathtracer.js");
