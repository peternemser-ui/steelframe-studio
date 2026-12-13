import * as THREE from 'three';
import * as S from './state.js';
import {
  defaultData, buildModuleGroup, isContainer, containerDims, footprintDims,
} from './modules.js';
import { buildPropGroup } from './props.js';
import { OPENING_TYPES, makeOpening, validateOpening } from './walls.js';

// Interaction layer: catalog placement (ghost preview), selection, drag-move with
// container stacking, opening placement by clicking a wall, and keyboard shortcuts.

export function initEditor(app) {
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ghostMat = new THREE.MeshStandardMaterial({
    color: 0x7fd4ff, transparent: true, opacity: 0.45, depthWrite: false,
  });

  let mode = { kind: 'idle' };
  let selected = null; // { kind: 'module'|'prop', id }
  let helper = null;
  let drag = null; // { started, offX, offZ, undoPushed }
  let downPos = null;

  const dom = app.renderer.domElement;

  function setPointer(e) {
    const r = dom.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, app.activeCamera());
  }

  function groundPoint() {
    const v = new THREE.Vector3();
    return raycaster.ray.intersectPlane(groundPlane, v) ? v : null;
  }

  const snap = (v) => Math.round(v / 0.25) * 0.25;

  // Highest container top under the given footprint (containers stack on containers).
  function stackY(data, x, z, excludeId) {
    if (!isContainer(data.type)) return 0;
    const my = footprintDims(data);
    const odd = Math.abs(Math.round(data.rotY / (Math.PI / 2))) % 2 === 1;
    const myLx = odd ? my.lz : my.lx;
    const myLz = odd ? my.lx : my.lz;
    const myArea = myLx * myLz;
    let best = 0;
    for (const [id, rec] of S.state.modules) {
      if (id === excludeId || !isContainer(rec.data.type)) continue;
      const od = footprintDims(rec.data);
      const oodd = Math.abs(Math.round(rec.data.rotY / (Math.PI / 2))) % 2 === 1;
      const oLx = oodd ? od.lz : od.lx;
      const oLz = oodd ? od.lx : od.lz;
      const [ox, oy, oz] = rec.data.position;
      const ovx = Math.min(x + myLx / 2, ox + oLx / 2) - Math.max(x - myLx / 2, ox - oLx / 2);
      const ovz = Math.min(z + myLz / 2, oz + oLz / 2) - Math.max(z - myLz / 2, oz - oLz / 2);
      if (ovx <= 0 || ovz <= 0) continue;
      if (ovx * ovz >= 0.35 * myArea) {
        const top = oy + containerDims(rec.data.type).H;
        if (top > best) best = top;
      }
    }
    return best;
  }

  function targetY(data, x, z, excludeId) {
    if (data.type === 'girder') return data.params.height;
    return stackY(data, x, z, excludeId);
  }

  function hint(msg, notice = false) {
    app.ui?.hint(msg, notice);
  }

  function refreshHelper() {
    if (helper) { app.scene.remove(helper); helper.dispose?.(); helper = null; }
    const rec = S.getRecord(selected);
    if (rec) {
      helper = new THREE.BoxHelper(rec.group, 0xffb84d);
      app.scene.add(helper);
    }
  }

  function select(sel) {
    selected = sel;
    refreshHelper();
    app.ui?.updateSelection();
  }

  function cancelMode() {
    if (mode.kind === 'place') app.scene.remove(mode.group);
    mode = { kind: 'idle' };
    hint('');
  }

  function startPlacement(type, isProp = false) {
    cancelMode();
    const data = isProp
      ? { type, position: [0, -100, 0], rotY: 0 }
      : defaultData(type);
    data.position = [0, -100, 0];
    const group = isProp ? buildPropGroup(data) : buildModuleGroup(data);
    group.traverse((o) => { if (o.isMesh) o.material = ghostMat; });
    app.scene.add(group);
    mode = { kind: 'place', type, isProp, data, group, rotY: data.rotY || 0 };
    hint('Click on the ground to place · R rotates · Esc cancels');
  }

  function startOpening(type) {
    const rec = S.getRecord(selected);
    if (!rec || selected.kind !== 'module') return;
    mode = { kind: 'opening', type };
    hint(`Click a wall of the selected module to place: ${OPENING_TYPES[type].label}`, true);
  }

  function hitRecord() {
    const hits = raycaster.intersectObjects(S.pickableGroups(), true);
    for (const h of hits) {
      let o = h.object;
      while (o) {
        if (o.userData.moduleId) return { sel: { kind: 'module', id: o.userData.moduleId }, hit: h };
        if (o.userData.propId) return { sel: { kind: 'prop', id: o.userData.propId }, hit: h };
        o = o.parent;
      }
    }
    return null;
  }

  function placeOpeningAt() {
    const rec = S.getRecord(selected);
    if (!rec) { cancelMode(); return; }
    const hits = raycaster.intersectObject(rec.group, true);
    const wallHit = hits.find((h) => h.object.userData.wallFace);
    if (!wallHit) { hint('Click directly on a wall of the selected module', true); return; }
    const { face, info } = wallHit.object.userData.wallFace;
    const local = wallHit.object.parent.worldToLocal(wallHit.point.clone());
    const def = OPENING_TYPES[mode.type];
    const o = makeOpening(mode.type);
    o.cx = Math.round(local.x * 20) / 20;
    if (!def.fixedCy) o.cy = Math.round(local.y * 20) / 20;
    if (!validateOpening(info, o)) {
      hint('That opening does not fit there — try closer to the middle of the wall', true);
      return;
    }
    S.pushUndo();
    (rec.data.openings[face] ||= []).push(o);
    rebuild(selected.id);
    mode = { kind: 'idle' };
    hint('');
    app.ui?.updateSelection();
    S.autosave();
  }

  function rebuild(id) {
    S.rebuildModule(id);
    if (selected?.kind === 'module' && selected.id === id) refreshHelper();
  }

  // ---- Pointer events -------------------------------------------------------

  dom.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    downPos = [e.clientX, e.clientY];
    if (mode.kind !== 'idle') return;
    setPointer(e);
    const found = hitRecord();
    if (found && selected && found.sel.kind === selected.kind && found.sel.id === selected.id) {
      const rec = S.getRecord(selected);
      const p = groundPoint();
      if (p && rec) {
        drag = {
          started: false,
          offX: p.x - rec.data.position[0],
          offZ: p.z - rec.data.position[2],
          undoPushed: false,
        };
        app.setOrbitEnabled(false);
      }
    }
  });

  dom.addEventListener('pointermove', (e) => {
    setPointer(e);
    if (mode.kind === 'place') {
      const p = groundPoint();
      if (p) {
        const x = snap(p.x), z = snap(p.z);
        mode.data.rotY = mode.rotY;
        const y = targetY(mode.data, x, z, null);
        mode.group.position.set(x, y, z);
        mode.group.rotation.y = mode.rotY;
      }
      return;
    }
    if (drag) {
      const moved = downPos && Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]) > 3;
      if (!drag.started && moved) {
        drag.started = true;
        if (!drag.undoPushed) { S.pushUndo(); drag.undoPushed = true; }
      }
      if (drag.started) {
        const rec = S.getRecord(selected);
        const p = groundPoint();
        if (rec && p) {
          const x = snap(p.x - drag.offX);
          const z = snap(p.z - drag.offZ);
          const y = targetY(rec.data, x, z, selected.id);
          rec.data.position = [x, y, z];
          S.syncRecord(rec);
          helper?.update();
        }
      }
    }
  });

  dom.addEventListener('pointerup', (e) => {
    if (e.button !== 0) return;
    app.setOrbitEnabled(true);
    const wasDrag = drag?.started;
    drag = null;
    if (wasDrag) { S.autosave(); app.ui?.updateSelection(); return; }
    const isClick = downPos && Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]) < 4;
    downPos = null;
    if (!isClick) return;
    setPointer(e);

    if (mode.kind === 'place') {
      const p = groundPoint();
      if (!p) return;
      const x = snap(p.x), z = snap(p.z);
      const m = mode;
      cancelMode();
      m.data.rotY = m.rotY;
      const y = targetY(m.data, x, z, null);
      m.data.position = [x, y, z];
      S.pushUndo();
      const rec = m.isProp ? S.registerProp(m.data) : S.registerModule(m.data);
      select({ kind: m.isProp ? 'prop' : 'module', id: m.data.id });
      S.autosave();
      app.ui?.updateStats();
      return;
    }

    if (mode.kind === 'opening') {
      placeOpeningAt();
      return;
    }

    const found = hitRecord();
    if (found) select(found.sel);
    else select(null);
  });

  // ---- Keyboard -------------------------------------------------------------

  window.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    if (e.key === 'Escape') {
      if (mode.kind !== 'idle') cancelMode();
      else select(null);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      api.undoAction();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      duplicateSelected();
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      deleteSelected();
      return;
    }
    const rot = { r: Math.PI / 2, R: Math.PI / 2, q: Math.PI / 12, Q: Math.PI / 12, e: -Math.PI / 12, E: -Math.PI / 12 }[e.key];
    if (rot !== undefined) {
      if (mode.kind === 'place') {
        mode.rotY += rot;
        mode.group.rotation.y = mode.rotY;
      } else {
        rotateSelected(rot);
      }
    }
  });

  // ---- Commands used by the UI ----------------------------------------------

  function rotateSelected(delta) {
    const rec = S.getRecord(selected);
    if (!rec) return;
    S.pushUndo();
    rec.data.rotY += delta;
    S.syncRecord(rec);
    helper?.update();
    S.autosave();
  }

  function deleteSelected() {
    if (!selected) return;
    S.pushUndo();
    if (selected.kind === 'module') S.removeModule(selected.id);
    else S.removeProp(selected.id);
    select(null);
    S.autosave();
    app.ui?.updateStats();
  }

  function duplicateSelected() {
    const rec = S.getRecord(selected);
    if (!rec) return;
    S.pushUndo();
    const copy = structuredClone(rec.data);
    delete copy.id;
    copy.position = [copy.position[0] + 1.5, copy.position[1], copy.position[2] + 1.5];
    const nrec = selected.kind === 'module' ? S.registerModule(copy) : S.registerProp(copy);
    select({ kind: selected.kind, id: nrec.data.id });
    S.autosave();
    app.ui?.updateStats();
  }

  const api = {
    startPlacement,
    startOpening,
    rotateSelected,
    deleteSelected,
    duplicateSelected,
    rebuild,
    cancelMode,
    getSelected: () => selected,
    getSelectedRecord: () => S.getRecord(selected),
    deselect: () => select(null),
    undoAction: () => {
      cancelMode();
      if (S.undo()) {
        select(null);
        S.autosave();
        app.ui?.refresh();
      }
    },
    tick: () => helper?.update(),
  };
  app.editor = api;
  return api;
}
