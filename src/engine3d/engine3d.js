// 3D mapping engine for a single projector: three quad-warped surfaces
// (planes A, B, C) mapped onto the faces of a physical box.
//
// Walk topology: each plane edge either leads to another plane or is closed
// (configured in the PLANES panel). Default: A ↔ B are the ground chain and
// C is the upper plane — figures walk between A and B, but reach C only via
// a ladder with "TOP →  C" or a portal pair ending on C.
//
// Corner linking: two (or more) corner anchors can be glued so they move as
// one point — exactly what a shared box edge needs. Toggle LINK CORNERS,
// click two handles to glue them; click the same handle twice to unglue it.

import { Surface } from '../surface/surface.js';
import { SurfaceGroup } from '../surface/group.js';

const SURFACE_W = 900;
const SURFACE_H = 680;
const LABELS = ['A·', 'B·', 'C·'];

export const PLANE_NAMES = ['A', 'B', 'C'];

export class Engine3D {
  constructor({ onLayoutChange }) {
    const root = document.getElementById('stage-3d');
    this.onLayoutChange = onLayoutChange;
    this.linkMode = false;
    this.pendingPick = null; // { s, c } first handle picked in link mode
    this.links = []; // glue groups: [[{ s, c }, { s, c }, ...], ...]

    const onChanged = () => {
      this.group.recomputePortalPairs();
      onLayoutChange?.();
    };

    const area = document.getElementById('stage-area');
    this.surfaces = [0, 1, 2].map((i) => {
      const vw = area.clientWidth;
      const vh = area.clientHeight;
      const m = 24;
      const w = vw / 3 - m * 2;
      const surf = new Surface(root, {
        w: SURFACE_W,
        h: SURFACE_H,
        labelPrefix: LABELS[i],
        viewRect: { x: (vw / 3) * i + m, y: vh * 0.16, w, h: vh * 0.66 },
        onChanged,
        warpOpts: {
          isPickMode: () => this.linkMode,
          onHandlePick: (c) => this.pickHandle(i, c),
        },
      });
      surf.warp.onDrag = (c) => this.propagateLinked(i, c);
      return surf;
    });

    // Default: A and B chained on the ground, C is the upper plane.
    this.group = new SurfaceGroup(this.surfaces, [
      { left: null, right: 1 },
      { left: 0, right: null },
      { left: null, right: null },
    ]);
    this.group.ensureRunners(6);
  }

  // ---- corner linking ------------------------------------------------------

  setLinkMode(on) {
    this.linkMode = on;
    if (!on) this.pendingPick = null;
    this.refreshHandleStyles();
  }

  pickHandle(s, c) {
    const p = this.pendingPick;
    if (p && p.s === s && p.c === c) {
      // Same handle picked twice: unglue it.
      this.unlink(s, c);
      this.pendingPick = null;
    } else if (p) {
      this.link(p, { s, c });
      this.pendingPick = null;
    } else {
      this.pendingPick = { s, c };
    }
    this.refreshHandleStyles();
  }

  findGroupIdx(s, c) {
    return this.links.findIndex((g) => g.some((p) => p.s === s && p.c === c));
  }

  link(a, b) {
    if (a.s === b.s && a.c === b.c) return;
    const ga = this.findGroupIdx(a.s, a.c);
    const gb = this.findGroupIdx(b.s, b.c);
    if (ga !== -1 && ga === gb) return; // already glued together
    if (ga === -1 && gb === -1) {
      this.links.push([{ ...a }, { ...b }]);
    } else if (ga !== -1 && gb !== -1) {
      this.links[ga].push(...this.links[gb]);
      this.links.splice(gb, 1);
    } else {
      const g = this.links[ga !== -1 ? ga : gb];
      g.push(ga !== -1 ? { ...b } : { ...a });
    }
    // Snap the whole group onto the first-picked point.
    const [ax, ay] = this.surfaces[a.s].warp.corners[a.c];
    this.moveGroup(a.s, a.c, ax, ay);
    this.onLayoutChange?.();
  }

  unlink(s, c) {
    const gi = this.findGroupIdx(s, c);
    if (gi === -1) return;
    this.links[gi] = this.links[gi].filter((p) => !(p.s === s && p.c === c));
    if (this.links[gi].length < 2) this.links.splice(gi, 1);
    this.onLayoutChange?.();
  }

  // While a glued handle is dragged, its whole group follows.
  propagateLinked(s, c) {
    const [x, y] = this.surfaces[s].warp.corners[c];
    this.moveGroup(s, c, x, y);
  }

  moveGroup(s, c, x, y) {
    const gi = this.findGroupIdx(s, c);
    if (gi === -1) return;
    for (const p of this.links[gi]) {
      if (p.s === s && p.c === c) continue;
      this.surfaces[p.s].warp.corners[p.c] = [x, y];
      this.surfaces[p.s].warp.apply();
    }
  }

  refreshHandleStyles() {
    this.surfaces.forEach((surf, s) => {
      surf.warp.handles.forEach((el, c) => {
        el.classList.toggle('linked', this.findGroupIdx(s, c) !== -1);
        el.classList.toggle(
          'link-pick',
          this.pendingPick?.s === s && this.pendingPick?.c === c
        );
      });
    });
  }

  // ---- heartbeat / persistence --------------------------------------------

  stepSim(dtMs) {
    this.group.step(dtMs);
  }

  render() {
    this.group.render(performance.now());
  }

  setEditing() {
    // Editor chrome visibility is handled by the sim-mode CSS class.
  }

  getLayout() {
    return {
      s3d: this.surfaces.map((s) => s.getLayout()),
      runners3d: this.group.serializeRunners(),
      links3d: this.links.map((g) => g.map((p) => ({ ...p }))),
      topology3d: this.group.topology.map((t) => ({ ...t })),
    };
  }

  setLayout(layout) {
    if (Array.isArray(layout?.s3d)) {
      this.surfaces.forEach((s, i) => layout.s3d[i] && s.setLayout(layout.s3d[i]));
    }
    this.group.loadRunners(layout?.runners3d);
    if (Array.isArray(layout?.links3d)) {
      this.links = layout.links3d.map((g) => g.map((p) => ({ ...p })));
      this.refreshHandleStyles();
    }
    if (Array.isArray(layout?.topology3d)) {
      this.group.topology = layout.topology3d.map((t) => ({ ...t }));
      this.group.applyTopology();
    }
  }
}
