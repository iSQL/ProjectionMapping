// Central app state with a minimal pub/sub. Engines and UI subscribe to
// react to mode/editing changes without direct coupling.

const state = {
  mode: '2d', // '2d' | '3d'
  editing: true,
  tool: 'obstacle', // active drawing tool: obstacle | ladder | stairs | portal | jumppad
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
  notify();
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  for (const fn of listeners) fn(state);
}
