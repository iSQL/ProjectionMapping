// "SELECTED OBJECT" dashboard section. Appears when an object is selected on
// any surface: toggle its visibility in simulation mode, and for ladders in
// 3D mode choose which plane the top of the ladder leads to.

import { PLANE_NAMES } from '../engine3d/engine3d.js';
import { pickImage } from '../imageUtil.js';
import { MIN_SIZE } from '../surface/objects.js';

const TYPE_LABELS = {
  obstacle: 'OBSTACLE',
  ladder: 'LADDER',
  stairs: 'STAIRS',
  portal: 'PORTAL',
  jumppad: 'JUMP PAD',
  photo: 'PHOTO',
};

export class ObjectPanel {
  constructor(el, { groups, onChange }) {
    this.el = el;
    this.section = document.getElementById('obj-section');
    this.titleEl = document.getElementById('obj-title');
    this.groups = groups; // { '2d': SurfaceGroup, '3d': SurfaceGroup }
    this.onChange = onChange;
    this.current = null; // { obj, manager, is3d, surfIdx }
    this.fields = null; // { x, y, w, h } number inputs
  }

  group() {
    return this.groups[this.current?.is3d ? '3d' : '2d'];
  }

  // Called by the selection wiring. null hides the panel.
  setSelection(sel) {
    this.current = sel;
    this.rebuild();
  }

  rebuild() {
    this.el.replaceChildren();
    this.fields = null;
    if (!this.current) {
      this.section.classList.add('hidden');
      return;
    }
    this.section.classList.remove('hidden');
    // A selection is worth seeing even if the section was folded away.
    this.section.classList.remove('collapsed');
    const { obj, manager, is3d } = this.current;
    const many = manager.selection.length > 1;

    this.titleEl.textContent = many
      ? `SELECTED: ${manager.selection.length} OBJECTS`
      : `SELECTED: ${TYPE_LABELS[obj.type] ?? obj.type.toUpperCase()}`;

    this.el.appendChild(this.buildActionRow(manager, many));

    // With several objects selected, only the group operations apply.
    if (many) {
      this.el.appendChild(this.buildAlignRows(manager));
      const hint = document.createElement('div');
      hint.className = 'dash-hint';
      const line = document.createElement('span');
      line.textContent = 'shift-click an object to add or remove it';
      hint.appendChild(line);
      this.el.appendChild(hint);
      return;
    }

    // Position and size as numbers, in surface (design-resolution) space.
    this.el.appendChild(this.buildTransformRow(obj, manager));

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

    // Portal pairing: explicit beats the draw-order fallback.
    if (obj.type === 'portal') {
      this.el.appendChild(this.buildPortalRow(obj));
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

  buildActionRow(manager, many) {
    const row = document.createElement('div');
    row.className = 'dash-row';

    const dup = document.createElement('button');
    dup.textContent = many ? 'DUPLICATE ALL' : 'DUPLICATE';
    dup.title = 'Ctrl+D';
    dup.addEventListener('click', () => {
      manager.duplicateSelected();
      this.onChange?.();
    });

    const del = document.createElement('button');
    del.textContent = many ? 'DELETE ALL' : 'DELETE';
    del.title = 'Del';
    del.addEventListener('click', () => {
      manager.deleteSelected();
      this.onChange?.();
    });

    row.append(dup, del);
    return row;
  }

  buildAlignRows(manager) {
    const wrap = document.createElement('div');
    const label = document.createElement('div');
    label.className = 'pal-label';
    label.textContent = 'ALIGN';
    wrap.appendChild(label);

    const grid = document.createElement('div');
    grid.className = 'pal-row';
    for (const [edge, text] of [
      ['left', 'LEFT'],
      ['centerX', 'CENTRE X'],
      ['right', 'RIGHT'],
      ['top', 'TOP'],
      ['centerY', 'CENTRE Y'],
      ['bottom', 'BOTTOM'],
    ]) {
      const btn = document.createElement('button');
      btn.className = 'pal-btn';
      btn.style.justifyContent = 'center';
      btn.textContent = text;
      btn.addEventListener('click', () => {
        manager.alignSelected(edge);
        this.onChange?.();
      });
      grid.appendChild(btn);
    }
    wrap.appendChild(grid);
    return wrap;
  }

  buildPortalRow(obj) {
    const group = this.group();
    const wrap = document.createElement('div');

    const row = document.createElement('div');
    row.className = 'obj-cfg-row';
    const label = document.createElement('span');
    label.textContent = 'LEADS TO';
    const select = document.createElement('select');
    select.className = 'fig-select';

    const auto = document.createElement('option');
    auto.value = '';
    auto.textContent = 'AUTO (DRAW ORDER)';
    select.appendChild(auto);

    for (const p of group.allPortals()) {
      if (p.obj === obj) continue;
      const opt = document.createElement('option');
      opt.value = String(p.obj.seq);
      const where = group.surfaces.length > 1 ? ` — PLANE ${PLANE_NAMES[p.surfIdx]}` : '';
      opt.textContent = `PORTAL P${p.obj.seq}${where}`;
      select.appendChild(opt);
    }
    select.value = obj.data.pair != null ? String(obj.data.pair) : '';
    select.addEventListener('change', () => {
      group.setPortalPair(obj, select.value === '' ? null : Number(select.value));
      this.rebuild();
      this.onChange?.();
    });
    row.append(label, select);
    wrap.appendChild(row);

    const hint = document.createElement('div');
    hint.className = 'dash-hint';
    const line = document.createElement('span');
    line.textContent = obj.data.pairNo
      ? `this is P${obj.seq}, in pair ${obj.data.pairNo}`
      : `this is P${obj.seq}, currently unpaired and inert`;
    hint.appendChild(line);
    wrap.appendChild(hint);
    return wrap;
  }

  buildTransformRow(obj, manager) {
    const row = document.createElement('div');
    row.className = 'obj-num-row';
    this.fields = {};

    for (const key of ['x', 'y', 'w', 'h']) {
      const wrap = document.createElement('label');
      wrap.className = 'obj-num';
      const label = document.createElement('span');
      label.textContent = key.toUpperCase();
      const input = document.createElement('input');
      input.type = 'number';
      input.step = '1';
      input.value = Math.round(obj[key]);
      input.addEventListener('change', () => {
        const v = Math.round(parseFloat(input.value));
        if (!Number.isFinite(v)) {
          input.value = Math.round(obj[key]);
          return;
        }
        // Width and height keep the same floor the draw and resize
        // interactions enforce, so a typed value can't produce an
        // object too small to grab again.
        obj[key] = key === 'w' || key === 'h' ? Math.max(MIN_SIZE, v) : v;
        input.value = obj[key];
        manager.position(obj);
        manager.notify();
        this.onChange?.();
      });
      wrap.append(label, input);
      this.fields[key] = input;
      row.appendChild(wrap);
    }
    return row;
  }

  // Keep the numbers in step with dragging on the stage, without stealing
  // a value the user is part-way through typing.
  syncFields() {
    if (!this.fields || !this.current) return;
    const { obj } = this.current;
    for (const [key, input] of Object.entries(this.fields)) {
      if (document.activeElement === input) continue;
      input.value = Math.round(obj[key]);
    }
  }
}
