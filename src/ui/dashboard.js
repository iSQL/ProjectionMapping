// Top-right control dashboard: 2D/3D mode tabs, save/load profile buttons,
// and a transient toast for feedback.

import { setMode, setTool, subscribe } from '../state.js';

export function initDashboard({ onSave, onLoad }) {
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
