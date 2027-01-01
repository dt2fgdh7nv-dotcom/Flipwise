// Makes web/assets/: photographed materials, furniture models and the view outside the windows.
// Output is grouped by what a home shows together, so that a phone fetches a few files and only the ones it needs:
// <group>.json holds the shapes, <group>.jpg all their pictures on one sheet.
// Everything comes from Poly Haven (polyhaven.com) and is CC0: free for any use, no credit required.
// Downloads are kept in .cache/assets. Behind a proxy, set NODE_USE_ENV_PROXY=1. Run: npm run build:assets
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const HOST = "https://dl.polyhaven.org/file/ph-assets/";
const OUT = at("web/assets"), CACHE = at(".cache/assets");

/** Surfaces. `metres` is the real width of the photographed patch. Colours are neutralised so the app can tint them. */
const SURFACES = [
  { name: "oak", id: "oak_veneer_05", size: 1024, metres: 1 },
  { name: "wool", id: "caban", size: 512, metres: 0.274, normal: true, grey: true },
  { name: "linen", id: "rough_linen", size: 512, metres: 0.271, normal: true, grey: true },
  { name: "teddy", id: "curly_teddy_natural", size: 512, metres: 0.336, normal: true, grey: true },
  { name: "plaster", id: "beige_wall_001", size: 512, metres: 1.5, normal: true },
  { name: "cement", id: "concrete_floor_worn_001", size: 1024, metres: 3 },
];

/** Furniture by group. `tris` is the triangle budget; `tint` lists the parts that follow the user's colours. */
const MODELS = [
  // After renovation, by finish level
  { name: "armchair-mid", group: "mid", id: "modern_arm_chair_01", tris: 6000, tint: { 0: "wood", 1: "fabric" } },
  { name: "armchair-premium", group: "premium", id: "mid_century_lounge_chair", tris: 6200 },
  { name: "coffee-mid", group: "mid", id: "modern_coffee_table_01", tris: 2600, tint: { 0: "wood" }, where: "saturated" },
  { name: "coffee-premium", group: "premium", id: "coffee_table_round_01", tris: 3200 },
  { name: "tv-premium", group: "premium", id: "modern_wooden_cabinet", tris: 9000, map: 1024 },
  { name: "nightstand-mid", group: "mid", id: "side_table_01", tris: 2000, tint: { 0: "wood" } },
  { name: "shelf-mid", group: "mid", id: "drawer_cabinet", tris: 7000, map: 1024, tint: { 0: "wood" }, where: "saturated" },
  { name: "chair-premium", group: "premium", id: "dining_chair_02", tris: 4200 },
  { name: "plant", group: "decor", id: "potted_plant_02", tris: 20000 },
  { name: "succulent", group: "decor", id: "potted_plant_04", tris: 4200, map: 256 },
  { name: "vase-a", group: "decor", id: "ceramic_vase_01", tris: 1400, map: 256, tint: { 0: "ceramic" } },
  { name: "vase-b", group: "decor", id: "ceramic_vase_02", tris: 1400, map: 256, tint: { 0: "ceramic" } },
  { name: "vase-c", group: "decor", id: "ceramic_vase_04", tris: 1400, map: 256, tint: { 0: "ceramic" } },
  { name: "bowl", group: "decor", id: "wooden_bowl_01", tris: 2200, map: 256 },
  { name: "desk-lamp", group: "decor", id: "desk_lamp_arm_01", tris: 5000, map: 256 },
  { name: "basket", group: "decor", id: "wicker_basket_01", tris: 9000 },
  // Before renovation
  { name: "old-sofa", group: "today", id: "sofa_03", tris: 7000, skip: [1], map: 1024 },
  { name: "old-armchair", group: "today", id: "GreenChair_01", tris: 4000 },
  { name: "old-tv", group: "today", id: "television_02", tris: 2300 },
  { name: "old-coffee", group: "today", id: "small_wooden_table_01", tris: 2600 },
  { name: "old-nightstand", group: "today", id: "painted_wooden_nightstand", tris: 500 },
  { name: "old-dresser", group: "today", id: "painted_wooden_cabinet", tris: 2200 },
  { name: "old-table", group: "today", id: "round_wooden_table_02", tris: 3000 },
  { name: "old-chair", group: "today", id: "painted_wooden_chair_01", tris: 800 },
  { name: "old-stove", group: "today", id: "electric_stove", tris: 9000, plain: { 1: { color: "#0b0c0d", rough: 0.08 } } },
];
const VIEW = "buikslotermeerplein", REFLECTIONS = "lebombo";

async function download(file) {
  const target = path.join(CACHE, file);
  try { return await readFile(target); } catch { /* not downloaded yet */ }
  const response = await fetch(HOST + file, { headers: { "User-Agent": "FlipWise-build-script" } });
  if (!response.ok) throw new Error(`${response.status} ${file}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
  return bytes;
}

const jpeg = (image, quality) => image.jpeg({ quality, mozjpeg: true, chromaSubsampling: "4:2:0" }).toBuffer();
let total = 0;
async function save(name, bytes) {
  total += bytes.length;
  await writeFile(path.join(OUT, name), bytes);
  return name;
}

/** Square pictures of 256, 512 or 1024 pixels laid out on one sheet. `add` returns where a picture ended up. */
function sheet() {
  const WIDTH = 2048, pictures = [];
  return {
    add(image, size) {
      const spot = [0, 0, size];
      pictures.push({ image, size, spot });
      return spot;
    },
    async save(name) {
      // Largest first, each into the first free corner of a grid of 256-pixel cells.
      const cells = WIDTH / 256, rows = [];
      const free = (x, y, n) => { for (let j = y; j < y + n; j++) for (let i = x; i < x + n; i++) if (rows[j]?.[i]) return false; return true; };
      const layers = [];
      for (const { image, size, spot } of pictures.sort((a, b) => b.size - a.size)) {
        const n = size / 256;
        search: for (let y = 0; ; y++) for (let x = 0; x + n <= cells; x++) {
          if (!free(x, y, n)) continue;
          for (let j = y; j < y + n; j++) for (let i = x; i < x + n; i++) (rows[j] ??= [])[i] = true;
          [spot[0], spot[1]] = [x * 256, y * 256];
          break search;
        }
        layers.push({ input: await image.resize(size, size).removeAlpha().png().toBuffer(), left: spot[0], top: spot[1] });
      }
      const all = sharp({ create: { width: WIDTH, height: rows.length * 256, channels: 3, background: "#808080" } }).composite(layers);
      await save(`${name}.jpg`, await jpeg(sharp(await all.png().toBuffer()), 82));
    },
  };
}

/** Divide out the average colour: what is left is grain and weave around mid grey. */
async function neutral(bytes, size, grey) {
  // Strongly coloured cloth has almost no blue or red to measure, so there only the lightness counts.
  const image = sharp(bytes).resize(size, size).removeAlpha();
  const { data, info } = await (grey ? sharp(await image.greyscale().png().toBuffer()).toColourspace("srgb").removeAlpha() : image).raw().toBuffer({ resolveWithObject: true });
  const mean = [0, 0, 0];
  for (let i = 0; i < data.length; i++) mean[i % 3] += data[i] / (data.length / 3);
  for (let i = 0; i < data.length; i++) data[i] = Math.min(255, Math.round((data[i] / mean[i % 3]) * 128));
  return sharp(data, { raw: info });
}

async function surface({ name, id, size, metres, normal, grey }, pictures) {
  const photo = (kind) => download(`Textures/jpg/1k/${id}/${id}_${kind}_1k.jpg`);
  return [name, { metres, map: pictures.add(await neutral(await photo("diff"), size, grey), size), normal: normal && pictures.add(sharp(await photo("nor_gl")), size) }];
}

const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3 };
function accessor(gltf, bins, index) {
  const a = gltf.accessors[index], view = gltf.bufferViews[a.bufferView], n = SIZES[a.type];
  const Type = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
  const bin = bins[view.buffer], step = view.byteStride || n * Type.BYTES_PER_ELEMENT, start = (view.byteOffset || 0) + (a.byteOffset || 0);
  const out = new Type(a.count * n), from = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const read = { 1: "getUint8", 2: "getUint16", 4: Type === Float32Array ? "getFloat32" : "getUint32" }[Type.BYTES_PER_ELEMENT];
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = from[read](start + i * step + k * Type.BYTES_PER_ELEMENT, true);
  return out;
}

const matrix = ({ translation: t = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale: s = [1, 1, 1] }) => {
  const r = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
  const turn = (v, k) => [0, 1, 2].map((i) => r[i] * v[0] * k[0] + r[3 + i] * v[1] * k[1] + r[6 + i] * v[2] * k[2]);
  return { point: (v) => turn(v, s).map((c, i) => c + t[i]), direction: (v) => turn(v, s.map((k) => 1 / k)) };
};

async function model({ name, id, tris, map = 512, tint = {}, where, skip = [], plain = {} }, pictures) {
  const gltf = JSON.parse(await download(`Models/gltf/1k/${id}/${id}_1k.gltf`));
  const bins = await Promise.all(gltf.buffers.map((b) => download(`Models/gltf/1k/${id}/${path.basename(b.uri)}`)));
  const image = async (ref, size) => {
    const file = path.basename(gltf.images[gltf.textures[ref.index].source].uri).replace(/\.png$/, ".jpg");
    return pictures.add(sharp(await download(`Models/jpg/1k/${id}/${file}`)), size);
  };

  // Collect every part, in the model's own coordinates, by material.
  const byMaterial = new Map();
  const visit = (index, parents) => {
    const node = gltf.nodes[index], chain = [matrix(node), ...parents];
    for (const p of node.mesh === undefined ? [] : gltf.meshes[node.mesh].primitives) {
      if (skip.includes(p.material)) continue;
      const part = byMaterial.get(p.material) || { position: [], normal: [], uv: [], index: [] };
      byMaterial.set(p.material, part);
      const first = part.position.length / 3;
      const [pos, nor, uv, idx] = [p.attributes.POSITION, p.attributes.NORMAL, p.attributes.TEXCOORD_0, p.indices].map((i) => accessor(gltf, bins, i));
      for (let v = 0; v < pos.length; v += 3) {
        part.position.push(...chain.reduce((q, m) => m.point(q), [...pos.subarray(v, v + 3)]));
        const d = chain.reduce((q, m) => m.direction(q), [...nor.subarray(v, v + 3)]), l = Math.hypot(...d) || 1;
        part.normal.push(...d.map((c) => c / l));
      }
      for (const c of uv) part.uv.push(c);
      for (const i of idx) part.index.push(first + i);
    }
    for (const child of node.children || []) visit(child, chain);
  };
  gltf.scenes[gltf.scene || 0].nodes.forEach((n) => visit(n, []));

  const all = [...byMaterial.values()], count = all.reduce((n, p) => n + p.index.length / 3, 0);
  const min = [0, 1, 2].map((k) => Math.min(...all.map((p) => p.position.reduce((m, c, i) => (i % 3 === k ? Math.min(m, c) : m), Infinity))));
  const max = [0, 1, 2].map((k) => Math.max(...all.map((p) => p.position.reduce((m, c, i) => (i % 3 === k ? Math.max(m, c) : m), -Infinity))));
  const size = max.map((c, k) => c - min[k]);

  const chunks = [], parts = [];
  for (const [material, part] of byMaterial) {
    const position = new Float32Array(part.position);
    const attributes = new Float32Array(position.length / 3 * 5);
    for (let v = 0; v < position.length / 3; v++) attributes.set([...part.normal.slice(v * 3, v * 3 + 3), part.uv[v * 2], part.uv[v * 2 + 1]], v * 5);
    const goal = Math.floor((part.index.length * Math.min(1, tris / count)) / 3) * 3;
    let index = new Uint32Array(part.index);
    if (goal < index.length) [index] = MeshoptSimplifier.simplifyWithAttributes(index, position, 3, attributes, 5, [0.4, 0.4, 0.4, 1, 1], null, goal, 0.03, []);
    const [remap, vertices] = MeshoptSimplifier.compactMesh(index);
    const uv = part.uv, uvMin = [Infinity, Infinity], uvMax = [-Infinity, -Infinity];
    remap.forEach((to, v) => { if (to !== 0xffffffff) for (const k of [0, 1]) { uvMin[k] = Math.min(uvMin[k], uv[v * 2 + k]); uvMax[k] = Math.max(uvMax[k], uv[v * 2 + k]); } });
    const pos = new Uint16Array(vertices * 3), nor = new Int8Array(vertices * 3), tex = new Uint16Array(vertices * 2);
    remap.forEach((to, v) => {
      if (to === 0xffffffff) return;
      for (let k = 0; k < 3; k++) {
        pos[to * 3 + k] = Math.round(((position[v * 3 + k] - min[k]) / (size[k] || 1)) * 65535);
        nor[to * 3 + k] = Math.round(part.normal[v * 3 + k] * 127);
      }
      for (const k of [0, 1]) tex[to * 2 + k] = Math.round(((uv[v * 2 + k] - uvMin[k]) / (uvMax[k] - uvMin[k] || 1)) * 65535);
    });
    if (vertices > 65535) throw new Error(`${name}: too many vertices`);
    for (const array of [pos, tex, new Uint16Array(index), nor]) chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
    if (nor.byteLength % 2) chunks.push(Buffer.alloc(1));

    const look = { vertices, indices: index.length, uv: [...uvMin, ...uvMax].map((c) => Math.round(c * 1e5) / 1e5) };
    if (plain[material]) Object.assign(look, plain[material]);
    else {
      const m = gltf.materials[material];
      look.map = await image(m.pbrMetallicRoughness.baseColorTexture, map);
      if (m.normalTexture) look.normal = await image(m.normalTexture, map);
      if (m.pbrMetallicRoughness.metallicRoughnessTexture) look.arm = await image(m.pbrMetallicRoughness.metallicRoughnessTexture, 256);
      if (tint[material]) Object.assign(look, { tint: tint[material] }, where && { where });
    }
    parts.push(look);
  }
  console.log(name.padEnd(18), `${parts.reduce((n, p) => n + p.indices / 3, 0)} of ${count} triangles`, size.map((c) => c.toFixed(2)).join(" × "));
  return [name, { min: min.map((c) => +c.toFixed(4)), size: size.map((c) => +c.toFixed(4)), parts, data: Buffer.concat(chunks).toString("base64") }];
}

/** Radiance .hdr with run-length packed rows → float RGB, plus the packed bytes. */
function readHdr(bytes) {
  const head = bytes.indexOf("\n\n") + 2, line = bytes.indexOf("\n", head);
  const [, h, , w] = bytes.toString("latin1", head, line).split(" ").map(Number);
  const rgb = new Float32Array(w * h * 3), row = new Uint8Array(w * 4);
  let p = line + 1;
  for (let y = 0; y < h; y++) {
    p += 4;
    for (let c = 0; c < 4; c++)
      for (let x = 0; x < w; ) {
        let n = bytes[p++];
        if (n > 128) { n -= 128; row.fill(bytes[p++], c * w + x, c * w + x + n); } else { row.set(bytes.subarray(p, p + n), c * w + x); p += n; }
        x += n;
      }
    for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) rgb[(y * w + x) * 3 + c] = row[c * w + x] * 2 ** (row[3 * w + x] - 136);
  }
  return { w, h, rgb };
}

/** A room's light for reflections, averaged down to 128 × 64 and stored with a shared exponent. */
async function reflections() {
  const { w, h, rgb } = readHdr(await download(`HDRIs/hdr/1k/${REFLECTIONS}_1k.hdr`));
  const W = 128, H = 64, s = w / W, out = Buffer.alloc(W * H * 4);
  let sum = 0;
  const small = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
    let v = 0;
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) v += Math.min(40, rgb[((y * s + j) * w + x * s + i) * 3 + c]);
    small[(y * W + x) * 3 + c] = v / s / s;
    sum += (v / s / s) * Math.sin(((y + 0.5) / H) * Math.PI);
  }
  const level = (sum / (W * H * 3)) * (Math.PI / 2);
  for (let i = 0; i < W * H; i++) {
    // Mostly neutral light, so that white walls stay white.
    const grey = (small[i * 3] + small[i * 3 + 1] + small[i * 3 + 2]) / 3;
    const c = [0, 1, 2].map((k) => (grey + (small[i * 3 + k] - grey) * 0.3) / level), e = Math.ceil(Math.log2(Math.max(...c, 1e-9)));
    c.forEach((v, k) => (out[i * 4 + k] = Math.min(255, Math.round((v / 2 ** e) * 255))));
    out[i * 4 + 3] = e + 128;
  }
  return { width: W, height: H, data: out.toString("base64") };
}

/** The view from the windows: the middle band of a panorama, developed like a photo. */
async function view() {
  const { w, h, rgb } = readHdr(await download(`HDRIs/hdr/4k/${VIEW}_4k.hdr`));
  const top = Math.round(h * 0.24), rows = Math.round(h * 0.38), out = Buffer.alloc(w * rows * 3);
  const sample = [];
  for (let i = 0; i < 4000; i++) sample.push(rgb[(Math.floor(h * 0.45) * w + Math.floor((i / 4000) * w * (h * 0.15 | 0))) * 3 + 1]);
  const gain = 0.3 / sample.sort((a, b) => a - b)[2000];
  for (let i = 0; i < w * rows * 3; i++) {
    const v = rgb[top * w * 3 + i] * gain, film = Math.min(1, (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14));
    out[i] = Math.round(film ** (1 / 2.2) * 255);
  }
  await save("view.jpg", await jpeg(sharp(out, { raw: { width: w, height: rows, channels: 3 } }).resize(4096), 72));
}

await MeshoptSimplifier.ready;
MeshoptSimplifier.useExperimentalFeatures = true;
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const json = (name, value) => save(`${name}.json`, Buffer.from(JSON.stringify(value)));

const surfaces = {}, photos = sheet();
for (const s of SURFACES) { const [name, info] = await surface(s, photos); surfaces[name] = info; }
await photos.save("surfaces");
await json("surfaces", { surfaces, reflections: await reflections() });
for (const group of new Set(MODELS.map((m) => m.group))) {
  const models = {}, pictures = sheet();
  for (const m of MODELS) if (m.group === group) { const [name, info] = await model(m, pictures); models[name] = info; }
  await pictures.save(group);
  await json(group, { models });
}
await view();
console.log(`web/assets  ${(total / 1024 / 1024).toFixed(1)} MB`);
