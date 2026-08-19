import {
  getState,
  toggleEditing,
  setTool,
  setCalibrating,
  togglePaused,
  toggleBlackout,
  TOOLS,
} from './state.js';

const CALIBRATION_PATTERN_KEYS = { KeyG: 'grid', KeyK: 'checker', KeyX: 'crosshair', KeyW: 'white' };

export function initInput({
  onZoom,
  onUndo,
  onRedo,
  onDuplicate,
  onNudge,
  onCornerNudge,
  onCycleCorner,
  onPattern,
  onCue,
  onToggleOutput,
  onToggleHud,
} = {}) {
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const state = getState();

    // Modifier combos first, so no plain shortcut ever fires with Ctrl held.
    if (e.ctrlKey || e.metaKey) {
      if (e.code === 'KeyZ') {
        e.preventDefault();
        if (e.shiftKey) onRedo?.();
        else onUndo?.();
      } else if (e.code === 'KeyY') {
        e.preventDefault();
        onRedo?.();
      } else if (e.code === 'KeyD') {
        e.preventDefault();
        onDuplicate?.();
      }
      return;
    }
    if (e.altKey) return;

    // Arrows: corners while calibrating, otherwise the selected objects.
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
    if (arrow) {
      const stepSize = e.shiftKey ? 10 : 1;
      const [dx, dy] = [arrow[0] * stepSize, arrow[1] * stepSize];
      const handled = state.calibrating ? onCornerNudge?.(dx, dy) : onNudge?.(dx, dy);
      if (handled) e.preventDefault();
      return;
    }

    if (state.calibrating) {
      if (e.code === 'Tab') {
        e.preventDefault();
        onCycleCorner?.(e.shiftKey ? -1 : 1);
        return;
      }
      const pattern = CALIBRATION_PATTERN_KEYS[e.code];
      if (pattern) {
        e.preventDefault();
        onPattern?.(pattern);
        return;
      }
    }

    // Number keys: draw tools in the editor, scene cues during a show.
    const digit = e.code.match(/^(?:Digit|Numpad)([1-9])$/);
    if (digit) {
      e.preventDefault();
      const n = Number(digit[1]);
      if (!state.editing) {
        onCue?.(n - 1);
      } else if (!state.calibrating && TOOLS[n - 1]) {
        setTool(TOOLS[n - 1]);
      }
      return;
    }

    if (e.code === 'KeyE') {
      e.preventDefault();
      toggleEditing();
    } else if (e.code === 'KeyC' && state.editing) {
      e.preventDefault();
      setCalibrating(!state.calibrating);
    } else if (e.code === 'KeyD' && state.editing && !state.calibrating) {
      e.preventDefault();
      onDuplicate?.();
    } else if (e.code === 'KeyO') {
      e.preventDefault();
      onToggleOutput?.();
    } else if (e.code === 'KeyH' && !state.editing) {
      e.preventDefault();
      onToggleHud?.();
    } else if (e.code === 'KeyB' && !state.editing) {
      e.preventDefault();
      toggleBlackout();
    } else if (e.code === 'Space' && !state.editing) {
      e.preventDefault();
      togglePaused();
    } else if (e.code === 'Escape' && state.calibrating) {
      e.preventDefault();
      setCalibrating(false);
    } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
      e.preventDefault();
      onZoom?.(1.1);
    } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
      e.preventDefault();
      onZoom?.(1 / 1.1);
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      if (document.fullscreenElement) {
        document.exitFullscreen();
      } else {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    }
  });
}
