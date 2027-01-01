// Small procedural textures drawn on canvas, so the 3D model needs no image files.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";

const cache = new Map();

function canvasTexture(key, size, metres, draw) {
  if (cache.has(key)) return cache.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  draw(canvas.getContext("2d"), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.userData.metres = metres;
  cache.set(key, texture);
  return texture;
}

// Deterministic noise so the model looks the same on every visit.
function random(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

const shade = (hex, amount) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift) => Math.max(0, Math.min(255, ((n >> shift) & 255) + amount));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};

export const planks = (base, { spread = 18, rows = 10, worn = false } = {}) =>
  canvasTexture(`planks:${base}:${rows}:${worn}`, 512, 1.8, (g, s) => {
    const r = random(7);
    const h = s / rows;
    for (let i = 0; i < rows; i++) {
      let x = -r() * s * 0.6;
      while (x < s) {
        const len = s * (0.45 + r() * 0.5);
        g.fillStyle = shade(base, Math.round((r() - 0.5) * spread * 2));
        g.fillRect(x, i * h, len, h);
        g.fillStyle = "rgba(0,0,0,0.22)";
        g.fillRect(x, i * h, 2, h);
        x += len;
      }
      g.fillStyle = "rgba(0,0,0,0.18)";
      g.fillRect(0, i * h, s, 1.5);
    }
    if (worn)
      for (let i = 0; i < 260; i++) {
        g.strokeStyle = `rgba(${r() > 0.5 ? "40,25,12" : "225,205,170"},${0.12 + r() * 0.2})`;
        g.lineWidth = 1 + r() * 2;
        const x = r() * s, y = r() * s;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 8);
        g.stroke();
      }
  });

export const herringbone = (base) =>
  canvasTexture(`herring:${base}`, 512, 1.6, (g, s) => {
    const r = random(11);
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    const w = s / 16, len = w * 4;
    for (let row = -4; row < 20; row++)
      for (let col = -4; col < 20; col++) {
        const up = (col + row) % 2 === 0;
        g.save();
        g.translate(col * w * 2.83, row * w * 2.83 + (col % 2) * w * 1.41);
        g.rotate(up ? Math.PI / 4 : -Math.PI / 4);
        g.fillStyle = shade(base, Math.round((r() - 0.5) * 34));
        g.fillRect(0, 0, len, w);
        g.strokeStyle = "rgba(0,0,0,0.25)";
        g.strokeRect(0, 0, len, w);
        g.restore();
      }
  });

export const speckle = (base) =>
  canvasTexture(`speckle:${base}`, 256, 1, (g, s) => {
    const r = random(3);
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = shade(base, Math.round((r() - 0.5) * 70));
      g.fillRect(r() * s, r() * s, 2 + r() * 3, 2 + r() * 3);
    }
    for (let i = 0; i < 9; i++) {
      g.fillStyle = "rgba(90,70,40,0.10)";
      g.beginPath();
      g.arc(r() * s, r() * s, 6 + r() * 22, 0, 7);
      g.fill();
    }
  });

export const wallpaper = (base, stripe) =>
  canvasTexture(`paper:${base}:${stripe}`, 256, 0.9, (g, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    g.fillStyle = stripe;
    for (let x = 0; x < s; x += 32) {
      g.fillRect(x, 0, 11, s);
      g.fillRect(x + 20, 0, 2, s);
      for (let y = (x / 32) % 2 ? 8 : 40; y < s; y += 64) {
        g.beginPath();
        g.arc(x + 5.5, y, 4, 0, 7);
        g.fill();
      }
    }
  });

export const tiles = (base, grout, { n = 6, metres = 0.9, jitter = 8 } = {}) =>
  canvasTexture(`tiles:${base}:${n}:${metres}`, 512, metres, (g, s) => {
    const r = random(5);
    const t = s / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        g.fillStyle = shade(base, Math.round((r() - 0.5) * jitter * 2));
        g.fillRect(i * t, j * t, t, t);
      }
    g.strokeStyle = grout;
    g.lineWidth = n > 4 ? 5 : 3;
    for (let i = 0; i <= n; i++) {
      g.beginPath();
      g.moveTo(i * t, 0);
      g.lineTo(i * t, s);
      g.moveTo(0, i * t);
      g.lineTo(s, i * t);
      g.stroke();
    }
  });
