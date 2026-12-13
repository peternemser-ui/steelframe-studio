import * as THREE from 'three';

// Procedural canvas textures + a cached material registry keyed by "cladding keys":
//   corr:#rrggbb   corrugated steel in a given color
//   paint:#rrggbb  smooth painted steel
//   wood           horizontal wood slat cladding
//   rust           weathered / corten steel
//   glass, steel, frame, floor, slab — fixed utility materials

const texCache = new Map();
const matCache = new Map();

export function canvasTexture(key, size, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * f)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

// One canvas tile = one square metre of wall surface.
function corrugatedTexture(color, horizontal = false) {
  const key = `corr:${color}:${horizontal ? 'h' : 'v'}`;
  return canvasTexture(key, 128, (ctx, s) => {
    const ribs = 7;
    const period = s / ribs;
    for (let i = 0; i < s; i++) {
      const t = (i % period) / period;
      const f = 0.84 + 0.26 * Math.sin(t * Math.PI * 2);
      ctx.fillStyle = shade(color, f);
      if (horizontal) ctx.fillRect(0, i, s, 1);
      else ctx.fillRect(i, 0, 1, s);
    }
    for (let i = 0; i < 150; i++) {
      ctx.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.05})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
  });
}

function woodTexture() {
  return canvasTexture('wood', 256, (ctx, s) => {
    const planks = 6, ph = s / planks;
    const tones = ['#8a6a46', '#93714b', '#7d5f3e', '#8f6d49', '#86663f', '#97764f'];
    for (let p = 0; p < planks; p++) {
      ctx.fillStyle = tones[p % tones.length];
      ctx.fillRect(0, p * ph, s, ph);
      for (let i = 0; i < 22; i++) {
        ctx.strokeStyle = `rgba(56,38,20,${0.05 + Math.random() * 0.12})`;
        ctx.beginPath();
        const y = p * ph + Math.random() * ph;
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(s / 3, y + (Math.random() - 0.5) * 4, (2 * s) / 3, y + (Math.random() - 0.5) * 4, s, y);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(28,18,8,0.55)';
      ctx.fillRect(0, p * ph, s, 2);
    }
  });
}

function rustTexture() {
  return canvasTexture('rust', 256, (ctx, s) => {
    ctx.fillStyle = '#8a5a3a';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      const r = 6 + Math.random() * 30;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      const tone = Math.random() < 0.5 ? '120,70,40' : '150,90,50';
      g.addColorStop(0, `rgba(${tone},${0.25 + Math.random() * 0.3})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.translate(Math.random() * s, Math.random() * s);
      ctx.fillStyle = g;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.restore();
    }
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(40,24,12,${0.1 + Math.random() * 0.2})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
  });
}

export function speckleTexture(key, base, speck) {
  return canvasTexture(`speck:${key}`, 256, (ctx, s) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = speck;
      ctx.globalAlpha = 0.1 + Math.random() * 0.3;
      ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
    ctx.globalAlpha = 1;
  });
}

export function getMaterial(key) {
  if (!key) key = 'paint:#9aa2ab';
  if (matCache.has(key)) return matCache.get(key);
  let mat;
  if (key.startsWith('corr:')) {
    const color = key.slice(5);
    const tex = corrugatedTexture(color, false);
    mat = new THREE.MeshStandardMaterial({
      map: tex, bumpMap: tex, bumpScale: 0.6,
      metalness: 0.35, roughness: 0.6, side: THREE.DoubleSide,
    });
  } else if (key.startsWith('paint:')) {
    mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(key.slice(6)),
      metalness: 0.2, roughness: 0.55, side: THREE.DoubleSide,
    });
  } else if (key === 'wood') {
    mat = new THREE.MeshStandardMaterial({
      map: woodTexture(), metalness: 0, roughness: 0.85, side: THREE.DoubleSide,
    });
  } else if (key === 'rust') {
    mat = new THREE.MeshStandardMaterial({
      map: rustTexture(), metalness: 0.25, roughness: 0.75, side: THREE.DoubleSide,
    });
  } else if (key === 'glass') {
    mat = new THREE.MeshStandardMaterial({
      color: 0x9fc8dc, transparent: true, opacity: 0.32,
      metalness: 0.1, roughness: 0.08, side: THREE.DoubleSide,
    });
  } else if (key === 'steel') {
    mat = new THREE.MeshStandardMaterial({ color: 0x5c6676, metalness: 0.75, roughness: 0.4 });
  } else if (key === 'frame') {
    mat = new THREE.MeshStandardMaterial({ color: 0x23272e, metalness: 0.6, roughness: 0.5 });
  } else if (key === 'floor') {
    mat = new THREE.MeshStandardMaterial({ color: 0x8a6f4d, roughness: 0.9 });
  } else if (key === 'slab') {
    mat = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.95 });
  } else {
    mat = new THREE.MeshStandardMaterial({ color: 0x888888, side: THREE.DoubleSide });
  }
  matCache.set(key, mat);
  return mat;
}

// Unique (non-cached) material for the Quonset arch shell so corrugation ribs run
// over the arch and repeat correctly with the hut's dimensions. Marked as owned so
// rebuilds can dispose it.
export function shellMaterial(key, length, arcLen) {
  if (key && key.startsWith('corr:')) {
    const color = key.slice(5);
    const src = corrugatedTexture(color, true);
    const tex = src.clone();
    tex.needsUpdate = true;
    tex.repeat.set(Math.max(1, Math.round(arcLen)), Math.max(1, Math.round(length)));
    const mat = new THREE.MeshStandardMaterial({
      map: tex, bumpMap: tex, bumpScale: 0.6,
      metalness: 0.35, roughness: 0.6, side: THREE.DoubleSide,
    });
    mat.userData.own = true;
    return mat;
  }
  return getMaterial(key);
}

// Cladding choices surfaced in the UI. `hasColor` controls the color picker.
export const CLAD_KINDS = [
  { kind: 'corr', label: 'Corrugated steel', hasColor: true },
  { kind: 'paint', label: 'Smooth paint', hasColor: true },
  { kind: 'wood', label: 'Wood slats', hasColor: false },
  { kind: 'rust', label: 'Weathered steel', hasColor: false },
];

export function parseCladKey(key) {
  if (!key) return { kind: 'paint', color: '#9aa2ab' };
  const [kind, color] = key.split(':');
  return { kind, color: color || '#9aa2ab' };
}

export function makeCladKey(kind, color) {
  return kind === 'wood' || kind === 'rust' ? kind : `${kind}:${color}`;
}
