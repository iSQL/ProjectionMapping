// "PLANE IMAGE" sidebar section: per-plane background picture uploaded from
// a file, drawn behind objects and figures, with STRETCH / FILL fit modes.

import { getState, subscribe } from '../state.js';
import { pickImage } from '../imageUtil.js';
import { PLANE_NAMES } from '../engine3d/engine3d.js';

export class BgPanel {
  constructor(el, { groups, onChange }) {
    this.el = el;
    this.groups = groups; // { '2d': SurfaceGroup, '3d': SurfaceGroup }
    this.onChange = onChange;

    let lastMode = getState().mode;
    subscribe((state) => {
      if (state.mode !== lastMode) {
        lastMode = state.mode;
        this.rebuild();
      }
    });
    this.rebuild();
  }

  rebuild() {
    this.el.replaceChildren();

    const title = document.createElement('div');
    title.className = 'pal-label';
    title.textContent = 'PLANE IMAGE';
    this.el.appendChild(title);

    const mode = getState().mode;
    const surfaces = this.groups[mode].surfaces;
    surfaces.forEach((surf, i) => {
      this.el.appendChild(this.buildRow(surf, mode === '3d' ? PLANE_NAMES[i] : 'BG'));
    });
  }

  buildRow(surf, label) {
    const row = document.createElement('div');
    row.className = 'bg-row';

    const name = document.createElement('span');
    name.className = 'fig-name';
    name.textContent = label;

    const upload = document.createElement('button');
    upload.className = 'rot-btn';
    upload.textContent = surf.bg?.src ? 'CHANGE' : 'UPLOAD';
    upload.addEventListener('click', async () => {
      const src = await pickImage(1600);
      if (!src) return;
      surf.bg = { src, mode: surf.bg?.mode ?? 'stretch' };
      this.rebuild();
      this.onChange?.();
    });

    const select = document.createElement('select');
    select.className = 'fig-select';
    for (const [value, text] of [['stretch', 'STRETCH'], ['fill', 'FILL']]) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = text;
      select.appendChild(opt);
    }
    select.value = surf.bg?.mode ?? 'stretch';
    select.disabled = !surf.bg?.src;
    select.addEventListener('change', () => {
      if (surf.bg) {
        surf.bg.mode = select.value;
        this.onChange?.();
      }
    });

    const clear = document.createElement('button');
    clear.className = 'fig-del';
    clear.textContent = '×';
    clear.title = 'Remove image';
    clear.disabled = !surf.bg?.src;
    clear.addEventListener('click', () => {
      surf.bg = null;
      this.rebuild();
      this.onChange?.();
    });

    row.append(name, upload, select, clear);
    return row;
  }
}
