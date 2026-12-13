import * as S from './state.js';
import {
  MODULE_TYPES, getFaces, moduleArea, areaFt2,
} from './modules.js';
import { PROP_TYPES } from './props.js';
import { OPENING_TYPES, openingLabel, validateOpening } from './walls.js';
import { CLAD_KINDS, parseCladKey, makeCladKey } from './materials.js';
import { ENVIRONMENTS } from './environment.js';

// DOM-driven UI: catalog sidebar, scene settings, project actions, selection
// properties panel (params, per-face cladding, openings), stats bar, hint line.

const PARAM_DEFS = {
  quonset: [
    ['width', 'Width (m)', 3, 12, 0.5],
    ['length', 'Length (m)', 4, 30, 0.5],
  ],
  building: [
    ['width', 'Width (m)', 4, 20, 0.5],
    ['length', 'Length (m)', 4, 40, 0.5],
    ['eave', 'Eave height (m)', 2.5, 8, 0.25],
    ['ridge', 'Ridge height (m)', 3, 12, 0.25],
  ],
  column: [['height', 'Height (m)', 1, 12, 0.25]],
  girder: [
    ['length', 'Length (m)', 1, 20, 0.5],
    ['height', 'Mount height (m)', 0.5, 12, 0.25],
  ],
};

export function initUI(app) {
  const sidebar = document.getElementById('sidebar');
  const panel = document.getElementById('propspanel');
  const statsEl = document.getElementById('stats');
  const hintEl = document.getElementById('hint');
  let hintTimer = null;

  function el(tag, attrs = {}, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'text') n.textContent = v;
      else n.setAttribute(k, v);
    }
    for (const c of children) if (c) n.append(c);
    return n;
  }

  // ---- Sidebar ---------------------------------------------------------------

  function buildSidebar() {
    sidebar.replaceChildren();

    sidebar.append(el('h3', { class: 'sec', text: 'Build modules' }));
    const bg = el('div', { class: 'btngrid' });
    for (const [type, def] of Object.entries(MODULE_TYPES)) {
      bg.append(el('button', { text: def.label, onclick: () => app.editor.startPlacement(type, false) }));
    }
    sidebar.append(bg);

    sidebar.append(el('h3', { class: 'sec', text: 'Site props' }));
    const pg = el('div', { class: 'btngrid' });
    for (const [type, def] of Object.entries(PROP_TYPES)) {
      pg.append(el('button', { text: def.label, onclick: () => app.editor.startPlacement(type, true) }));
    }
    sidebar.append(pg);

    sidebar.append(el('h3', { class: 'sec', text: 'Scene' }));
    const envSel = el('select', {
      onchange: () => { S.state.env = envSel.value; app.setEnvironment(envSel.value); S.autosave(); },
    });
    for (const [k, v] of Object.entries(ENVIRONMENTS)) {
      envSel.append(el('option', { value: k, text: v.label }));
    }
    envSel.value = S.state.env;
    sidebar.append(el('div', { class: 'row' }, el('span', { class: 'lbl', text: 'Setting' }), envSel));

    const hourInput = el('input', {
      type: 'range', min: '6', max: '18', step: '0.5', value: String(S.state.hour),
      oninput: () => { S.state.hour = parseFloat(hourInput.value); app.setHour(S.state.hour); },
      onchange: () => S.autosave(),
    });
    sidebar.append(el('div', { class: 'row' }, el('span', { class: 'lbl', text: 'Time of day' }), hourInput));

    const gridChk = el('input', { type: 'checkbox', onchange: () => app.setGridVisible(gridChk.checked) });
    gridChk.checked = true;
    sidebar.append(el('label', { class: 'inline' }, gridChk, document.createTextNode('Show ground grid')));

    sidebar.append(el('h3', { class: 'sec', text: 'Project' }));
    const proj = el('div', { class: 'btngrid' });
    proj.append(
      el('button', {
        text: 'New design', class: 'wide danger',
        onclick: () => { S.pushUndo(); S.clearAll(); app.editor.deselect(); S.autosave(); refresh(); hint('New design started (Ctrl+Z restores the old one)', true); },
      }),
      el('button', { text: 'Save', onclick: () => { S.autosave(); hint('Design saved in this browser', true); } }),
      el('button', { text: 'Load saved', onclick: () => { if (S.loadSaved()) { app.editor.deselect(); refresh(); } else hint('No saved design found', true); } }),
      el('button', { text: 'Export JSON', onclick: exportJson }),
      el('button', { text: 'Import JSON', onclick: () => fileInput.click() }),
      el('button', { text: 'Screenshot', onclick: () => app.screenshot() }),
    );
    sidebar.append(proj);

    const fileInput = el('input', { type: 'file', accept: '.json,application/json' });
    fileInput.style.display = 'none';
    fileInput.addEventListener('change', () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      f.text().then((txt) => {
        try {
          S.pushUndo();
          S.loadDesign(JSON.parse(txt));
          app.editor.deselect();
          S.autosave();
          refresh();
          hint('Design imported', true);
        } catch {
          hint('Could not read that file as a design', true);
        }
        fileInput.value = '';
      });
    });
    sidebar.append(fileInput);

    sidebar.append(el('h3', { class: 'sec', text: 'Controls' }));
    sidebar.append(el('div', {
      class: 'row', style: 'display:block;color:var(--dim);font-size:11.5px;line-height:1.7',
      text: 'Orbit: drag · Zoom: wheel · Pan: right-drag. Click a module to select, drag it to move (containers stack). R rotate 90°, Q/E rotate 15°, Ctrl+D duplicate, Del delete, Ctrl+Z undo.',
    }));
  }

  // ---- Selection panel -------------------------------------------------------

  function updateSelection() {
    const sel = app.editor.getSelected();
    const rec = app.editor.getSelectedRecord();
    panel.replaceChildren();
    if (!sel || !rec) {
      panel.append(el('div', { class: 'panel-empty', text: 'Nothing selected.' }));
      updateStats();
      return;
    }
    const data = rec.data;
    const isModule = sel.kind === 'module';
    const label = isModule ? MODULE_TYPES[data.type].label : PROP_TYPES[data.type].label;
    panel.append(el('h2', { text: label }));
    panel.append(el('div', { class: 'subid', text: `${data.id} · x ${data.position[0]} · z ${data.position[2]}${data.position[1] ? ` · elev ${data.position[1].toFixed(2)}m` : ''}` }));

    const actions = el('div', { class: 'btngrid' });
    actions.append(
      el('button', { text: '⟲ Rotate 90°', onclick: () => { app.editor.rotateSelected(Math.PI / 2); updateSelection(); } }),
      el('button', { text: 'Duplicate', onclick: () => app.editor.duplicateSelected() }),
      el('button', { text: 'Delete', class: 'wide danger', onclick: () => app.editor.deleteSelected() }),
    );
    panel.append(actions);

    if (!isModule) { updateStats(); return; }

    // Parameters
    const pdefs = PARAM_DEFS[data.type];
    if (pdefs) {
      panel.append(el('h3', { class: 'sec', text: 'Dimensions' }));
      for (const [key, lbl, min, max, step] of pdefs) {
        const inp = el('input', { type: 'number', min: String(min), max: String(max), step: String(step), value: String(data.params[key]) });
        inp.addEventListener('change', () => {
          let v = parseFloat(inp.value);
          if (Number.isNaN(v)) { inp.value = String(data.params[key]); return; }
          v = Math.min(max, Math.max(min, v));
          inp.value = String(v);
          S.pushUndo();
          data.params[key] = v;
          if (data.type === 'building' && data.params.ridge < data.params.eave + 0.25) {
            data.params.ridge = data.params.eave + 0.25;
          }
          if (data.type === 'girder' && key === 'height') data.position[1] = v;
          dropInvalidOpenings(data);
          app.editor.rebuild(data.id);
          S.syncRecord(S.state.modules.get(data.id));
          S.autosave();
          updateSelection();
        });
        panel.append(el('div', { class: 'row' }, el('span', { class: 'lbl', text: lbl }), inp));
      }
    }

    // Faces: cladding + openings
    const faces = getFaces(data);
    if (faces.length) {
      panel.append(el('h3', { class: 'sec', text: 'Faces · cladding & openings' }));
      for (const face of faces) {
        const card = el('div', { class: 'facecard' });
        card.append(el('div', { class: 'fname', text: face.label }));

        const current = parseCladKey(data.cladding[face.name]);
        const kindSel = el('select');
        for (const ck of CLAD_KINDS) kindSel.append(el('option', { value: ck.kind, text: ck.label }));
        kindSel.value = current.kind;
        const colorInp = el('input', { type: 'color', value: current.color });
        const applyClad = () => {
          S.pushUndo();
          data.cladding[face.name] = makeCladKey(kindSel.value, colorInp.value);
          app.editor.rebuild(data.id);
          S.autosave();
          const showColor = CLAD_KINDS.find((c) => c.kind === kindSel.value)?.hasColor;
          colorInp.style.visibility = showColor ? 'visible' : 'hidden';
        };
        kindSel.addEventListener('change', applyClad);
        colorInp.addEventListener('change', applyClad);
        colorInp.style.visibility = CLAD_KINDS.find((c) => c.kind === current.kind)?.hasColor ? 'visible' : 'hidden';
        card.append(el('div', { class: 'row' }, kindSel, colorInp));

        if (face.kind !== 'claddingOnly') {
          const list = data.openings[face.name] || [];
          for (const o of list) {
            const item = el('div', { class: 'openitem' });
            item.append(el('span', { text: `${openingLabel(o)} @ x ${o.cx}` }));
            item.append(el('button', {
              text: '×', title: 'Remove opening',
              onclick: () => {
                S.pushUndo();
                data.openings[face.name] = list.filter((x) => x.id !== o.id);
                app.editor.rebuild(data.id);
                S.autosave();
                updateSelection();
              },
            }));
            card.append(item);
          }
        }
        panel.append(card);
      }

      panel.append(el('h3', { class: 'sec', text: 'Add opening' }));
      const typeSel = el('select');
      for (const [k, v] of Object.entries(OPENING_TYPES)) typeSel.append(el('option', { value: k, text: v.label }));
      panel.append(el('div', { class: 'row' }, typeSel));
      panel.append(el('button', {
        text: 'Place on a wall…', class: 'wide', style: 'width:100%',
        onclick: () => app.editor.startOpening(typeSel.value),
      }));
    }
    updateStats();
  }

  function dropInvalidOpenings(data) {
    const faces = getFaces(data);
    let dropped = 0;
    for (const face of faces) {
      if (face.kind === 'claddingOnly') continue;
      const list = data.openings[face.name] || [];
      const kept = list.filter((o) => validateOpening(face.info, o));
      dropped += list.length - kept.length;
      data.openings[face.name] = kept;
    }
    if (dropped) hint(`${dropped} opening${dropped > 1 ? 's' : ''} no longer fit and ${dropped > 1 ? 'were' : 'was'} removed`, true);
  }

  // ---- Stats / hint ----------------------------------------------------------

  function updateStats() {
    let area = 0;
    for (const rec of S.state.modules.values()) area += moduleArea(rec.data);
    const n = S.state.modules.size;
    statsEl.innerHTML = `Modules: <b>${n}</b> &nbsp;·&nbsp; Floor area: <b>${Math.round(areaFt2(area)).toLocaleString()} ft²</b> (${area.toFixed(1)} m²)`;
  }

  function hint(msg, notice = false) {
    clearTimeout(hintTimer);
    if (!msg) {
      hintEl.textContent = defaultHint();
      hintEl.classList.remove('notice');
      return;
    }
    hintEl.textContent = msg;
    hintEl.classList.toggle('notice', notice);
    hintTimer = setTimeout(() => {
      hintEl.textContent = defaultHint();
      hintEl.classList.remove('notice');
    }, 4000);
  }

  function defaultHint() {
    return 'Pick a module from the catalog · click to select · drag to move · R rotate · Del delete';
  }

  function refresh() {
    updateSelection();
    updateStats();
  }

  // ---- Top bar ---------------------------------------------------------------

  document.getElementById('btn-plan').addEventListener('click', (e) => {
    const on = app.togglePlan();
    e.currentTarget.classList.toggle('active', on);
  });
  document.getElementById('btn-undo').addEventListener('click', () => app.editor.undoAction());

  function exportJson() {
    const blob = new Blob([JSON.stringify(S.serialize(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'steelframe-design.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  buildSidebar();
  hintEl.textContent = defaultHint();

  const api = { refresh, updateSelection, updateStats, hint };
  app.ui = api;
  return api;
}
