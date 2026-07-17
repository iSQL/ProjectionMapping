// Top-right control dashboard: 2D/3D mode tabs, save/load profile buttons,
// and a transient toast for feedback.

import { setMode, setTool, subscribe } from '../state.js';

export function initDashboard({ onSave, onLoad, onExport, onImport }) {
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

  document.getElementById('btn-save').addEventListener('click', () => {
    onSave();
    toast('PROFILE SAVED');
  });
  document.getElementById('btn-load').addEventListener('click', () => {
    toast(onLoad() ? 'PROFILE LOADED' : 'NO SAVED PROFILE');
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

  // Import a configuration from a JSON file.
  const fileInput = document.getElementById('import-file');
  document.getElementById('btn-import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      toast(onImport(payload) ? 'PROFILE IMPORTED' : 'INVALID PROFILE FILE');
    } catch {
      toast('INVALID PROFILE FILE');
    }
  });
}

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
