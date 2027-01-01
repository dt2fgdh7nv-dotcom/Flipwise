// Everything that needs three.js, behind one door: a single 3D viewer that lives as long as the page does.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
import { Studio3D } from "./viewer.js";
export { startPhoto } from "./photo.js";

// The ray tracer is downloaded separately and has to use this same copy of three.js.
globalThis.__flipwiseThree = THREE;

let viewer = null;
/** The same viewer every time: each new one would cost a phone another few hundred megabytes. */
export function studio() {
  viewer ??= globalThis.__studio = new Studio3D();
  return viewer;
}
