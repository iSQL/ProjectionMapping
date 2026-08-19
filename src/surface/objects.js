// Drawable interactive objects on a surface. The active tool (dashboard
// palette) decides what a click-drag creates:
//   obstacle — masks a real-world item; solid, runners jump over it.
//              Invisible in simulation mode.
//   ladder   — runners climb it upward. Always visible (lit element).
//   stairs   — stepped ramp runners hop up/down. Ascends in drag direction.
//   portal   — teleporter; portals pair up in draw order (1st+2nd, 3rd+4th…),
//              pairs can span surfaces.
//   jumppad  — launches runners upward when they walk over it.
//
// DOM divs provide editor affordances (selection, move, resize); the pretty
// neon visuals are drawn on the surface canvas each frame.

import { getState } from '../state.js';

export const MIN_SIZE = 12;

// Global across all surfaces so portal draw-order pairing spans surfaces.
let seqCounter = 1;

export function bumpSeq(to) {
  seqCounter = Math.max(seqCounter, to);
}

// Transform a world point into an object's local (unrotated) frame,
// centered on the object. Used for sensor overlap tests on rotated objects.
export function toObjectLocal(obj, x, y) {
  const a = (-(obj.data.angle ?? 0) * Math.PI) / 180;
  const dx = x - (obj.x + obj.w / 2);
  const dy = y - (obj.y + obj.h / 2);
  return {
    x: dx * Math.cos(a) - dy * Math.sin(a),
    y: dx * Math.sin(a) + dy * Math.cos(a),
  };
}

// Stairs are simulated and drawn as N step rectangles rising in data.dir.
export function stairStepRects(obj) {
  const n = Math.max(3, Math.min(12, Math.round(obj.w / 26)));
  const stepW = obj.w / n;
  const rects = [];
  for (let i = 0; i < n; i++) {
    const rise = (obj.h * (i + 1)) / n;
    const xi = obj.data.dir >= 0 ? obj.x + i * stepW : obj.x + obj.w - (i + 1) * stepW;
    rects.push({ x: xi, y: obj.y + obj.h - rise, w: stepW, h: rise });
  }
  return rects;
}

export class ObjectManager {
  constructor(layerEl, warp, { onChange }) {
    this.layerEl = layerEl;
    this.warp = warp;
    this.onChange = onChange;
    this.objects = []; // { seq, type, x, y, w, h, data, el }
    this.selected = null; // primary selection (the last one clicked)
    this.selection = []; // everything selected on this surface, primary included

    this.initDraw();
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Delete' || e.code === 'Backspace') {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        this.deleteSelected();
      }
    });
  }

  initDraw() {
    this.layerEl.addEventListener('pointerdown', (e) => {
      if (document.body.classList.contains('sim-mode')) return;
      if (e.target !== this.layerEl) return; // objects handle their own drags
      e.preventDefault();
      this.select(null);

      const type = getState().tool;
      const start = this.warp.toStageSpace(e.clientX, e.clientY);
      const obj = this.add({ type, x: start.x, y: start.y, w: 0, h: 0, data: {} }, false);
      this.layerEl.setPointerCapture(e.pointerId);
      let lastX = start.x;

      const move = (ev) => {
        const p = this.warp.toStageSpace(ev.clientX, ev.clientY);
        lastX = p.x;
        obj.x = Math.min(start.x, p.x);
        obj.y = Math.min(start.y, p.y);
        obj.w = Math.abs(p.x - start.x);
        obj.h = Math.abs(p.y - start.y);
        this.position(obj);
      };
      const up = () => {
        this.layerEl.removeEventListener('pointermove', move);
        this.layerEl.removeEventListener('pointerup', up);
        if (obj.w < MIN_SIZE || obj.h < MIN_SIZE) {
          this.remove(obj);
        } else {
          if (type === 'stairs') obj.data.dir = lastX >= start.x ? 1 : -1;
          this.select(obj);
          this.notify();
          if (type === 'photo' && !obj.data.src) this.onPhotoRequest?.(obj);
        }
      };
      this.layerEl.addEventListener('pointermove', move);
      this.layerEl.addEventListener('pointerup', up);
    });
  }

  add(props, notify = true) {
    const el = document.createElement('div');
    el.className = `obj obj-${props.type}`;
    const grip = document.createElement('div');
    grip.className = 'grip';
    el.appendChild(grip);
    this.layerEl.appendChild(el);

    const obj = {
      seq: props.seq ?? seqCounter++,
      ...props,
      data: { ...(props.data ?? {}) },
      el,
    };
    // Visible in simulation mode? Obstacles mask real objects, so they
    // default to hidden; everything else is projected content.
    obj.data.simVisible ??= obj.type !== 'obstacle';
    bumpSeq(obj.seq + 1);
    this.objects.push(obj);
    this.position(obj);

    // Move by dragging the body. Shift-click adds to the selection instead,
    // and dragging any selected object moves the whole selection.
    el.addEventListener('pointerdown', (e) => {
      if (e.target === grip) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) {
        this.toggleInSelection(obj);
        return;
      }
      if (!this.selection.includes(obj)) this.select(obj);
      el.setPointerCapture(e.pointerId);
      const startP = this.warp.toStageSpace(e.clientX, e.clientY);
      const moving = this.selection.length ? [...this.selection] : [obj];
      const orig = moving.map((o) => ({ o, x: o.x, y: o.y }));
      const move = (ev) => {
        const p = this.warp.toStageSpace(ev.clientX, ev.clientY);
        for (const m of orig) {
          m.o.x = m.x + (p.x - startP.x);
          m.o.y = m.y + (p.y - startP.y);
          this.position(m.o);
        }
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        this.notify();
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
    });

    // Resize by dragging the corner grip.
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.select(obj);
      grip.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const p = this.warp.toStageSpace(ev.clientX, ev.clientY);
        obj.w = Math.max(MIN_SIZE, p.x - obj.x);
        obj.h = Math.max(MIN_SIZE, p.y - obj.y);
        this.position(obj);
      };
      const up = () => {
        grip.removeEventListener('pointermove', move);
        grip.removeEventListener('pointerup', up);
        this.notify();
      };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', up);
    });

    if (notify) this.notify();
    return obj;
  }

  position(obj) {
    obj.el.style.left = `${obj.x}px`;
    obj.el.style.top = `${obj.y}px`;
    obj.el.style.width = `${obj.w}px`;
    obj.el.style.height = `${obj.h}px`;
    const t = [];
    if (obj.data.angle) t.push(`rotate(${obj.data.angle}deg)`);
    if (obj.data.flipX || obj.data.flipY) {
      t.push(`scale(${obj.data.flipX ? -1 : 1}, ${obj.data.flipY ? -1 : 1})`);
    }
    obj.el.style.transform = t.join(' ');
  }

  select(obj) {
    this.setSelection(obj ? [obj] : [], obj);
  }

  toggleInSelection(obj) {
    const next = this.selection.includes(obj)
      ? this.selection.filter((o) => o !== obj)
      : [...this.selection, obj];
    this.setSelection(next, next[next.length - 1] ?? null);
  }

  setSelection(list, primary = null) {
    for (const o of this.selection) o.el.classList.remove('selected', 'co-selected');
    this.selection = [...list];
    this.selected = primary ?? this.selection[this.selection.length - 1] ?? null;
    for (const o of this.selection) {
      o.el.classList.add(o === this.selected ? 'selected' : 'co-selected');
    }
    this.onSelect?.(this.selected);
  }

  deleteSelected() {
    if (!this.selection.length) return;
    for (const o of this.selection) this.remove(o);
    this.setSelection([]);
    this.notify();
  }

  // Copy the selection a little down and to the right, and select the copies
  // so a duplicate can be dragged straight into place.
  duplicateSelected() {
    if (!this.selection.length) return [];
    const copies = this.selection.map((o) =>
      this.add({ type: o.type, x: o.x + 14, y: o.y + 14, w: o.w, h: o.h, data: { ...o.data } }, false)
    );
    // A copied portal cannot inherit its original's explicit partner.
    for (const c of copies) if (c.type === 'portal') c.data.pair = null;
    this.setSelection(copies);
    this.notify();
    return copies;
  }

  // Nudge every selected object; used by the arrow keys.
  nudgeSelected(dx, dy) {
    if (!this.selection.length) return false;
    for (const o of this.selection) {
      o.x += dx;
      o.y += dy;
      this.position(o);
    }
    this.notify();
    return true;
  }

  // Align the selection inside its own bounding box.
  alignSelected(edge) {
    if (this.selection.length < 2) return false;
    const box = this.selectionBounds();
    for (const o of this.selection) {
      if (edge === 'left') o.x = box.x;
      else if (edge === 'right') o.x = box.x + box.w - o.w;
      else if (edge === 'centerX') o.x = box.x + (box.w - o.w) / 2;
      else if (edge === 'top') o.y = box.y;
      else if (edge === 'bottom') o.y = box.y + box.h - o.h;
      else if (edge === 'centerY') o.y = box.y + (box.h - o.h) / 2;
      this.position(o);
    }
    this.notify();
    return true;
  }

  selectionBounds() {
    const xs = this.selection.map((o) => o.x);
    const ys = this.selection.map((o) => o.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return {
      x,
      y,
      w: Math.max(...this.selection.map((o) => o.x + o.w)) - x,
      h: Math.max(...this.selection.map((o) => o.y + o.h)) - y,
    };
  }

  remove(obj) {
    obj.el.remove();
    this.objects = this.objects.filter((o) => o !== obj);
    this.selection = this.selection.filter((o) => o !== obj);
    if (this.selected === obj) this.selected = null;
  }

  serialize() {
    return this.objects.map(({ seq, type, x, y, w, h, data }) => ({
      seq, type, x, y, w, h, data: { ...data },
    }));
  }

  load(list) {
    this.select(null);
    for (const o of [...this.objects]) this.remove(o);
    for (const o of list || []) {
      if (o.w >= MIN_SIZE && o.h >= MIN_SIZE) this.add({ ...o }, false);
    }
    this.notify();
  }

  notify() {
    this.onChange(this.objects);
  }
}
