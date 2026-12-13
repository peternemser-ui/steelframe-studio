import * as THREE from 'three';
import { getMaterial, shellMaterial } from './materials.js';
import { buildPanel, rectShape, gableShape, archShape } from './walls.js';

export const WALL_T = 0.07;
const M2_TO_FT2 = 10.7639;

export const MODULE_TYPES = {
  container20: { label: '20′ Container' },
  container40: { label: '40′ Container' },
  container40hc: { label: '40′ High-Cube' },
  quonset: { label: 'Quonset Hut' },
  building: { label: 'Steel Building' },
  column: { label: 'Steel Column' },
  girder: { label: 'Steel Girder' },
};

export function isContainer(type) {
  return type.startsWith('container');
}

export function containerDims(type) {
  return {
    L: type === 'container20' ? 6.06 : 12.19,
    W: 2.44,
    H: type === 'container40hc' ? 2.9 : 2.59,
  };
}

export function defaultData(type) {
  const base = { type, params: {}, position: [0, 0, 0], rotY: 0, cladding: {}, openings: {} };
  if (isContainer(type)) {
    base.cladding = {
      left: 'corr:#4a708c', right: 'corr:#4a708c',
      frontEnd: 'corr:#4a708c', backEnd: 'corr:#4a708c',
      roof: 'corr:#3b5a70',
    };
    base.openings = { left: [], right: [], frontEnd: [], backEnd: [] };
  } else if (type === 'quonset') {
    base.params = { width: 6, length: 10 };
    base.cladding = { shell: 'corr:#8a9099', frontEnd: 'wood', backEnd: 'corr:#8a9099' };
    base.openings = { frontEnd: [], backEnd: [] };
  } else if (type === 'building') {
    base.params = { width: 9, length: 14, eave: 4, ridge: 6 };
    base.cladding = {
      left: 'paint:#cdd3da', right: 'paint:#cdd3da',
      frontEnd: 'paint:#cdd3da', backEnd: 'paint:#cdd3da',
      roof: 'corr:#5d6a78',
    };
    base.openings = { left: [], right: [], frontEnd: [], backEnd: [] };
  } else if (type === 'column') {
    base.params = { height: 3 };
  } else if (type === 'girder') {
    base.params = { length: 4, height: 3 };
    base.position = [0, 3, 0];
  }
  return base;
}

// Faces usable for openings and cladding, with geometry info for validation.
export function getFaces(data) {
  const t = data.type, p = data.params;
  if (isContainer(t)) {
    const { L, W, H } = containerDims(t);
    return [
      { name: 'left', label: 'Side A (long)', kind: 'rect', info: { kind: 'rect', w: L, h: H } },
      { name: 'right', label: 'Side B (long)', kind: 'rect', info: { kind: 'rect', w: L, h: H } },
      { name: 'frontEnd', label: 'End A', kind: 'rect', info: { kind: 'rect', w: W, h: H } },
      { name: 'backEnd', label: 'End B', kind: 'rect', info: { kind: 'rect', w: W, h: H } },
      { name: 'roof', label: 'Roof', kind: 'claddingOnly' },
    ];
  }
  if (t === 'quonset') {
    const r = p.width / 2;
    return [
      { name: 'frontEnd', label: 'Front end', kind: 'arch', info: { kind: 'arch', r } },
      { name: 'backEnd', label: 'Back end', kind: 'arch', info: { kind: 'arch', r } },
      { name: 'shell', label: 'Arch shell', kind: 'claddingOnly' },
    ];
  }
  if (t === 'building') {
    return [
      { name: 'left', label: 'Side A (long)', kind: 'rect', info: { kind: 'rect', w: p.length, h: p.eave } },
      { name: 'right', label: 'Side B (long)', kind: 'rect', info: { kind: 'rect', w: p.length, h: p.eave } },
      { name: 'frontEnd', label: 'Gable front', kind: 'gable', info: { kind: 'gable', w: p.width, he: p.eave, hr: p.ridge } },
      { name: 'backEnd', label: 'Gable back', kind: 'gable', info: { kind: 'gable', w: p.width, he: p.eave, hr: p.ridge } },
      { name: 'roof', label: 'Roof', kind: 'claddingOnly' },
    ];
  }
  return [];
}

export function moduleArea(data) {
  if (isContainer(data.type)) {
    const { L, W } = containerDims(data.type);
    return L * W;
  }
  if (data.type === 'quonset') return data.params.width * data.params.length;
  if (data.type === 'building') return data.params.width * data.params.length;
  return 0;
}

export function areaFt2(m2) {
  return m2 * M2_TO_FT2;
}

// Axis-aligned footprint before rotation, used for stacking checks.
export function footprintDims(data) {
  if (isContainer(data.type)) {
    const { L, W } = containerDims(data.type);
    return { lx: L, lz: W };
  }
  if (data.type === 'quonset') return { lx: data.params.length, lz: data.params.width };
  if (data.type === 'building') return { lx: data.params.length, lz: data.params.width };
  if (data.type === 'girder') return { lx: data.params.length, lz: 0.25 };
  return { lx: 0.35, lz: 0.35 };
}

export function moduleHeight(data) {
  if (isContainer(data.type)) return containerDims(data.type).H;
  if (data.type === 'quonset') return data.params.width / 2;
  if (data.type === 'building') return data.params.ridge;
  if (data.type === 'column') return data.params.height;
  return 0.35;
}

// ---- Builders ---------------------------------------------------------------

export function buildModuleGroup(data) {
  const g = new THREE.Group();
  g.userData.moduleId = data.id;
  if (isContainer(data.type)) buildContainer(g, data);
  else if (data.type === 'quonset') buildQuonset(g, data);
  else if (data.type === 'building') buildBuilding(g, data);
  else buildSteel(g, data);
  g.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
  return g;
}

function addWallPanel(g, data, { name, shape, info, pos, rotY }) {
  const panel = buildPanel({
    shape,
    thickness: WALL_T,
    openings: data.openings[name] || [],
    materialKey: data.cladding[name],
    faceName: name,
    faceInfo: info,
  });
  panel.position.set(...pos);
  panel.rotation.y = rotY;
  g.add(panel);
}

function buildContainer(g, data) {
  const { L, W, H } = containerDims(data.type);
  const t = WALL_T;
  const walls = [
    { name: 'left', w: L, pos: [0, 0, W / 2 - t], rotY: 0 },
    { name: 'right', w: L, pos: [0, 0, -W / 2 + t], rotY: Math.PI },
    { name: 'frontEnd', w: W, pos: [L / 2 - t, 0, 0], rotY: Math.PI / 2 },
    { name: 'backEnd', w: W, pos: [-L / 2 + t, 0, 0], rotY: -Math.PI / 2 },
  ];
  for (const wd of walls) {
    addWallPanel(g, data, {
      name: wd.name,
      shape: rectShape(wd.w, H),
      info: { kind: 'rect', w: wd.w, h: H },
      pos: wd.pos,
      rotY: wd.rotY,
    });
  }
  const floor = new THREE.Mesh(new THREE.BoxGeometry(L - 0.05, 0.1, W - 0.05), getMaterial('floor'));
  floor.position.y = 0.05;
  g.add(floor);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(L, 0.07, W), getMaterial(data.cladding.roof));
  roof.position.y = H - 0.035;
  g.add(roof);
  const postMat = getMaterial('frame');
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, H, 0.12), postMat);
      post.position.set(sx * (L / 2 - 0.06), H / 2, sz * (W / 2 - 0.06));
      g.add(post);
    }
  }
}

function buildQuonset(g, data) {
  const { width, length } = data.params;
  const r = width / 2;
  const t = WALL_T;
  const shellGeo = new THREE.CylinderGeometry(r, r, length, 48, 1, true, 0, Math.PI);
  shellGeo.rotateZ(Math.PI / 2); // axis along X, arch over +Y
  const shell = new THREE.Mesh(shellGeo, shellMaterial(data.cladding.shell, length, Math.PI * r));
  g.add(shell);
  const caps = [
    { name: 'frontEnd', pos: [length / 2 - t, 0, 0], rotY: Math.PI / 2 },
    { name: 'backEnd', pos: [-length / 2 + t, 0, 0], rotY: -Math.PI / 2 },
  ];
  for (const c of caps) {
    addWallPanel(g, data, {
      name: c.name,
      shape: archShape(r - 0.015),
      info: { kind: 'arch', r },
      pos: c.pos,
      rotY: c.rotY,
    });
  }
  const floor = new THREE.Mesh(new THREE.BoxGeometry(length, 0.1, width - 0.04), getMaterial('slab'));
  floor.position.y = 0.05;
  g.add(floor);
}

function buildBuilding(g, data) {
  const { width: W, length: L, eave: he, ridge: hr } = data.params;
  const t = WALL_T;
  const sides = [
    { name: 'left', pos: [0, 0, W / 2 - t], rotY: 0 },
    { name: 'right', pos: [0, 0, -W / 2 + t], rotY: Math.PI },
  ];
  for (const s of sides) {
    addWallPanel(g, data, {
      name: s.name,
      shape: rectShape(L, he),
      info: { kind: 'rect', w: L, h: he },
      pos: s.pos,
      rotY: s.rotY,
    });
  }
  const gables = [
    { name: 'frontEnd', pos: [L / 2 - t, 0, 0], rotY: Math.PI / 2 },
    { name: 'backEnd', pos: [-L / 2 + t, 0, 0], rotY: -Math.PI / 2 },
  ];
  for (const gd of gables) {
    addWallPanel(g, data, {
      name: gd.name,
      shape: gableShape(W, he, hr),
      info: { kind: 'gable', w: W, he, hr },
      pos: gd.pos,
      rotY: gd.rotY,
    });
  }
  const slope = Math.hypot(W / 2, hr - he) + 0.3;
  const ang = Math.atan2(hr - he, W / 2);
  const roofMat = getMaterial(data.cladding.roof);
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(L + 0.3, 0.06, slope), roofMat);
  roofL.rotation.x = -ang;
  roofL.position.set(0, (he + hr) / 2, -W / 4);
  g.add(roofL);
  const roofR = new THREE.Mesh(new THREE.BoxGeometry(L + 0.3, 0.06, slope), roofMat);
  roofR.rotation.x = ang;
  roofR.position.set(0, (he + hr) / 2, W / 4);
  g.add(roofR);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(L, 0.1, W), getMaterial('slab'));
  floor.position.y = 0.05;
  g.add(floor);
}

function iShape(d = 0.3, bf = 0.22, tf = 0.028, tw = 0.02) {
  const s = new THREE.Shape();
  s.moveTo(-bf / 2, -d / 2);
  s.lineTo(bf / 2, -d / 2);
  s.lineTo(bf / 2, -d / 2 + tf);
  s.lineTo(tw / 2, -d / 2 + tf);
  s.lineTo(tw / 2, d / 2 - tf);
  s.lineTo(bf / 2, d / 2 - tf);
  s.lineTo(bf / 2, d / 2);
  s.lineTo(-bf / 2, d / 2);
  s.lineTo(-bf / 2, d / 2 - tf);
  s.lineTo(-tw / 2, d / 2 - tf);
  s.lineTo(-tw / 2, -d / 2 + tf);
  s.lineTo(-bf / 2, -d / 2 + tf);
  s.closePath();
  return s;
}

function buildSteel(g, data) {
  const shape = iShape();
  if (data.type === 'column') {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: data.params.height, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2); // extrusion runs up +Y, base at y=0
    g.add(new THREE.Mesh(geo, getMaterial('steel')));
  } else {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: data.params.length, bevelEnabled: false });
    geo.rotateY(Math.PI / 2); // extrusion runs along +X
    geo.translate(-data.params.length / 2, 0, 0);
    g.add(new THREE.Mesh(geo, getMaterial('steel')));
  }
}
