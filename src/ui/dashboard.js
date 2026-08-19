// Sidebar chrome: 2D/3D mode tabs, tool palette, undo/redo, collapsible
// section headers, profile save/load/export/import, the storage meter, and a
// transient toast for feedback.

import { setMode, setTool, subscribe } from '../state.js';
import { storageUsage, describeProfile } from '../persistence.js';

const UI_KEY = 'projmap.ui';

export function initDashboard({ onSave, onExport, onImport, onUndo, onRedo, onCalibrate, onOutput }) {
  const tab2d = document.getElementById('tab-2d');
  const tab3d = document.getElementById('tab-3d');

  tab2d.addEventListener('click', () => setMode('2d'));
  tab3d.addEventListener('click', () => setMode('3d'));

  const palBtns = [...document.querySelectorAll('.pal-btn')];
  for (const btn of palBtns) {
    btn.addEventListener('click', () => setTool(btn.dataset.tool));
  }

  subscribe((state) => {
    tab2d.classList.toggle('active', state.mode === '2d');
    tab3d.classList.toggle('active', state.mode === '3d');
    for (const btn of palBtns) {
      btn.classList.toggle('active', btn.dataset.tool === state.tool);
    }
  });

  document.getElementById('btn-undo').addEventListener('click', () => onUndo?.());
  document.getElementById('btn-redo').addEventListener('click', () => onRedo?.());
  document.getElementById('btn-calibrate').addEventListener('click', () => onCalibrate?.());
  document.getElementById('btn-output').addEventListener('click', () => onOutput?.());

  // The calibrate button reflects the sub-mode it toggles.
  subscribe((state) => {
    document.getElementById('btn-calibrate').classList.toggle('on', state.calibrating);
  });

  initCollapsibles();

  document.getElementById('btn-save').addEventListener('click', () => {
    toast(onSave() ? 'SCENE SAVED' : 'STORAGE FULL — EXPORT JSON INSTEAD');
    updateStorageMeter();
  });

  // Export the current configuration as a downloadable JSON file.
  document.getElementById('btn-export').addEventListener('click', () => {
    const payload = onExport();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `projection-profile-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast('PROFILE EXPORTED');
  });

  // Import a configuration from a JSON file, after confirming the swap —
  // importing replaces the whole layout, not just part of it.
  const fileInput = document.getElementById('import-file');
  document.getElementById('btn-import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    let payload;
    try {
      payload = JSON.parse(await file.text());
    } catch {
      toast('INVALID PROFILE FILE');
      return;
    }
    if (!payload || typeof payload !== 'object' || !payload.version) {
      toast('INVALID PROFILE FILE');
      return;
    }
    const { objects, figures, mode } = describeProfile(payload);
    const ok = window.confirm(
      `Replace the current layout with "${file.name}"?\n\n` +
        `The file holds ${objects} object${objects === 1 ? '' : 's'} and ` +
        `${figures} figure${figures === 1 ? '' : 's'}, saved in ${mode.toUpperCase()} mode.\n\n` +
        'Everything on both stages is replaced. Ctrl+Z undoes it.'
    );
    if (!ok) {
      toast('IMPORT CANCELLED');
      return;
    }
    toast(onImport(payload) ? 'PROFILE IMPORTED' : 'INVALID PROFILE FILE');
    updateStorageMeter();
  });

  updateStorageMeter();
}

// ---- collapsible sections --------------------------------------------------
// Collapsed state is remembered per section so the sidebar opens the way it
// was left; the object section opens itself when something is selected.

function initCollapsibles() {
  let saved = readUi();
  for (const sec of document.querySelectorAll('.collapsible')) {
    const id = sec.dataset.sect;
    if (saved[id]) sec.classList.add('collapsed');
    sec.querySelector('.sect-head').addEventListener('click', () => {
      sec.classList.toggle('collapsed');
      saved[id] = sec.classList.contains('collapsed');
      writeUi(saved);
    });
  }
}

function readUi() {
  try {
    return JSON.parse(localStorage.getItem(UI_KEY)) ?? {};
  } catch {
    return {};
  }
}

function writeUi(value) {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify(value));
  } catch {
    // A full quota must never block a UI preference.
  }
}

// ---- undo/redo button state ------------------------------------------------

export function setHistoryState(canUndo, canRedo) {
  const undo = document.getElementById('btn-undo');
  const redo = document.getElementById('btn-redo');
  if (undo) undo.disabled = !canUndo;
  if (redo) redo.disabled = !canRedo;
}

export function setOutputState(open) {
  const btn = document.getElementById('btn-output');
  if (!btn) return;
  btn.classList.toggle('on', open);
  btn.textContent = open ? 'CLOSE OUTPUT' : 'OUTPUT WINDOW';
}

// ---- storage meter ---------------------------------------------------------

export function updateStorageMeter() {
  const fill = document.getElementById('store-fill');
  const text = document.getElementById('store-text');
  if (!fill || !text) return;
  const { used, total, ratio } = storageUsage();
  fill.style.width = `${(ratio * 100).toFixed(1)}%`;
  const level = ratio >= 1 || ratio > 0.9 ? 'full' : ratio > 0.75 ? 'warn' : '';
  fill.className = level;
  text.className = level;
  text.textContent =
    used > total ? `${mb(used)} MB — OVER BUDGET` : `${mb(used)} / ${mb(total)} MB`;
  const row = text.closest('.store-row');
  if (row) {
    row.title =
      'Images are stored as data URLs in localStorage. 5 MB is the smallest ' +
      'quota across browsers, not a hard limit — past it, saving may start ' +
      'failing depending on the browser. Export JSON to keep a copy.';
  }
}

function mb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(1);
}

// ---- toast -----------------------------------------------------------------

let toastEl = null;
let toastTimer = null;

export function toast(msg) {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.id = 'toast';
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1500);
}
