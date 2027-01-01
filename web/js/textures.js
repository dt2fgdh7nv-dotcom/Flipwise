// Procedural textures drawn on canvas, so the 3D model needs no image files.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";

const cache = new Map();

function canvas(size, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  return c;
}

function asTexture(c, metres, { color = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.userData.metres = metres;
  return t;
}

/** Colour texture with an optional bump map (grooves, weave) attached to it. */
function texture(key, size, metres, draw, bump) {
  if (!cache.has(key)) {
    const t = asTexture(canvas(size, draw), metres);
    if (bump) t.userData.bump = asTexture(canvas(size, bump), metres, { color: false });
    cache.set(key, t);
  }
  return cache.get(key);
}

// Deterministic noise so the model looks the same on every visit.
function random(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

const shade = (hex, amount, alpha = 1) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift) => Math.round(Math.max(0, Math.min(255, ((n >> shift) & 255) + amount)));
  return `rgba(${ch(16)},${ch(8)},${ch(0)},${alpha})`;
};

const noise = (g, s, r, count, strength, size = 2) => {
  for (let i = 0; i < count; i++) {
    g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${strength * r()})` : `rgba(0,0,0,${strength * r()})`;
    g.fillRect(r() * s, r() * s, size, size);
  }
};

function grain(g, r, x, y, len, h) {
  g.save();
  g.beginPath();
  g.rect(x, y, len, h);
  g.clip();
  const knotX = x + r() * len, knotY = y + h * (0.2 + r() * 0.6), knot = r() > 0.72;
  for (let i = 0; i < 22; i++) {
    const yy = y + r() * h, wave = 2 + r() * 5, phase = r() * 6;
    g.strokeStyle = r() > 0.35 ? `rgba(70,40,15,${0.05 + r() * 0.14})` : `rgba(255,235,200,${0.05 + r() * 0.1})`;
    g.lineWidth = 0.6 + r() * 2.2;
    g.beginPath();
    for (let px = x; px <= x + len; px += 24) {
      const bend = knot ? 10 * Math.exp(-((px - knotX) ** 2) / 900) * Math.sign(yy - knotY) : 0;
      g.lineTo(px, yy + Math.sin(px / 90 + phase) * wave + bend);
    }
    g.stroke();
  }
  if (knot) {
    g.fillStyle = "rgba(75,42,20,0.45)";
    g.beginPath();
    g.ellipse(knotX, knotY, 7 + r() * 6, 3 + r() * 3, 0, 0, 7);
    g.fill();
  }
  g.restore();
}

const plankLayout = (s, rows, seed, each) => {
  const r = random(seed);
  const h = s / rows;
  for (let i = 0; i < rows; i++) {
    let x = -r() * s * 0.6;
    while (x < s) {
      const len = s * (0.5 + r() * 0.5);
      each(x, i * h, len, h);
      x += len;
    }
  }
};

const upright = (g, s, on) => {
  if (on) {
    g.translate(s, 0);
    g.rotate(Math.PI / 2);
  }
};

export const planks = (base, { spread = 16, rows = 10, worn = false, seed = 7, vertical = false } = {}) =>
  texture(
    `planks:${base}:${rows}:${worn}:${seed}:${vertical}`,
    1024,
    1.8,
    (g, s) => {
      upright(g, s, vertical);
      const tone = random(seed + 1), lines = random(seed + 2);
      plankLayout(s, rows, seed, (x, y, len, h) => {
        g.fillStyle = shade(base, (tone() - 0.5) * spread * 2);
        g.fillRect(x, y, len, h);
        grain(g, lines, x, y, len, h);
        g.fillStyle = "rgba(0,0,0,0.28)";
        g.fillRect(x, y, 2, h);
        g.fillRect(x, y, len, 1.5);
      });
      if (worn)
        for (let i = 0; i < 500; i++) {
          g.strokeStyle = `rgba(${lines() > 0.5 ? "40,25,12" : "230,212,180"},${0.08 + lines() * 0.2})`;
          g.lineWidth = 1 + lines() * 3;
          const x = lines() * s, y = lines() * s;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + (lines() - 0.5) * 90, y + (lines() - 0.5) * 14);
          g.stroke();
        }
    },
    (g, s) => {
      upright(g, s, vertical);
      g.fillStyle = "#fff";
      g.fillRect(0, 0, s, s);
      g.fillStyle = "#222";
      plankLayout(s, rows, seed, (x, y, len, h) => {
        g.fillRect(x, y, 3, h);
        g.fillRect(x, y, len, 2.5);
      });
    },
  );

export const herringbone = (base) => {
  const draw = (colour) => (g, s) => {
    const r = random(11);
    const len = s / 4, w = s / 16;
    g.fillStyle = colour ? base : "#fff";
    g.fillRect(0, 0, s, s);
    // Columns of blocks laid at alternating 45 degree angles form the chevron.
    const col = len / Math.SQRT2, step = w * Math.SQRT2;
    for (let i = -1; i <= s / col + 1; i++)
      for (let j = -8; j <= s / step + 8; j++) {
        const dir = i % 2 === 0 ? 1 : -1;
        const x0 = i * col, y0 = j * step + (dir > 0 ? 0 : col);
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x0 + col, y0 + dir * col);
        g.lineTo(x0 + col, y0 + dir * col + step);
        g.lineTo(x0, y0 + step);
        g.closePath();
        if (colour) {
          g.fillStyle = shade(base, (r() - 0.5) * 42);
          g.fill();
        }
        g.strokeStyle = colour ? "rgba(50,25,8,0.45)" : "#222";
        g.lineWidth = 2;
        g.stroke();
      }
    if (colour) noise(g, s, r, 5000, 0.08);
  };
  return texture(`herring:${base}`, 1024, 1.6, draw(true), draw(false));
};

export const speckle = (base) =>
  texture(`speckle:${base}`, 512, 1.2, (g, s) => {
    const r = random(3);
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 7000; i++) {
      g.fillStyle = shade(base, (r() - 0.5) * 70);
      g.fillRect(r() * s, r() * s, 2 + r() * 3, 2 + r() * 3);
    }
    for (let i = 0; i < 14; i++) {
      g.fillStyle = "rgba(90,70,40,0.09)";
      g.beginPath();
      g.arc(r() * s, r() * s, 10 + r() * 45, 0, 7);
      g.fill();
    }
  });

export const wallpaper = (base, stripe) =>
  texture(`paper:${base}:${stripe}`, 512, 0.9, (g, s) => {
    const r = random(9);
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    g.fillStyle = stripe;
    for (let x = 0; x < s; x += 64) {
      g.fillRect(x, 0, 20, s);
      g.fillRect(x + 40, 0, 4, s);
      for (let y = (x / 64) % 2 ? 16 : 80; y < s; y += 128) {
        g.beginPath();
        g.arc(x + 10, y, 8, 0, 7);
        g.fill();
      }
    }
    noise(g, s, r, 9000, 0.08);
  });

export const plaster = (base) =>
  texture(`plaster:${base}`, 512, 1.4, (g, s) => {
    const r = random(13);
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    noise(g, s, r, 12000, 0.035);
  });

export const fabric = (base, { metres = 0.4, contrast = 0.16 } = {}) => {
  const weave = (colour) => (g, s) => {
    const r = random(17);
    g.fillStyle = colour ? base : "#888";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < s; i += 3) {
      g.fillStyle = `rgba(255,255,255,${r() * contrast})`;
      g.fillRect(i, 0, 1.5, s);
      g.fillStyle = `rgba(0,0,0,${r() * contrast})`;
      g.fillRect(0, i, s, 1.5);
    }
    noise(g, s, r, 4000, contrast);
  };
  return texture(`fabric:${base}:${metres}`, 256, metres, weave(true), weave(false));
};

export const stone = (base, { veins = false } = {}) =>
  texture(`stone:${base}:${veins}`, 512, 1.2, (g, s) => {
    const r = random(19);
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    noise(g, s, r, 9000, 0.14);
    if (veins)
      for (let i = 0; i < 9; i++) {
        g.strokeStyle = `rgba(110,105,100,${0.12 + r() * 0.2})`;
        g.lineWidth = 0.6 + r() * 2.5;
        let x = r() * s, y = 0;
        g.beginPath();
        g.moveTo(x, y);
        while (y < s) g.lineTo((x += (r() - 0.5) * 60), (y += 20 + r() * 30));
        g.stroke();
      }
  });

export const tiles = (base, grout, { n = 6, metres = 0.9, jitter = 8, mottled = false } = {}) => {
  const grid = (g, s, colour, width) => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    const t = s / n;
    for (let i = 0; i <= n; i++) {
      g.beginPath();
      g.moveTo(i * t, 0);
      g.lineTo(i * t, s);
      g.moveTo(0, i * t);
      g.lineTo(s, i * t);
      g.stroke();
    }
  };
  return texture(
    `tiles:${base}:${n}:${metres}:${mottled}`,
    1024,
    metres,
    (g, s) => {
      const r = random(5);
      const t = s / n;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          g.fillStyle = shade(base, (r() - 0.5) * jitter * 2);
          g.fillRect(i * t, j * t, t, t);
        }
      if (mottled)
        for (let i = 0; i < 700; i++) {
          g.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.022)" : "rgba(0,0,0,0.018)";
          g.beginPath();
          g.ellipse(r() * s, r() * s, 20 + r() * 90, 6 + r() * 20, r() * 3, 0, 7);
          g.fill();
        }
      noise(g, s, r, 6000, 0.07);
      grid(g, s, grout, n > 4 ? 7 : 5);
    },
    (g, s) => {
      g.fillStyle = "#fff";
      g.fillRect(0, 0, s, s);
      grid(g, s, "#333", n > 4 ? 9 : 7);
    },
  );
};

export const rug = (kind, base, accent) =>
  texture(`rug:${kind}:${base}:${accent}`, 512, null, (g, s) => {
    const r = random(23);
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    if (kind === "persian") {
      for (const [inset, colour, width] of [[14, accent, 16], [42, "#d9b87a", 6], [62, "#2f4250", 12]]) {
        g.strokeStyle = colour;
        g.lineWidth = width;
        g.strokeRect(inset, inset, s - inset * 2, s - inset * 2);
      }
      for (let y = 110; y < s - 90; y += 60)
        for (let x = 110; x < s - 90; x += 60) {
          g.fillStyle = (x + y) % 120 ? accent : "#d9b87a";
          g.save();
          g.translate(x, y);
          g.rotate(Math.PI / 4);
          g.fillRect(-13, -13, 26, 26);
          g.restore();
        }
    } else {
      g.strokeStyle = accent;
      g.lineWidth = 3;
      for (let x = 40; x < s; x += 54) {
        g.beginPath();
        g.moveTo(x, 24);
        g.lineTo(x, s - 24);
        g.stroke();
      }
    }
    noise(g, s, r, 16000, 0.18);
  });

export const art = (seed, colours) =>
  texture(`art:${seed}:${colours.join()}`, 256, null, (g, s) => {
    const r = random(seed);
    g.fillStyle = "#f1ece0";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 5; i++) {
      g.fillStyle = colours[i % colours.length];
      g.globalAlpha = 0.85;
      g.beginPath();
      if (i % 2) g.arc(40 + r() * 170, 40 + r() * 170, 20 + r() * 55, 0, 7);
      else g.rect(30 + r() * 130, 40 + r() * 140, 40 + r() * 100, 20 + r() * 90);
      g.fill();
    }
    g.globalAlpha = 1;
  });

/** View outside the windows in walk-in mode: sky, a Nordic skyline and trees. */
export const skyline = () =>
  texture("skyline", 1024, null, (g, s) => {
    const r = random(29);
    const sky = g.createLinearGradient(0, 0, 0, s * 0.65);
    sky.addColorStop(0, "#9fc3e4");
    sky.addColorStop(1, "#e9f1f5");
    g.fillStyle = sky;
    g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 40 + r() * 70) {
      const h = 60 + r() * 130, w = 36 + r() * 60;
      g.fillStyle = ["#c8a98a", "#d8c9a6", "#b7776a", "#c9ccc6", "#9fa9a6"][Math.floor(r() * 5)];
      g.fillRect(x, s * 0.62 - h, w, h + 120);
      g.fillStyle = "rgba(60,75,90,0.5)";
      for (let wy = s * 0.62 - h + 10; wy < s * 0.62; wy += 22) for (let wx = x + 6; wx < x + w - 8; wx += 16) g.fillRect(wx, wy, 7, 10);
    }
    g.fillStyle = "#4f6b52";
    for (let i = 0; i < 240; i++) {
      g.beginPath();
      g.arc(r() * s, s * 0.64 + r() * 60, 14 + r() * 30, 0, 7);
      g.fill();
    }
    g.fillStyle = "#8b938a";
    g.fillRect(0, s * 0.72, s, s * 0.28);
  });

/** Soft round shadow placed under furniture. */
export const blob = () =>
  texture("blob", 128, null, (g, s) => {
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, "rgba(0,0,0,0.75)");
    grad.addColorStop(0.55, "rgba(0,0,0,0.45)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
  });

/** Shading where a floor meets a wall. */
export const edgeShade = () =>
  texture("edge", 64, null, (g, s) => {
    const grad = g.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, "rgba(0,0,0,0.5)");
    grad.addColorStop(0.35, "rgba(0,0,0,0.18)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
  });

export const terrazzo = (base) =>
  texture(`terrazzo:${base}`, 1024, 1.2, (g, s) => {
    const r = random(31);
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    const chips = ["#8d8478", "#b7776a", "#5f6f68", "#f4efe4", "#3f4244", "#c9a45c"];
    for (let i = 0; i < 2600; i++) {
      const x = r() * s, y = r() * s, size = 3 + r() * (i % 13 === 0 ? 22 : 9);
      g.fillStyle = chips[Math.floor(r() * chips.length)];
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + size, y + r() * size * 0.6);
      g.lineTo(x + r() * size, y + size);
      g.closePath();
      g.fill();
    }
    noise(g, s, r, 5000, 0.07);
  });

/** Vertical timber battens for a feature wall. */
export const slats = (base) => {
  const count = 8;
  const draw = (colour) => (g, s) => {
    const r = random(37), lines = random(38);
    const step = s / count;
    g.fillStyle = colour ? "#1c1814" : "#222";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < count; i++) {
      g.fillStyle = colour ? shade(base, (r() - 0.5) * 20) : "#fff";
      g.fillRect(i * step, 0, step * 0.68, s);
      if (!colour) continue;
      for (let j = 0; j < 7; j++) {
        g.fillStyle = `rgba(60,35,15,${0.08 + lines() * 0.16})`;
        g.fillRect(i * step + lines() * step * 0.66, 0, 1 + lines() * 2, s);
      }
    }
  };
  return texture(`slats:${base}`, 512, 0.48, draw(true), draw(false));
};
