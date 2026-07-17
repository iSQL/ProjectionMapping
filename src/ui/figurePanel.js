// Editor-only per-figure behavior panel (bottom-left). Lists every runner of
// the active mode's group with its own movement setting (patrol / only right
// / only left), a timed-jump interval in seconds (0 = off), and a remove
// button; plus a button to add new figures.

import { getState, subscribe } from '../state.js';

const BEHAVIORS = [
  ['patrol', '↔ PATROL'],
  ['right', '→ ONLY RIGHT'],
  ['left', '← ONLY LEFT'],
];

export class FigurePanel {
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

  group() {
    return this.groups[getState().mode];
  }

  rebuild() {
    this.el.replaceChildren();

    const title = document.createElement('div');
    title.className = 'pal-label';
    title.textContent = 'FIGURES';
    this.el.appendChild(title);

    const group = this.group();
    group.allRunners().forEach((runner, i) => {
      this.el.appendChild(this.buildRow(runner, i, group));
    });

    const add = document.createElement('button');
    add.className = 'fig-add';
    add.textContent = '+ ADD FIGURE';
    add.addEventListener('click', () => {
      group.addRunner();
      this.rebuild();
      this.onChange?.();
    });
    this.el.appendChild(add);
  }

  buildRow(runner, i, group) {
    const row = document.createElement('div');
    row.className = 'fig-row';

    const dot = document.createElement('span');
    dot.className = 'fig-dot';
    dot.style.background = runner.color;
    dot.style.boxShadow = `0 0 8px ${runner.color}`;

    const name = document.createElement('span');
    name.className = 'fig-name';
    name.textContent = `F${i + 1}`;

    const select = document.createElement('select');
    select.className = 'fig-select';
    for (const [value, label] of BEHAVIORS) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = label;
      opt.selected = runner.behavior === value;
      select.appendChild(opt);
    }
    select.addEventListener('change', () => {
      runner.behavior = select.value;
      this.onChange?.();
    });

    const jumpWrap = document.createElement('label');
    jumpWrap.className = 'fig-jump';
    jumpWrap.title = 'Jump every n seconds (0 = off)';
    const jump = document.createElement('input');
    jump.type = 'number';
    jump.min = '0';
    jump.max = '30';
    jump.step = '0.5';
    jump.value = runner.jumpEvery || 0;
    jump.addEventListener('change', () => {
      runner.jumpEvery = Math.max(0, parseFloat(jump.value) || 0);
      runner.jumpTimer = 0;
      jump.value = runner.jumpEvery;
      this.onChange?.();
    });
    const unit = document.createElement('span');
    unit.textContent = 's↻';
    jumpWrap.append(jump, unit);

    // Jump strength multiplier: scales timed jumps and jump-pad launches.
    const powerWrap = document.createElement('label');
    powerWrap.className = 'fig-jump';
    powerWrap.title = 'Jump strength (multiplier)';
    const power = document.createElement('input');
    power.type = 'number';
    power.min = '0.2';
    power.max = '3';
    power.step = '0.1';
    power.value = runner.jumpPower ?? 1;
    power.addEventListener('change', () => {
      runner.jumpPower = Math.min(3, Math.max(0.2, parseFloat(power.value) || 1));
      power.value = runner.jumpPower;
      this.onChange?.();
    });
    const powerUnit = document.createElement('span');
    powerUnit.textContent = '×⇧';
    powerWrap.append(power, powerUnit);

    const del = document.createElement('button');
    del.className = 'fig-del';
    del.textContent = '×';
    del.title = 'Remove figure';
    del.addEventListener('click', () => {
      group.removeRunner(runner);
      this.rebuild();
      this.onChange?.();
    });

    row.append(dot, name, select, jumpWrap, powerWrap, del);
    return row;
  }
}
