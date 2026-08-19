// Central app state with a minimal pub/sub. Engines and UI subscribe to
// react to mode/editing changes without direct coupling.

// Draw tools in palette order; the index is also the number-key shortcut.
export const TOOLS = ['obstacle', 'ladder', 'stairs', 'portal', 'jumppad', 'photo'];

const state = {
  mode: '2d', // '2d' | '3d'
  editing: true,
  tool: 'obstacle', // active drawing tool: obstacle | ladder | stairs | portal | jumppad
  calibrating: false, // editor sub-mode: test patterns only, content hidden
  paused: false, // simulation frozen (show control)
  blackout: false, // output blanked (show control)
};

const listeners = new Set();

export function getState() {
  return state;
}

export function setMode(mode) {
  if (state.mode === mode) return;
  state.mode = mode;
  notify();
}

export function setTool(tool) {
  if (state.tool === tool) return;
  state.tool = tool;
  notify();
}

export function toggleEditing() {
  state.editing = !state.editing;
  // Calibration is an editor sub-mode; going live always leaves it.
  if (!state.editing) state.calibrating = false;
  notify();
}

export function setCalibrating(on) {
  if (state.calibrating === on || !state.editing) return;
  state.calibrating = on;
  notify();
}

export function togglePaused() {
  state.paused = !state.paused;
  notify();
}

export function toggleBlackout() {
  state.blackout = !state.blackout;
  notify();
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  for (const fn of listeners) fn(state);
}
