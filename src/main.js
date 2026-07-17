// Bootstrap: builds both engines, wires state/UI, and drives everything from
// a single requestAnimationFrame heartbeat with a fixed 60fps timestep.

import { getState, setMode, subscribe } from './state.js';
import { initInput } from './input.js';
import { initDashboard, toast } from './ui/dashboard.js';
import { FigurePanel } from './ui/figurePanel.js';
import { ObjectPanel } from './ui/objectPanel.js';
import { PlanesPanel } from './ui/planesPanel.js';
import { Engine2D } from './engine2d/engine2d.js';
import { Engine3D } from './engine3d/engine3d.js';
import { saveProfile, loadProfile, applyProfile } from './persistence.js';

const engine2d = new Engine2D({ onLayoutChange: autoSave });
const engine3d = new Engine3D({ onLayoutChange: autoSave });

// Debounced auto-save so every drag/slider tweak persists without spamming
// localStorage; explicit Save Profile still exists on the dashboard.
let autoSaveTimer = null;
function autoSave() {
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => {
    saveProfile(engine2d, engine3d, getState().mode);
  }, 400);
}

initInput();
initDashboard({
  onSave: () => saveProfile(engine2d, engine3d, getState().mode),
  onLoad: () => {
    const payload = loadProfile();
    if (payload) {
      applyProfile(payload, engine2d, engine3d);
      figurePanel.rebuild();
      planesPanel.rebuild();
    }
    return !!payload;
  },
});

const figurePanel = new FigurePanel(document.getElementById('figure-panel'), {
  groups: { '2d': engine2d.group, '3d': engine3d.group },
  onChange: autoSave,
});

const objectPanel = new ObjectPanel(document.getElementById('obj-config'), {
  onChange: autoSave,
});
const planesPanel = new PlanesPanel(document.getElementById('planes-config'), engine3d, {
  onChange: autoSave,
});

// Selection plumbing: only one object selected across all surfaces; the
// dashboard object-config section follows the selection.
{
  const allManagers = [
    { manager: engine2d.surface.objects, is3d: false, surfIdx: 0 },
    ...engine3d.surfaces.map((s, i) => ({ manager: s.objects, is3d: true, surfIdx: i })),
  ];
  let clearing = false;
  for (const entry of allManagers) {
    entry.manager.onSelect = (obj) => {
      if (clearing) return;
      if (obj) {
        clearing = true;
        for (const other of allManagers) {
          if (other !== entry) other.manager.select(null);
        }
        clearing = false;
        objectPanel.setSelection({ obj, manager: entry.manager, is3d: entry.is3d, surfIdx: entry.surfIdx });
      } else if (objectPanel.current?.manager === entry.manager) {
        objectPanel.setSelection(null);
      }
    };
  }
}

// React to mode / editor-simulation changes.
const stage2d = document.getElementById('stage-2d');
const stage3d = document.getElementById('stage-3d');

function applyState(state) {
  stage2d.classList.toggle('hidden', state.mode !== '2d');
  stage3d.classList.toggle('hidden', state.mode !== '3d');
  document.body.classList.toggle('sim-mode', !state.editing);
  engine3d.setEditing(state.editing);
}
subscribe(applyState);

// Auto-load the last saved layout before the first frame.
const saved = loadProfile();
if (saved) {
  applyProfile(saved, engine2d, engine3d);
  figurePanel.rebuild();
  planesPanel.rebuild();
  if (saved.mode === '3d') setMode('3d');
  toast('LAYOUT RESTORED');
}
applyState(getState());

// ---- unified heartbeat -----------------------------------------------------
// One rAF loop with a fixed-timestep accumulator locked to 60fps steps.
// Only the active engine ticks; the hidden one keeps its state.

window.__app = { engine2d, engine3d };

const STEP = 1000 / 60;
const MAX_FRAME = 100; // clamp after tab-switch stalls
let last = performance.now();
let acc = 0;

function frame(now) {
  requestAnimationFrame(frame);
  acc += Math.min(now - last, MAX_FRAME);
  last = now;

  const { mode } = getState();
  while (acc >= STEP) {
    acc -= STEP;
    if (mode === '2d') engine2d.stepPhysics(STEP);
    else engine3d.stepSim(STEP);
  }
  // Render once per frame regardless of how many fixed steps ran.
  if (mode === '2d') engine2d.render();
  else engine3d.render();
}
requestAnimationFrame(frame);
