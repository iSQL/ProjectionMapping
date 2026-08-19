// Bootstrap: builds both engines, wires state/UI, and drives everything from
// a single requestAnimationFrame heartbeat with a fixed 60fps timestep.

import { getState, setMode, subscribe, setCalibrating } from './state.js';
import { initInput } from './input.js';
import { initDashboard, toast, setHistoryState, updateStorageMeter, setOutputState } from './ui/dashboard.js';
import { History } from './history.js';
import { FigurePanel } from './ui/figurePanel.js';
import { ObjectPanel } from './ui/objectPanel.js';
import { PlanesPanel } from './ui/planesPanel.js';
import { BgPanel } from './ui/bgPanel.js';
import { ScenePanel } from './ui/scenePanel.js';
import { CalibratePanel } from './ui/calibratePanel.js';
import { ShowHud } from './ui/showHud.js';
import { OutputWindow } from './output.js';
import { Engine2D } from './engine2d/engine2d.js';
import { Engine3D } from './engine3d/engine3d.js';
import {
  buildPayload,
  applyProfile,
  isPayload,
  loadLibrary,
  saveLibrary,
  emptyLibrary,
  activeScene,
  newSceneId,
  uniqueName,
} from './persistence.js';

const engine2d = new Engine2D({ onLayoutChange: autoSave });
const engine3d = new Engine3D({ onLayoutChange: autoSave });

// ---- scene library ---------------------------------------------------------

let library = loadLibrary() ?? emptyLibrary();
if (!library.scenes.length) {
  const id = newSceneId();
  library = { ...library, activeId: id, scenes: [{ id, name: 'SCENE 1', payload: null }] };
}
if (!activeScene(library)) library.activeId = library.scenes[0].id;

// Undo timelines are per scene, so switching away and back keeps the history.
const timelines = new Map();

function currentPayload() {
  return buildPayload(engine2d, engine3d, getState().mode);
}

// Fold the live layout into the active scene, then write the whole library.
function persist() {
  const scene = activeScene(library);
  if (scene) scene.payload = currentPayload();
  const ok = saveLibrary(library);
  updateStorageMeter();
  return ok;
}

// ---- auto-save + undo ------------------------------------------------------
// Debounced so every drag/slider tweak persists without spamming localStorage,
// and so one drag becomes one undo step however many mousemoves it took.

let autoSaveTimer = null;
let quotaWarned = false;

function scheduleSave(record) {
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => {
    if (record) history.push();
    if (persist()) {
      quotaWarned = false;
    } else if (!quotaWarned) {
      // Warn once per full-storage episode rather than on every tweak.
      quotaWarned = true;
      toast('STORAGE FULL — EXPORT JSON TO KEEP THIS');
    }
  }, 400);
}

function autoSave() {
  objectPanel.syncFields();
  calibratePanel?.refreshCornerFields();
  scheduleSave(true);
}

const history = new History({
  snapshot: currentPayload,
  restore: (payload) => {
    applyProfile(payload, engine2d, engine3d);
    rebuildPanels();
    // Persist the restored layout, but don't record it as a new step —
    // that would discard the redo tail we just moved along.
    scheduleSave(false);
  },
  onChange: (h) => setHistoryState(h.canUndo(), h.canRedo()),
});

// Declared up front so rebuildPanels can reach it from any call site,
// including the ones that run while the panels are still being built.
let showHud = null;

function rebuildPanels() {
  figurePanel.rebuild();
  planesPanel.rebuild();
  bgPanel.rebuild();
  scenePanel?.rebuild();
  showHud?.rebuildCues();
}

function undo() {
  toast(history.undo() ? 'UNDO' : 'NOTHING TO UNDO');
}

function redo() {
  toast(history.redo() ? 'REDO' : 'NOTHING TO REDO');
}

// ---- scenes ----------------------------------------------------------------

function loadScene(id, { announce = true } = {}) {
  const scene = library.scenes.find((s) => s.id === id);
  if (!scene) return false;
  if (scene.id === library.activeId) return true;

  // Bank the outgoing scene's layout and its undo timeline first.
  clearTimeout(autoSaveTimer);
  const outgoing = activeScene(library);
  if (outgoing) {
    outgoing.payload = currentPayload();
    timelines.set(outgoing.id, history.exportState());
  }

  library.activeId = scene.id;
  if (scene.payload) {
    applyProfile(scene.payload, engine2d, engine3d);
    if (scene.payload.mode) setMode(scene.payload.mode);
  }
  rebuildPanels();

  const saved = timelines.get(scene.id);
  if (saved) history.importState(saved);
  else history.reset();

  saveLibrary(library);
  updateStorageMeter();
  if (announce) toast(scene.name.toUpperCase());
  return true;
}

// Empty every surface's content while leaving the calibrated quads alone.
function clearStage() {
  for (const surf of [engine2d.surface, ...engine3d.surfaces]) {
    surf.objects.load([]);
    surf.bg = null;
  }
}

function cueScene(index) {
  const scene = library.scenes[index];
  if (scene) loadScene(scene.id);
}

// ---- panels ----------------------------------------------------------------

const output = new OutputWindow({
  onChange: (open) => {
    setOutputState(open);
    showHud?.refreshControls();
  },
});

const figurePanel = new FigurePanel(document.getElementById('figure-panel'), {
  groups: { '2d': engine2d.group, '3d': engine3d.group },
  onChange: autoSave,
});

const objectPanel = new ObjectPanel(document.getElementById('obj-config'), {
  groups: { '2d': engine2d.group, '3d': engine3d.group },
  onChange: autoSave,
});
const planesPanel = new PlanesPanel(document.getElementById('planes-config'), engine3d, {
  onChange: autoSave,
});
const bgPanel = new BgPanel(document.getElementById('bg-config'), {
  groups: { '2d': engine2d.group, '3d': engine3d.group },
  onChange: autoSave,
});
const calibratePanel = new CalibratePanel(document.getElementById('calibrate-config'), {
  engines: { '2d': engine2d, '3d': engine3d },
  onChange: autoSave,
});

const scenePanel = new ScenePanel(document.getElementById('scene-config'), {
  getLibrary: () => library,
  onSwitch: (id) => loadScene(id),
  onCreate: () => {
    const outgoing = activeScene(library);
    if (outgoing) {
      outgoing.payload = currentPayload();
      timelines.set(outgoing.id, history.exportState());
    }
    // A new scene is a blank stage in the same room: the quads stay where
    // they were calibrated, the content goes. DUPLICATE is for keeping it.
    clearStage();
    const id = newSceneId();
    library.scenes.push({ id, name: uniqueName(library, `SCENE ${library.scenes.length + 1}`), payload: null });
    library.activeId = id;
    timelines.delete(id);
    history.reset();
    persist(); // give the new scene a payload before the list describes it
    rebuildPanels();
    toast('SCENE CREATED');
  },
  onDuplicate: () => {
    const scene = activeScene(library);
    if (!scene) return;
    const id = newSceneId();
    library.scenes.push({
      id,
      name: uniqueName(library, `${scene.name} COPY`),
      payload: currentPayload(),
    });
    library.activeId = id;
    history.reset();
    saveLibrary(library);
    rebuildPanels();
    toast('SCENE DUPLICATED');
  },
  onRename: (id, name) => {
    const scene = library.scenes.find((s) => s.id === id);
    if (!scene) return;
    scene.name = uniqueName(library, name);
    saveLibrary(library);
    rebuildPanels();
  },
  onDelete: (id) => {
    if (library.scenes.length < 2) return;
    const wasActive = id === library.activeId;
    library.scenes = library.scenes.filter((s) => s.id !== id);
    timelines.delete(id);
    if (wasActive) {
      library.activeId = null; // force loadScene to actually switch
      const next = library.scenes[0];
      library.activeId = next.id;
      if (next.payload) applyProfile(next.payload, engine2d, engine3d);
      history.reset();
    }
    saveLibrary(library);
    rebuildPanels();
    updateStorageMeter();
    toast('SCENE DELETED');
  },
});

showHud = new ShowHud({
  getScenes: () => library.scenes,
  getActiveId: () => library.activeId,
  onCue: (id) => loadScene(id),
  onToggleOutput: toggleOutput,
  isOutputOpen: () => output.isOpen,
});

// ---- zoom ------------------------------------------------------------------
// Scale every quad corner of the current mode's surfaces around the stage-area
// center. Glued corners stay glued (all corners scale by the same transform).

function zoomScene(factor) {
  const area = document.getElementById('stage-area');
  const cx = area.clientWidth / 2;
  const cy = area.clientHeight / 2;
  const group = getState().mode === '2d' ? engine2d.group : engine3d.group;
  for (const surf of group.surfaces) {
    surf.warp.setCorners(
      surf.warp.getCorners().map(([x, y]) => [
        cx + (x - cx) * factor,
        cy + (y - cy) * factor,
      ])
    );
  }
  calibratePanel.refreshCornerFields();
  autoSave();
}

function activeSurfaces() {
  return getState().mode === '2d' ? [engine2d.surface] : engine3d.surfaces;
}

function toggleOutput() {
  if (output.isOpen) {
    output.close();
    toast('OUTPUT CLOSED');
    return;
  }
  if (output.open()) {
    output.setSurfaces(activeSurfaces());
    toast('OUTPUT OPENED — DRAG IT TO THE PROJECTOR');
  } else {
    toast('POPUP BLOCKED — ALLOW POPUPS FOR THIS SITE');
  }
}

// The manager holding the current selection, for the keyboard shortcuts.
function selectedManager() {
  const surfaces = activeSurfaces();
  return surfaces.find((s) => s.objects.selection.length)?.objects ?? null;
}

initInput({
  onZoom: zoomScene,
  onUndo: undo,
  onRedo: redo,
  onDuplicate: () => {
    const mgr = selectedManager();
    if (!mgr) return;
    mgr.duplicateSelected();
    autoSave();
  },
  onNudge: (dx, dy) => {
    const mgr = selectedManager();
    if (!mgr) return false;
    mgr.nudgeSelected(dx, dy);
    autoSave();
    return true;
  },
  onCornerNudge: (dx, dy) => {
    const moved = calibratePanel.nudge(dx, dy);
    if (moved) autoSave();
    return moved;
  },
  onCycleCorner: (step) => calibratePanel.cycleCorner(step),
  onPattern: (id) => calibratePanel.setPattern(id),
  onCue: cueScene,
  onToggleOutput: toggleOutput,
  onToggleHud: () => showHud.toggle(),
});

document.getElementById('btn-zoom-in').addEventListener('click', () => zoomScene(1.1));
document.getElementById('btn-zoom-out').addEventListener('click', () => zoomScene(1 / 1.1));

initDashboard({
  onUndo: undo,
  onRedo: redo,
  onCalibrate: () => setCalibrating(!getState().calibrating),
  onOutput: toggleOutput,
  onSave: () => persist(),
  onExport: () => currentPayload(),
  onImport: (payload) => {
    if (!isPayload(payload)) return false;
    applyProfile(payload, engine2d, engine3d);
    if (payload.mode) setMode(payload.mode);
    rebuildPanels();
    history.push(); // an import is one undoable step
    persist();
    return true;
  },
});

// ---- selection plumbing ----------------------------------------------------
// Only one surface holds a selection at a time; the object panel follows it.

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
          if (other !== entry) other.manager.setSelection([]);
        }
        clearing = false;
        objectPanel.setSelection({ obj, manager: entry.manager, is3d: entry.is3d, surfIdx: entry.surfIdx });
      } else if (objectPanel.current?.manager === entry.manager) {
        objectPanel.setSelection(null);
      }
    };
  }
}

// ---- mode / editing changes ------------------------------------------------

const stage2d = document.getElementById('stage-2d');
const stage3d = document.getElementById('stage-3d');

function applyState(state) {
  stage2d.classList.toggle('hidden', state.mode !== '2d');
  stage3d.classList.toggle('hidden', state.mode !== '3d');
  document.body.classList.toggle('sim-mode', !state.editing);
  document.body.classList.toggle('blackout', state.blackout && !state.editing);
  engine3d.setEditing(state.editing);
  if (output.isOpen) output.setSurfaces(activeSurfaces());
}
subscribe(applyState);

// ---- boot ------------------------------------------------------------------

const boot = activeScene(library);
if (boot?.payload) {
  applyProfile(boot.payload, engine2d, engine3d);
  rebuildPanels();
  if (boot.payload.mode === '3d') setMode('3d');
  toast(`${boot.name.toUpperCase()} RESTORED`);
}
applyState(getState());

// The layout on screen is step zero; undo never reaches past it.
clearTimeout(autoSaveTimer);
history.reset();
// Write once at boot so a library migrated from the old single-profile key
// takes hold even if this session never edits anything.
persist();

// ---- unified heartbeat -----------------------------------------------------
// One rAF loop with a fixed-timestep accumulator locked to 60fps steps.
// Only the active engine ticks; the hidden one keeps its state.

window.__app = { engine2d, engine3d, output, getLibrary: () => library };

const STEP = 1000 / 60;
const MAX_FRAME = 100; // clamp after tab-switch stalls
let last = performance.now();
let acc = 0;
let fps = 60;

function frame(now) {
  requestAnimationFrame(frame);
  const delta = Math.min(now - last, MAX_FRAME);
  acc += delta;
  last = now;
  if (delta > 0) fps += (1000 / delta - fps) * 0.1; // smoothed, for the HUD

  const state = getState();
  const engine = state.mode === '2d' ? engine2d : engine3d;
  const live = !state.editing;

  if (!(live && state.paused)) {
    while (acc >= STEP) {
      acc -= STEP;
      if (state.mode === '2d') engine2d.stepPhysics(STEP);
      else engine3d.stepSim(STEP);
    }
  } else {
    acc = 0;
  }

  // Render once per frame regardless of how many fixed steps ran. With the
  // output window open the editor previews exactly what is being projected.
  const calibration = calibratePanel.activePattern();
  engine.group.render(now, { sim: live || output.isOpen, calibration });

  if (output.isOpen) {
    const area = document.getElementById('stage-area');
    output.present(area.clientWidth, area.clientHeight, { blackout: live && state.blackout });
  }

  if (live) showHud.update(fps, engine.group.allRunners().length);
}
requestAnimationFrame(frame);
