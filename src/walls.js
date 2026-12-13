import * as THREE from 'three';
import { getMaterial } from './materials.js';

// Wall panels are built as extruded 2D shapes in local XY: x centered on the wall,
// y = 0 at the floor, extruded +Z by the wall thickness. Openings (windows/doors)
// are real holes punched through the shape, so you can see through the building.

let openingCounter = 1;

export const OPENING_TYPES = {
  'window-large': { label: 'Large window', w: 2.4, h: 1.5, cy: 1.5 },
  'window-round': { label: 'Round window', d: 1.2, cy: 1.6 },
  'window-sliding': { label: 'Sliding window', w: 1.8, h: 1.2, cy: 1.5 },
  'glass-door': { label: 'Sliding glass door', w: 1.8, h: 2.05, cy: 1.025, fixedCy: true },
  'door': { label: 'Steel door', w: 0.95, h: 2.05, cy: 1.025, fixedCy: true },
};

export function makeOpening(type) {
  const def = OPENING_TYPES[type];
  const o = { id: 'o' + openingCounter++, type, cx: 0, cy: def.cy };
  if (def.d) o.d = def.d;
  else { o.w = def.w; o.h = def.h; }
  return o;
}

export function openingLabel(o) {
  const def = OPENING_TYPES[o.type];
  const size = o.d ? `⌀${o.d}m` : `${o.w}×${o.h}m`;
  return `${def.label} ${size}`;
}

// ---- 2D outline shapes ------------------------------------------------------

export function rectShape(w, h) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(-w / 2, h);
  s.closePath();
  return s;
}

export function gableShape(w, eave, ridge) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, eave);
  s.lineTo(0, ridge);
  s.lineTo(-w / 2, eave);
  s.closePath();
  return s;
}

export function archShape(r) {
  const s = new THREE.Shape();
  s.moveTo(-r, 0);
  s.absarc(0, 0, r, Math.PI, 0, true);
  s.closePath();
  return s;
}

// ---- Opening validation -----------------------------------------------------
// faceInfo: {kind:'rect', w, h} | {kind:'gable', w, he, hr} | {kind:'arch', r}

export function validateOpening(info, o) {
  const ow = o.d ?? o.w;
  const oh = o.d ?? o.h;
  const xReach = Math.abs(o.cx) + ow / 2;
  const yTop = o.cy + oh / 2;
  const yBot = o.cy - oh / 2;
  if (yBot < -0.01) return false;
  if (info.kind === 'rect') {
    return xReach <= info.w / 2 - 0.08 && yTop <= info.h - 0.08;
  }
  if (info.kind === 'gable') {
    if (xReach > info.w / 2 - 0.08) return false;
    const roofY = info.he + (1 - xReach / (info.w / 2)) * (info.hr - info.he);
    return yTop <= roofY - 0.1;
  }
  if (info.kind === 'arch') {
    return Math.hypot(xReach, yTop) <= info.r - 0.1;
  }
  return false;
}

// ---- Panel builder ----------------------------------------------------------

export function buildPanel({ shape, thickness = 0.07, openings = [], materialKey, faceName, faceInfo }) {
  const group = new THREE.Group();
  for (const o of openings) {
    const p = new THREE.Path();
    if (o.d) {
      p.absarc(o.cx, o.cy, o.d / 2, 0, Math.PI * 2, true);
    } else {
      p.moveTo(o.cx - o.w / 2, o.cy - o.h / 2);
      p.lineTo(o.cx - o.w / 2, o.cy + o.h / 2);
      p.lineTo(o.cx + o.w / 2, o.cy + o.h / 2);
      p.lineTo(o.cx + o.w / 2, o.cy - o.h / 2);
      p.closePath();
    }
    shape.holes.push(p);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  const mesh = new THREE.Mesh(geo, getMaterial(materialKey));
  mesh.userData.wallFace = { face: faceName, info: faceInfo };
  group.add(mesh);
  for (const o of openings) addOpeningFittings(group, o, thickness);
  return group;
}

function addOpeningFittings(group, o, t) {
  const z = t / 2;
  switch (o.type) {
    case 'window-large': {
      addRectFrame(group, o.cx, o.cy, o.w, o.h, z);
      addGlass(group, o.cx, o.cy, o.w - 0.04, o.h - 0.04, z);
      break;
    }
    case 'window-round': {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(o.d / 2, 0.05, 12, 40),
        getMaterial('frame'),
      );
      ring.position.set(o.cx, o.cy, z);
      group.add(ring);
      const glass = new THREE.Mesh(new THREE.CircleGeometry(o.d / 2 - 0.01, 32), getMaterial('glass'));
      glass.position.set(o.cx, o.cy, z);
      group.add(glass);
      break;
    }
    case 'window-sliding':
    case 'glass-door': {
      addRectFrame(group, o.cx, o.cy, o.w, o.h, z);
      const mull = new THREE.Mesh(new THREE.BoxGeometry(0.06, o.h, 0.11), getMaterial('frame'));
      mull.position.set(o.cx, o.cy, z);
      group.add(mull);
      const pw = o.w / 2 - 0.05;
      const ph = o.h - 0.06;
      addGlass(group, o.cx - o.w / 4, o.cy, pw, ph, z + 0.028);
      addGlass(group, o.cx + o.w / 4, o.cy, pw, ph, z - 0.028);
      break;
    }
    case 'door': {
      addRectFrame(group, o.cx, o.cy, o.w, o.h, z);
      const leaf = new THREE.Mesh(
        new THREE.BoxGeometry(o.w - 0.03, o.h - 0.03, 0.055),
        getMaterial('paint:#5d6670'),
      );
      leaf.position.set(o.cx, o.cy, z);
      group.add(leaf);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.13, 0.03), getMaterial('frame'));
      handle.position.set(o.cx + o.w / 2 - 0.14, o.cy, z + 0.05);
      group.add(handle);
      break;
    }
  }
}

function addRectFrame(group, cx, cy, w, h, zc) {
  const bar = 0.07;
  const depth = 0.11;
  const mat = getMaterial('frame');
  const bars = [
    [w + 2 * bar, bar, cx, cy + h / 2 + bar / 2],
    [w + 2 * bar, bar, cx, cy - h / 2 - bar / 2],
    [bar, h, cx - w / 2 - bar / 2, cy],
    [bar, h, cx + w / 2 + bar / 2, cy],
  ];
  for (const [bw, bh, x, y] of bars) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, depth), mat);
    m.position.set(x, y, zc);
    group.add(m);
  }
}

function addGlass(group, cx, cy, w, h, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.016), getMaterial('glass'));
  m.position.set(cx, cy, z);
  group.add(m);
}
