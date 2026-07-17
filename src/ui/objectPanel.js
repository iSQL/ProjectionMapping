// "SELECTED OBJECT" dashboard section. Appears when an object is selected on
// any surface: toggle its visibility in simulation mode, and for ladders in
// 3D mode choose which plane the top of the ladder leads to.

import { PLANE_NAMES } from '../engine3d/engine3d.js';
import { pickImage } from '../imageUtil.js';

const TYPE_LABELS = {
  obstacle: 'OBSTACLE',
  ladder: 'LADDER',
  stairs: 'STAIRS',
  portal: 'PORTAL',
  jumppad: 'JUMP PAD',
  photo: 'PHOTO',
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

    // Rotation (degrees) — rotates visuals, physics bodies and sensors.
    const rotRow = document.createElement('div');
    rotRow.className = 'obj-cfg-row';
    const rotLabel = document.createElement('span');
    rotLabel.textContent = 'ROTATION°';
    const rot = document.createElement('input');
    rot.type = 'number';
    rot.className = 'obj-rot-input';
    rot.min = '-180';
    rot.max = '180';
    rot.step = '5';
    rot.value = obj.data.angle ?? 0;
    const applyRot = (deg) => {
      obj.data.angle = ((deg + 180) % 360 + 360) % 360 - 180; // wrap to [-180,180]
      rot.value = obj.data.angle;
      manager.position(obj);
      manager.notify();
      this.onChange?.();
    };
    rot.addEventListener('change', () => applyRot(parseFloat(rot.value) || 0));
    const ccw = document.createElement('button');
    ccw.className = 'rot-btn';
    ccw.textContent = '⟲45';
    ccw.addEventListener('click', () => applyRot((obj.data.angle ?? 0) - 45));
    const cw = document.createElement('button');
    cw.className = 'rot-btn';
    cw.textContent = '⟳45';
    cw.addEventListener('click', () => applyRot((obj.data.angle ?? 0) + 45));
    rotRow.append(rotLabel, rot, ccw, cw);
    this.el.appendChild(rotRow);

    // Mirror flips: horizontal (↔) and vertical (↕).
    const flipRow = document.createElement('div');
    flipRow.className = 'obj-cfg-row';
    const flipLabel = document.createElement('span');
    flipLabel.textContent = 'FLIP';
    const mkFlip = (key, glyph) => {
      const btn = document.createElement('button');
      btn.className = 'rot-btn';
      btn.textContent = glyph;
      btn.classList.toggle('active', !!obj.data[key]);
      btn.addEventListener('click', () => {
        obj.data[key] = !obj.data[key];
        btn.classList.toggle('active', obj.data[key]);
        manager.position(obj);
        manager.notify();
        this.onChange?.();
      });
      return btn;
    };
    flipRow.append(flipLabel, mkFlip('flipX', '↔ MIRROR'), mkFlip('flipY', '↕ MIRROR'));
    this.el.appendChild(flipRow);

    // Photo: swap the image.
    if (obj.type === 'photo') {
      const row = document.createElement('div');
      row.className = 'obj-cfg-row';
      const btn = document.createElement('button');
      btn.className = 'rot-btn';
      btn.textContent = 'CHANGE IMAGE';
      btn.addEventListener('click', async () => {
        const src = await pickImage();
        if (src) {
          obj.data.src = src;
          manager.notify();
          this.onChange?.();
        }
      });
      row.appendChild(btn);
      this.el.appendChild(row);
    }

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
