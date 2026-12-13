import { buildModuleGroup } from './modules.js';
import { buildPropGroup } from './props.js';

// Design state: registries of placed modules and props, serialization,
// localStorage autosave, and a snapshot-based undo stack.

const SAVE_KEY = 'steelframe-studio-design';

export const state = {
  modules: new Map(), // id -> { data, group }
  props: new Map(),   // id -> { data, group }
  nextId: 1,
  env: 'grass',
  hour: 10.5,
};

let app = null;
const undoStack = [];

export function initState(a) {
  app = a;
}

function syncTransform(rec) {
  rec.group.position.fromArray(rec.data.position);
  rec.group.rotation.y = rec.data.rotY;
}

function disposeGroup(g) {
  g.traverse((o) => {
    if (o.isMesh) {
      o.geometry?.dispose?.();
      if (o.material?.userData?.own) {
        o.material.map?.dispose?.();
        o.material.dispose();
      }
    }
  });
}

export function registerModule(data) {
  if (!data.id) data.id = 'm' + state.nextId++;
  const group = buildModuleGroup(data);
  const rec = { data, group };
  syncTransform(rec);
  app.scene.add(group);
  state.modules.set(data.id, rec);
  return rec;
}

export function rebuildModule(id) {
  const rec = state.modules.get(id);
  if (!rec) return null;
  app.scene.remove(rec.group);
  disposeGroup(rec.group);
  rec.group = buildModuleGroup(rec.data);
  syncTransform(rec);
  app.scene.add(rec.group);
  return rec;
}

export function removeModule(id) {
  const rec = state.modules.get(id);
  if (!rec) return;
  app.scene.remove(rec.group);
  disposeGroup(rec.group);
  state.modules.delete(id);
}

export function registerProp(data) {
  if (!data.id) data.id = 'p' + state.nextId++;
  const group = buildPropGroup(data);
  const rec = { data, group };
  syncTransform(rec);
  app.scene.add(group);
  state.props.set(data.id, rec);
  return rec;
}

export function removeProp(id) {
  const rec = state.props.get(id);
  if (!rec) return;
  app.scene.remove(rec.group);
  disposeGroup(rec.group);
  state.props.delete(id);
}

export function syncRecord(rec) {
  syncTransform(rec);
}

export function getRecord(sel) {
  if (!sel) return null;
  return sel.kind === 'module' ? state.modules.get(sel.id) : state.props.get(sel.id);
}

export function pickableGroups() {
  const arr = [];
  for (const rec of state.modules.values()) arr.push(rec.group);
  for (const rec of state.props.values()) arr.push(rec.group);
  return arr;
}

export function clearAll() {
  for (const id of [...state.modules.keys()]) removeModule(id);
  for (const id of [...state.props.keys()]) removeProp(id);
}

// ---- Serialization ----------------------------------------------------------

export function serialize() {
  return {
    version: 1,
    env: state.env,
    hour: state.hour,
    modules: [...state.modules.values()].map((r) => structuredClone({
      type: r.data.type,
      params: r.data.params,
      position: r.data.position,
      rotY: r.data.rotY,
      cladding: r.data.cladding,
      openings: r.data.openings,
    })),
    props: [...state.props.values()].map((r) => ({
      type: r.data.type,
      position: [...r.data.position],
      rotY: r.data.rotY,
    })),
  };
}

export function loadDesign(obj) {
  clearAll();
  state.env = obj.env || 'grass';
  state.hour = obj.hour ?? 10.5;
  for (const m of obj.modules || []) registerModule(structuredClone(m));
  for (const p of obj.props || []) registerProp(structuredClone(p));
  app.setEnvironment(state.env);
  app.setHour(state.hour);
}

// ---- Undo / persistence -----------------------------------------------------

export function pushUndo() {
  undoStack.push(JSON.stringify(serialize()));
  if (undoStack.length > 60) undoStack.shift();
}

export function undo() {
  if (!undoStack.length) return false;
  loadDesign(JSON.parse(undoStack.pop()));
  return true;
}

export function autosave() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(serialize()));
  } catch { /* storage unavailable */ }
}

export function loadSaved() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    loadDesign(JSON.parse(raw));
    return true;
  } catch {
    return false;
  }
}
