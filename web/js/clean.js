// Cleans the grain out of a ray-traced picture. The 3D model gives us, for every pixel, the exact surface colour,
// direction and distance without any grain. So only the light is smoothed, along each surface and never across an
// edge, and the surface's own texture is put back sharp.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";

const FULL = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const shapeMaterial = (lit) => new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: `varying vec3 n; varying float far;
    void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal; far = -p.z; gl_Position = projectionMatrix * p; }`,
  // Distance 0 marks lamps: they shine by themselves and are left alone.
  fragmentShader: `varying vec3 n; varying float far;
    void main() { gl_FragColor = vec4(normalize(gl_FrontFacing ? n : -n), ${lit ? "0.0" : "far"}); }`,
});

const SMOOTH = `
  varying vec2 vUv;
  uniform sampler2D light, colour, shape;
  uniform vec2 pixel;
  uniform float stride, tolerance, first, trust;
  // The light falling on a surface: the picture divided by the surface's colour, without stray sparks.
  vec3 lightAt(vec2 uv) {
    vec3 c = texture2D(light, uv).rgb;
    return first > 0.5 ? min(c / max(texture2D(colour, uv).rgb, vec3(0.03)), vec3(14.0)) : c;
  }
  float grey(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
  void main() {
    vec4 here = texture2D(shape, vUv);
    vec3 own = lightAt(vUv);
    if (here.w <= 0.0) { gl_FragColor = vec4(own, 1.0); return; }
    float level = 0.0;
    if (tolerance > 0.0) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) level += grey(lightAt(vUv + vec2(x, y) * pixel)) / 9.0;
    // Pixels with hardly any surface of their own (edges, wires) borrow from whatever is next to them.
    vec3 sum = vec3(0.0), near = vec3(0.0);
    float total = 0.0, nearTotal = 0.0;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
      vec2 uv = vUv + vec2(x, y) * pixel * stride;
      if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) continue;
      vec4 there = texture2D(shape, uv);
      if (there.w <= 0.0) continue;
      float w = exp(-float(x * x + y * y) / 3.0);
      vec3 c = lightAt(uv);
      float loose = w * exp(-abs(here.w - there.w) / (0.15 * here.w));
      // Once enough passes are in, such a pixel's own light is reliable: it keeps thin gaps dark.
      if (x == 0 && y == 0) loose *= 1.0 + trust;
      near += c * loose;
      nearTotal += loose;
      w *= pow(max(0.0, dot(here.xyz, there.xyz)), 48.0);
      w *= exp(-abs(here.w - there.w) / (0.025 * here.w * (1.0 + stride * 0.4)));
      if (tolerance > 0.0) w *= exp(-abs(grey(c) - level) / (tolerance * (level + 0.05)));
      sum += c * w;
      total += w;
    }
    gl_FragColor = vec4(mix(near / nearTotal, sum / max(total, 0.0001), smoothstep(1.2, 2.2, total)), 1.0);
  }`;

const FINISH = `
  varying vec2 vUv;
  uniform sampler2D light, colour, shape, raw;
  uniform float keep;
  void main() {
    vec3 traced = texture2D(raw, vUv).rgb;
    vec4 own = texture2D(colour, vUv);
    vec3 cleaned = texture2D(light, vUv).rgb * max(own.rgb, vec3(0.03));
    // Lamps, the sky, and pixels half covered by sky are shown as they were traced.
    gl_FragColor = vec4(texture2D(shape, vUv).w > 0.0 && own.a > 0.99 ? mix(cleaned, traced, keep) : traced, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** `scene` and `camera` are the ones being traced. Returns { draw(texture, passes), dispose }. */
export function createCleaner(renderer, scene, camera, Quad) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = (samples = 0, depthBuffer = true) => new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples, depthBuffer });
  const colour = target(4), shape = target(), buffers = [target(0, false), target(0, false)];
  // One sample per pixel for the shapes, so that every pixel belongs to exactly one surface.
  shape.texture.minFilter = shape.texture.magFilter = THREE.NearestFilter;

  const flat = new THREE.Scene(), solid = new THREE.Scene(), plain = new Map(), made = [shapeMaterial(false), shapeMaterial(true)];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (!plain.has(m)) {
      plain.set(m, new THREE.MeshBasicMaterial({ color: m.color, map: m.map, side: THREE.DoubleSide }));
      made.push(plain.get(m));
    }
    const lit = m.emissive && Math.max(m.emissive.r, m.emissive.g, m.emissive.b) * m.emissiveIntensity > 1;
    for (const [into, material] of [[flat, plain.get(m)], [solid, made[lit ? 1 : 0]]]) {
      const copy = new THREE.Mesh(o.geometry, material);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(o.matrixWorld);
      into.add(copy);
    }
  });
  const clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  renderer.setClearColor("#000000", 0);
  for (const [from, into] of [[flat, colour], [solid, shape]]) {
    renderer.setRenderTarget(into);
    renderer.clear();
    renderer.render(from, camera);
  }
  renderer.setRenderTarget(null);
  renderer.setClearColor(clear, alpha);

  const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
    vertexShader: FULL, fragmentShader, depthTest: false, depthWrite: false,
    uniforms: Object.fromEntries(Object.entries({ light: null, colour: colour.texture, shape: shape.texture, ...uniforms }).map(([k, value]) => [k, { value }])),
  });
  const smooth = pass(SMOOTH, { pixel: new THREE.Vector2(1 / size.x, 1 / size.y), stride: 1, tolerance: 0, first: 1, trust: 0 });
  const finish = pass(FINISH, { raw: null, keep: 0 });
  finish.toneMapped = true;
  const smoothing = new Quad(smooth), finishing = new Quad(finish);

  return {
    /** Show `texture`, which holds `passes` passes. The more there are, the less needs smoothing. */
    draw(texture, passes) {
      const rounds = passes < 20 ? 5 : passes < 80 ? 4 : 3;
      let from = texture;
      for (let i = 0; i < rounds; i++) {
        Object.assign(smooth.uniforms.light, { value: from });
        smooth.uniforms.stride.value = 2 ** (rounds - 1 - i);
        smooth.uniforms.first.value = i === 0 ? 1 : 0;
        smooth.uniforms.trust.value = Math.min(40, Math.max(0, passes - 8));
        smooth.uniforms.tolerance.value = passes < 12 ? 0 : 7 / Math.sqrt(passes);
        renderer.setRenderTarget(buffers[i % 2]);
        smoothing.render(renderer);
        from = buffers[i % 2].texture;
      }
      finish.uniforms.light.value = from;
      finish.uniforms.raw.value = texture;
      finish.uniforms.keep.value = Math.min(0.8, Math.max(0, (passes - 80) / 250));
      renderer.setRenderTarget(null);
      finishing.render(renderer);
    },
    dispose() {
      for (const t of [colour, shape, ...buffers]) t.dispose();
      for (const m of [...made, smooth, finish]) m.dispose();
    },
  };
}
