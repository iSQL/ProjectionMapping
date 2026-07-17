// "SELECTED OBJECT" dashboard section. Appears when an object is selected on
// any surface: toggle its visibility in simulation mode, and for ladders in
// 3D mode choose which plane the top of the ladder leads to.

import { PLANE_NAMES } from '../engine3d/engine3d.js';

const TYPE_LABELS = {
  obstacle: 'OBSTACLE',
  ladder: 'LADDER',
  stairs: 'STAIRS',
  portal: 'PORTAL',
  jumppad: 'JUMP PAD',
};

export class ObjectPanel {
  constructor(el, { onChange }) {
    this.el = el;
    this.onChange = onChange;
    this.current = null; // { obj, manager, is3d, surfIdx }
  }

  // Called by the selection wiring. null hides the panel.
  setSelection(sel) {
    this.current = sel;
    this.rebuild();
  }

  rebuild() {
    this.el.replaceChildren();
    if (!this.current) {
      this.el.classList.add('hidden');
      return;
    }
    this.el.classList.remove('hidden');
    const { obj, manager, is3d } = this.current;

    const title = document.createElement('div');
    title.className = 'pal-label';
    title.textContent = `SELECTED: ${TYPE_LABELS[obj.type] ?? obj.type.toUpperCase()}`;
    this.el.appendChild(title);

    // Visible in simulation mode.
    const visRow = document.createElement('label');
    visRow.className = 'obj-cfg-row';
    const vis = document.createElement('input');
    vis.type = 'checkbox';
    vis.checked = obj.data.simVisible !== false;
    vis.addEventListener('change', () => {
      obj.data.simVisible = vis.checked;
      manager.notify();
      this.onChange?.();
    });
    const visText = document.createElement('span');
    visText.textContent = 'VISIBLE IN SIMULATION';
    visRow.append(vis, visText);
    this.el.appendChild(visRow);

    // Ladder exit plane (3D mode only).
    if (obj.type === 'ladder' && is3d) {
      const row = document.createElement('div');
      row.className = 'obj-cfg-row';
      const label = document.createElement('span');
      label.textContent = 'TOP LEADS TO';
      const select = document.createElement('select');
      select.className = 'fig-select';
      const stay = document.createElement('option');
      stay.value = '';
      stay.textContent = 'SAME PLANE';
      select.appendChild(stay);
      PLANE_NAMES.forEach((name, i) => {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = `PLANE ${name}`;
        select.appendChild(opt);
      });
      select.value = obj.data.target != null ? String(obj.data.target) : '';
      select.addEventListener('change', () => {
        obj.data.target = select.value === '' ? null : Number(select.value);
        manager.notify();
        this.onChange?.();
      });
      row.append(label, select);
      this.el.appendChild(row);
    }
  }
}
