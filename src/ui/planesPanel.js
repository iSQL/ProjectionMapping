// "PLANES" dashboard section (3D mode only): per-plane walk topology — where
// walking off the left/right edge of each plane leads (or nothing, making
// that edge a wall) — plus the LINK CORNERS toggle for gluing anchors.

import { getState, subscribe } from '../state.js';
import { PLANE_NAMES } from '../engine3d/engine3d.js';

export class PlanesPanel {
  constructor(el, engine3d, { onChange }) {
    this.el = el;
    this.engine = engine3d;
    this.onChange = onChange;

    subscribe((state) => {
      this.el.classList.toggle('hidden', state.mode !== '3d');
      if (state.mode !== '3d' && this.engine.linkMode) this.engine.setLinkMode(false);
    });
    this.el.classList.toggle('hidden', getState().mode !== '3d');
    this.rebuild();
  }

  rebuild() {
    this.el.replaceChildren();

    const title = document.createElement('div');
    title.className = 'pal-label';
    title.textContent = 'PLANES';
    this.el.appendChild(title);

    this.engine.group.topology.forEach((topo, i) => {
      const row = document.createElement('div');
      row.className = 'plane-row';
      const name = document.createElement('span');
      name.className = 'fig-name';
      name.textContent = PLANE_NAMES[i];
      row.append(
        name,
        this.edgeSelect(i, 'left', '←'),
        this.edgeSelect(i, 'right', '→')
      );
      this.el.appendChild(row);
    });

    const linkBtn = document.createElement('button');
    linkBtn.className = 'pal-btn link-btn';
    linkBtn.textContent = 'LINK CORNERS';
    linkBtn.classList.toggle('active', this.engine.linkMode);
    linkBtn.addEventListener('click', () => {
      this.engine.setLinkMode(!this.engine.linkMode);
      linkBtn.classList.toggle('active', this.engine.linkMode);
    });
    this.el.appendChild(linkBtn);

    const hint = document.createElement('div');
    hint.className = 'dash-hint';
    const s1 = document.createElement('span');
    s1.textContent = 'link: click 2 corners to glue them';
    const s2 = document.createElement('span');
    s2.textContent = 'click same corner twice to unglue';
    hint.append(s1, s2);
    this.el.appendChild(hint);
  }

  edgeSelect(i, side, arrow) {
    const wrap = document.createElement('label');
    wrap.className = 'plane-edge';
    const label = document.createElement('span');
    label.textContent = arrow;
    const select = document.createElement('select');
    select.className = 'fig-select';
    const none = document.createElement('option');
    none.value = '';
    none.textContent = 'WALL';
    select.appendChild(none);
    PLANE_NAMES.forEach((name, j) => {
      if (j === i) return;
      const opt = document.createElement('option');
      opt.value = String(j);
      opt.textContent = name;
      select.appendChild(opt);
    });
    const cur = this.engine.group.topology[i][side];
    select.value = cur != null ? String(cur) : '';
    select.addEventListener('change', () => {
      this.engine.group.topology[i][side] = select.value === '' ? null : Number(select.value);
      this.engine.group.applyTopology();
      this.onChange?.();
    });
    wrap.append(label, select);
    return wrap;
  }
}
