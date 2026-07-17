import { toggleEditing } from './state.js';

export function initInput({ onZoom } = {}) {
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'KeyE') {
      e.preventDefault();
      toggleEditing();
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
