// "CALIBRATION" sidebar section. A sub-mode of the editor that hides every
// object and figure and projects a test pattern instead, so a quad can be
// matched against the real surface. Corners are editable as numbers here
// because a projector rarely lands where a mouse drag can follow.

import { getState, subscribe, setCalibrating } from '../state.js';
import { PLANE_NAMES } from '../engine3d/engine3d.js';

const PATTERNS = [
  ['grid', 'GRID', 'G'],
  ['checker', 'CHECKER', 'K'],
  ['crosshair', 'CROSSHAIR', 'X'],
  ['white', 'WHITE FIELD', 'W'],
];

const CORNER_NAMES = ['TOP-LEFT', 'TOP-RIGHT', 'BOT-RIGHT', 'BOT-LEFT'];

export class CalibratePanel {
  constructor(el, { engines, onChange }) {
    this.el = el;
    this.section = document.getElementById('calibrate-section');
    this.engines = engines; // { '2d': Engine2D, '3d': Engine3D }
    this.onChange = onChange;
    this.pattern = 'grid';
    this.surfIdx = 0;
    this.corner = 0; // the corner the arrow keys move

    subscribe((state) => {
      this.section.classList.toggle('hidden', !state.calibrating);
      document.body.classList.toggle('calib-mode', state.calibrating);
      if (state.calibrating) {
        if (this.surfIdx >= this.surfaces().length) this.surfIdx = 0;
        this.rebuild();
      }
    });
    this.rebuild();
  }

  surfaces() {
    const mode = getState().mode;
    return mode === '2d' ? [this.engines['2d'].surface] : this.engines['3d'].surfaces;
  }

  surface() {
    return this.surfaces()[this.surfIdx] ?? this.surfaces()[0];
  }

  // Null unless calibration is on; the render loop reads this each frame.
  activePattern() {
    return getState().calibrating ? this.pattern : null;
  }

  // Arrow keys nudge the chosen corner, Tab walks around the quad.
  nudge(dx, dy) {
    const warp = this.surface()?.warp;
    if (!warp) return false;
    const corners = warp.getCorners();
    corners[this.corner] = [corners[this.corner][0] + dx, corners[this.corner][1] + dy];
    warp.setCorners(corners);
    this.refreshCornerFields();
    this.onChange?.();
    return true;
  }

  cycleCorner(step = 1) {
    this.corner = (this.corner + step + 4) % 4;
    this.rebuild();
  }

  rebuild() {
    this.el.replaceChildren();
    if (!getState().calibrating) return;

    const surfaces = this.surfaces();

    // Which plane is being calibrated (3D has three).
    if (surfaces.length > 1) {
      const row = document.createElement('div');
      row.className = 'pal-row';
      surfaces.forEach((_, i) => {
        const btn = document.createElement('button');
        btn.className = 'pal-btn';
        btn.classList.toggle('active', i === this.surfIdx);
        btn.textContent = `PLANE ${PLANE_NAMES[i]}`;
        btn.addEventListener('click', () => {
          this.surfIdx = i;
          this.rebuild();
        });
        row.appendChild(btn);
      });
      this.el.appendChild(row);
    }

    const patLabel = document.createElement('div');
    patLabel.className = 'pal-label';
    patLabel.textContent = 'TEST PATTERN';
    this.el.appendChild(patLabel);

    const pats = document.createElement('div');
    pats.className = 'pal-row pal-row-2';
    for (const [id, label, key] of PATTERNS) {
      const btn = document.createElement('button');
      btn.className = 'pal-btn';
      btn.classList.toggle('active', this.pattern === id);
      const name = document.createElement('span');
      name.textContent = label;
      const badge = document.createElement('span');
      badge.className = 'pal-key';
      badge.textContent = key;
      btn.append(name, badge);
      btn.addEventListener('click', () => {
        this.pattern = id;
        this.rebuild();
      });
      pats.appendChild(btn);
    }
    this.el.appendChild(pats);

    this.el.appendChild(this.buildCorners());

    const actions = document.createElement('div');
    actions.className = 'dash-row';
    const reset = document.createElement('button');
    reset.textContent = 'RESET QUAD';
    reset.addEventListener('click', () => {
      this.surface().resetQuad();
      this.refreshCornerFields();
      this.onChange?.();
    });
    const fill = document.createElement('button');
    fill.textContent = 'FILL SCREEN';
    fill.addEventListener('click', () => {
      this.surface().fillScreen();
      this.refreshCornerFields();
      this.onChange?.();
    });
    actions.append(reset, fill);
    this.el.appendChild(actions);

    const done = document.createElement('button');
    done.className = 'fig-add';
    done.textContent = 'DONE — BACK TO EDITOR';
    done.addEventListener('click', () => setCalibrating(false));
    this.el.appendChild(done);

    const hint = document.createElement('div');
    hint.className = 'dash-hint';
    for (const line of [
      'Tab cycles corners · arrows nudge 1px · Shift+arrows 10px',
      'G / K / X / W switch pattern',
      'objects and figures are hidden while calibrating',
    ]) {
      const s = document.createElement('span');
      s.textContent = line;
      hint.appendChild(s);
    }
    this.el.appendChild(hint);
  }

  buildCorners() {
    const wrap = document.createElement('div');
    const label = document.createElement('div');
    label.className = 'pal-label';
    label.textContent = 'CORNERS';
    wrap.appendChild(label);

    const grid = document.createElement('div');
    grid.className = 'corner-grid';
    const head = ['', 'X', 'Y'];
    for (const h of head) {
      const cell = document.createElement('span');
      cell.className = 'corner-head';
      cell.textContent = h;
      grid.appendChild(cell);
    }

    this.cornerFields = [];
    const warp = this.surface().warp;
    warp.getCorners().forEach(([x, y], i) => {
      const name = document.createElement('button');
      name.className = 'corner-name';
      name.classList.toggle('active', i === this.corner);
      name.textContent = CORNER_NAMES[i];
      name.addEventListener('click', () => {
        this.corner = i;
        this.rebuild();
      });
      grid.appendChild(name);

      const fields = [];
      for (const [axis, value] of [[0, x], [1, y]]) {
        const input = document.createElement('input');
        input.type = 'number';
        input.className = 'num';
        input.step = '1';
        input.value = Math.round(value);
        input.addEventListener('change', () => {
          const v = Math.round(parseFloat(input.value));
          if (!Number.isFinite(v)) {
            input.value = Math.round(warp.getCorners()[i][axis]);
            return;
          }
          const corners = warp.getCorners();
          corners[i][axis] = v;
          warp.setCorners(corners);
          this.onChange?.();
        });
        grid.appendChild(input);
        fields.push(input);
      }
      this.cornerFields.push(fields);
    });

    wrap.appendChild(grid);
    return wrap;
  }

  // Keep the numbers honest while corners move by drag, nudge or reset.
  refreshCornerFields() {
    if (!this.cornerFields || !getState().calibrating) return;
    const corners = this.surface().warp.getCorners();
    this.cornerFields.forEach((fields, i) => {
      fields.forEach((input, axis) => {
        if (document.activeElement === input) return;
        input.value = Math.round(corners[i][axis]);
      });
    });
  }

  setPattern(id) {
    if (!PATTERNS.some(([p]) => p === id)) return;
    this.pattern = id;
    this.rebuild();
  }
}
