// A ray-traced picture of what the 3D view is showing: real bounced light, soft shadows and reflections.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";

import { panorama } from "./assets.js";
import { createCleaner } from "./clean.js";

const emissiveCopies = new WeakMap();

/** In a ray-traced picture lamps really shine, and the ceiling doesn't need its fake glow. */
function photoMaterial(material, ceiling) {
  // One material per object: the tracer mixes them up when an object has several (here only wall tops differ).
  if (Array.isArray(material)) return photoMaterial(material[0], ceiling);
  if (!material.emissive || material.emissive.getHex() === 0) return material;
  if (!emissiveCopies.has(material)) {
    const copy = material.clone();
    if (ceiling) copy.emissive.set("#000000");
    else copy.emissiveIntensity = 3;
    emissiveCopies.set(material, copy);
  }
  return emissiveCopies.get(material);
}

/** The tracer needs to know which way a relief photo lies on each triangle; the live view works that out itself. */
function withTangents(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const p = g.attributes.position.array, n = g.attributes.normal.array, t = g.attributes.uv.array;
  const out = new Float32Array((p.length / 3) * 4);
  for (let f = 0; f < p.length / 9; f++) {
    const [a, b, c] = [f * 3, f * 3 + 1, f * 3 + 2];
    const u1 = t[b * 2] - t[a * 2], v1 = t[b * 2 + 1] - t[a * 2 + 1], u2 = t[c * 2] - t[a * 2], v2 = t[c * 2 + 1] - t[a * 2 + 1];
    const det = u1 * v2 - u2 * v1, side = det < 0 ? -1 : 1;
    const along = [0, 1, 2].map((k) => ((p[b * 3 + k] - p[a * 3 + k]) * v2 - (p[c * 3 + k] - p[a * 3 + k]) * v1) * side);
    for (const i of [a, b, c]) {
      const normal = [n[i * 3], n[i * 3 + 1], n[i * 3 + 2]];
      const dot = along[0] * normal[0] + along[1] * normal[1] + along[2] * normal[2];
      const flat = along.map((x, k) => x - normal[k] * dot), length = Math.hypot(...flat);
      if (length > 1e-12 && det) out.set([...flat.map((x) => x / length), side], i * 4);
    }
  }
  g.setAttribute("tangent", new THREE.BufferAttribute(out, 4));
  return g;
}

function skyTexture(top, bottom) {
  const width = 64, height = 32;
  const data = new Float32Array(width * height * 4);
  const a = new THREE.Color(bottom), b = new THREE.Color(top), c = new THREE.Color();
  for (let y = 0; y < height; y++) {
    c.copy(a).lerp(b, Math.min(1, Math.max(0, (y / (height - 1) - 0.4) * 2)));
    for (let x = 0; x < width; x++) data.set([c.r, c.g, c.b, 1], (y * width + x) * 4);
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

function areaLight(scene, colour, intensity, width, height, position, target) {
  const light = new THREE.RectAreaLight(colour, intensity, width, height);
  light.position.copy(position);
  light.lookAt(target);
  scene.add(light);
}

/** Copy what is visible in the viewer into a scene lit the way a photographer would light it. */
function photoScene(viewer) {
  const model = viewer.mode === "before" ? viewer.before : viewer.after;
  const inside = viewer.view === "walk";
  viewer.before.group.visible = model === viewer.before;
  viewer.after.group.visible = model === viewer.after;
  viewer.applyCut(model);
  model.group.updateMatrixWorld(true);

  const scene = new THREE.Scene();
  model.group.traverseVisible((o) => {
    if (!o.isMesh) return;
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    // Painted-on contact shadows and window panes aren't needed when light is traced properly.
    if (materials.some((m) => m.isMeshBasicMaterial || m.userData.pane)) return;
    const material = photoMaterial(o.material, model.ceilings.includes(o));
    const mesh = new THREE.Mesh(material.normalMap ? withTangents(o.geometry) : o.geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(o.matrixWorld);
    scene.add(mesh);
  });
  if (!inside) {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: "#dfe3e0", roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.3;
    scene.add(floor);
  }

  const sun = new THREE.DirectionalLight("#fff0d6", inside ? 2.2 : 2);
  sun.position.copy(viewer.sun.position);
  scene.add(sun, sun.target);

  const offset = model.offset;
  for (const room of model.plan.rooms) {
    if (room.outdoor) continue;
    const centre = new THREE.Vector3(room.x + room.w / 2 + offset.x, 2.54, room.z + room.d / 2 + offset.z);
    if (inside) {
      const size = Math.min(1.1, Math.min(room.w, room.d) * 0.45);
      areaLight(scene, "#fff0dc", 5, size, size, centre, new THREE.Vector3(centre.x, 0, centre.z));
    }
    for (const win of room.windows) {
      const along = win.side === "back" || win.side === "front";
      const sign = win.side === "back" || win.side === "left" ? 1 : -1;
      const wall = { back: room.z, front: room.z + room.d, left: room.x, right: room.x + room.w }[win.side] + sign * 0.075;
      const position = new THREE.Vector3((along ? win.at : wall) + offset.x, 1.5, (along ? wall : win.at) + offset.z);
      const target = position.clone().add(new THREE.Vector3(along ? 0 : sign, -0.15, along ? sign : 0));
      areaLight(scene, "#e4eeff", inside ? 5 : 1.5, win.width - 0.1, 1.15, position, target);
    }
  }

  scene.environment = skyTexture("#b9d3f2", "#d9d4ca");
  scene.environmentIntensity = inside ? 1.4 : 0.75;
  // Seen through the windows: a brighter sky than the one that lights the room.
  scene.background = inside ? panorama() || skyTexture("#9cc4f5", "#eef4f8") : new THREE.Color("#e9edeb");
  scene.backgroundIntensity = inside ? (panorama() ? 1.9 : 1.5) : 1;
  return scene;
}

/**
 * Start rendering into `host`. The picture gets cleaner the longer it runs.
 * Resolves to { stop, blob, dispose }.
 */
export async function startPhoto(viewer, host, { onProgress, target = 300 } = {}) {
  const { WebGLPathTracer, FullScreenQuad } = await import("../vendor/pathtracer.js");
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  if (!renderer.capabilities.isWebGL2) throw new Error("This browser cannot ray trace.");
  const width = host.clientWidth, height = host.clientHeight;
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = viewer.view === "walk" ? 1.3 : 1.05;
  // Hidden until the whole frame has been traced once, so half-finished tiles never show.
  renderer.domElement.style.opacity = "0";
  host.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(viewer.camera.fov, width / height, 0.05, 100);
  camera.position.copy(viewer.position);
  camera.lookAt(viewer.target);
  camera.updateMatrixWorld();

  const scene = photoScene(viewer);
  viewer.invalidate();

  const tracer = new WebGLPathTracer(renderer);
  const coarse = window.matchMedia?.("(pointer: coarse)").matches;
  tracer.tiles.set(coarse ? 4 : 3, coarse ? 4 : 3);
  tracer.bounces = 5;
  tracer.filterGlossyFactor = 0.5;
  tracer.renderDelay = 0;
  tracer.fadeDuration = 0;
  tracer.minSamples = 1;
  tracer.rasterizeScene = false;
  tracer.textureSize.set(512, 512);

  const cleaner = createCleaner(renderer, scene, camera, FullScreenQuad);
  // Clean once per finished pass, not once per tile.
  let shown = 0;
  tracer.renderToCanvasCallback = (traced) => {
    const passes = Math.floor(tracer.samples);
    if (passes <= shown) return;
    shown = passes;
    cleaner.draw(traced.texture, passes);
  };
  tracer.setScene(scene, camera);

  let frame = 0, stopped = false;
  const loop = () => {
    if (stopped) return;
    tracer.renderSample();
    const done = Math.floor(tracer.samples);
    if (done >= 1) renderer.domElement.style.opacity = "1";
    onProgress?.(done, target);
    if (done < target) frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);

  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frame);
  };
  return {
    stop,
    blob: () => new Promise((resolve) => renderer.domElement.toBlob(resolve, "image/jpeg", 0.93)),
    dispose() {
      stop();
      // The tracer's own dispose() assumes parts this version doesn't create, so the context is dropped instead.
      cleaner.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
