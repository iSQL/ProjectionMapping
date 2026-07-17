// 2D mapping engine: a single quad-warped surface (flat wall) with the full
// interactive-object set and stick-figure runners.

import { Surface } from '../surface/surface.js';
import { SurfaceGroup } from '../surface/group.js';

export class Engine2D {
  constructor({ onLayoutChange }) {
    const root = document.getElementById('stage-2d');
    // Default quad centered in the stage area (left of the sidebar).
    const area = document.getElementById('stage-area');
    const aw = area.clientWidth;
    const ah = area.clientHeight;
    const scale = Math.min(aw / 1280, ah / 720) * 0.85;
    this.surface = new Surface(root, {
      w: 1280,
      h: 720,
      viewRect: {
        x: (aw - 1280 * scale) / 2,
        y: (ah - 720 * scale) / 2,
        w: 1280 * scale,
        h: 720 * scale,
      },
      onChanged: () => {
        this.group.recomputePortalPairs();
        onLayoutChange?.();
      },
    });
    this.group = new SurfaceGroup([this.surface]);
    this.group.ensureRunners(4);
  }

  stepPhysics(dtMs) {
    this.group.step(dtMs);
  }

  render() {
    this.group.render(performance.now());
  }

  getLayout() {
    return {
      s2d: this.surface.getLayout(),
      runners2d: this.group.serializeRunners(),
    };
  }

  setLayout(layout) {
    if (layout?.s2d) this.surface.setLayout(layout.s2d);
    this.group.loadRunners(layout?.runners2d);
  }
}
