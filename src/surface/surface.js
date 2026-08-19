// One projection surface: a quad-warped design-resolution stage holding a
// render canvas, an interactive-object layer, and its own physics world.

import { QuadWarp } from './quadWarp.js';
import { ObjectManager } from './objects.js';
import { SurfacePhysics, RUNNER_H } from './physics.js';
import { computePose, drawPose2D } from '../stickFigure.js';
import { stairStepRects } from './objects.js';
import { getImage, imageReady, pickImage } from '../imageUtil.js';

export class Surface {
  constructor(root, { w, h, labelPrefix = '', viewRect = null, leftOpen = false, rightOpen = false, onChanged, warpOpts = {} }) {
    this.w = w;
    this.h = h;
    this.onChanged = onChanged;
    // Visual size multiplier for figures on this surface — compensates for
    // planes whose projected quad is smaller/larger than the others.
    this.figScale = 1;
    // Optional background image: { src: dataURL, mode: 'stretch' | 'fill' }.
    this.bg = null;

    // DOM: <stage(warped)> canvas + object layer + align frame </stage> plus
    // an unwarped editor-only layer for the corner handles.
    this.stageEl = document.createElement('div');
    this.stageEl.className = 'warp-stage';
    this.stageEl.style.width = `${w}px`;
    this.stageEl.style.height = `${h}px`;

    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.canvas.className = 'surface-canvas';

    this.objectLayer = document.createElement('div');
    this.objectLayer.className = 'object-layer';

    const frame = document.createElement('div');
    frame.className = 'align-frame editor-only';
    if (labelPrefix) {
      const tag = document.createElement('div');
      tag.className = 'surface-tag';
      tag.textContent = labelPrefix.replace(/[^A-Z0-9]/gi, '');
      frame.appendChild(tag);
    }

    this.stageEl.append(this.canvas, this.objectLayer, frame);

    this.handleLayer = document.createElement('div');
    this.handleLayer.className = 'handle-layer editor-only';

    root.append(this.stageEl, this.handleLayer);

    this.ctx = this.canvas.getContext('2d');
    this.physics = new SurfacePhysics({ w, h, leftOpen, rightOpen });
    this.warp = new QuadWarp(this.stageEl, this.handleLayer, { w, h, labelPrefix, viewRect, ...warpOpts });
    this.warp.onChange = () => onChanged?.();
    this.objects = new ObjectManager(this.objectLayer, this.warp, {
      onChange: (objs) => {
        this.physics.setObjects(objs);
        onChanged?.();
      },
    });

    // A freshly drawn photo object immediately asks for its image file.
    this.objects.onPhotoRequest = async (obj) => {
      const src = await pickImage();
      if (src) {
        obj.data.src = src;
        this.objects.notify();
      } else {
        this.objects.remove(obj);
        this.objects.select(null);
        this.objects.notify();
      }
    };
  }

  step(dtMs, hooks) {
    this.physics.step(dtMs, hooks);
  }

  // sim: draw what the projector shows rather than what the editor shows.
  // calibration: a test pattern instead of any content at all.
  render(timeMs, { sim = false, calibration = null } = {}) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);

    if (calibration) {
      drawTestPattern(ctx, calibration, this.w, this.h);
      return;
    }

    if (this.bg?.src) this.drawBackground(ctx);

    for (const o of this.objects.objects) {
      if (sim && o.data.simVisible === false) continue;
      drawObject(ctx, o, timeMs, sim);
    }

    for (const r of this.physics.runners) {
      const { body } = r;
      const pose = computePose({
        phase: r.phase,
        airborne: r.mode === 'jump',
        mode: r.mode,
        height: (RUNNER_H + 14) * this.figScale,
      });
      drawPose2D(ctx, pose, body.position.x, body.position.y + RUNNER_H / 2, r.dir, r.color);
    }
  }

  drawBackground(ctx) {
    const img = getImage(this.bg.src);
    if (!imageReady(img)) return;
    if (this.bg.mode === 'fill') {
      // Cover: scale to fill the stage, center-cropping the overflow.
      const scale = Math.max(this.w / img.naturalWidth, this.h / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (this.w - dw) / 2, (this.h - dh) / 2, dw, dh);
    } else {
      // Stretch to the exact stage size.
      ctx.drawImage(img, 0, 0, this.w, this.h);
    }
  }

  // Put the quad back where this surface started, for when a calibration
  // session has wandered somewhere unrecoverable.
  resetQuad() {
    this.warp.setCorners(this.warp.defaultCorners(this.warp.initialViewRect));
    this.onChanged?.();
  }

  // Stretch the quad over the whole editor stage area.
  fillScreen() {
    const area = document.getElementById('stage-area');
    const w = area.clientWidth;
    const h = area.clientHeight;
    this.warp.setCorners([[0, 0], [w, 0], [w, h], [0, h]]);
    this.onChanged?.();
  }

  getLayout() {
    return {
      quad: this.warp.getCorners(),
      objects: this.objects.serialize(),
      figScale: this.figScale,
      bg: this.bg ? { ...this.bg } : null,
    };
  }

  setLayout(layout) {
    if (layout?.quad) this.warp.setCorners(layout.quad);
    if (layout?.objects) this.objects.load(layout.objects);
    if (typeof layout?.figScale === 'number') this.figScale = layout.figScale;
    if (layout) this.bg = layout.bg ?? null;
  }
}

// ---- calibration test patterns ---------------------------------------------
// Drawn in place of all content so the quad can be matched against the real
// surface without objects and figures in the way.

function drawTestPattern(ctx, kind, w, h) {
  if (kind === 'white') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    return;
  }

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);
  const step = 80;

  if (kind === 'checker') {
    ctx.fillStyle = '#ffffff';
    const cols = Math.ceil(w / step);
    const rows = Math.ceil(h / step);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((r + c) % 2) ctx.fillRect(c * step, r * step, step, step);
      }
    }
    return;
  }

  // Both remaining patterns share a grid; the crosshair adds centre marks.
  ctx.save();
  ctx.strokeStyle = kind === 'crosshair' ? 'rgba(0, 255, 255, 0.35)' : '#00ffff';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= w; x += step) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = 0; y <= h; y += step) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();

  // A heavier border so the quad's edge is unmistakable against the wall.
  ctx.strokeStyle = '#ff00ff';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  if (kind === 'crosshair') {
    ctx.strokeStyle = '#ff00ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.18, 0, Math.PI * 2);
    ctx.stroke();
    // Corner brackets: the first thing to line up on a real surface.
    const a = 60;
    ctx.strokeStyle = '#aaff00';
    ctx.lineWidth = 4;
    for (const [cx, cy, sx, sy] of [
      [0, 0, 1, 1],
      [w, 0, -1, 1],
      [w, h, -1, -1],
      [0, h, 1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * a, cy + sy * 2);
      ctx.lineTo(cx + sx * 2, cy + sy * 2);
      ctx.lineTo(cx + sx * 2, cy + sy * a);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---- neon object visuals (canvas) ------------------------------------------
// Obstacles are masks of real objects: no canvas visual (their editor look is
// the DOM rect, hidden in simulation). All interactive elements stay lit.

function drawObject(ctx, o, t, sim) {
  const angle = ((o.data.angle ?? 0) * Math.PI) / 180;
  const flip = o.data.flipX || o.data.flipY;
  if (angle || flip) {
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    if (angle) ctx.rotate(angle);
    if (flip) ctx.scale(o.data.flipX ? -1 : 1, o.data.flipY ? -1 : 1);
    ctx.translate(-(o.x + o.w / 2), -(o.y + o.h / 2));
  }
  if (o.type === 'ladder') drawLadder(ctx, o);
  else if (o.type === 'stairs') drawStairs(ctx, o);
  else if (o.type === 'portal') drawPortal(ctx, o, t, sim);
  else if (o.type === 'jumppad') drawJumpPad(ctx, o, t);
  else if (o.type === 'photo') drawPhoto(ctx, o, sim);
  // Obstacles show as DOM rects in the editor; only when the user opts a
  // mask into simulation visibility does it get a canvas visual.
  else if (o.type === 'obstacle' && sim) drawObstacle(ctx, o);
  if (angle || flip) ctx.restore();
}

function drawPhoto(ctx, o, sim) {
  const img = o.data.src ? getImage(o.data.src) : null;
  if (img && imageReady(img)) {
    ctx.drawImage(img, o.x, o.y, o.w, o.h);
  } else if (!sim) {
    // Placeholder frame until an image is chosen/loaded.
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.setLineDash([6, 6]);
    ctx.strokeRect(o.x, o.y, o.w, o.h);
    ctx.font = '14px Consolas, monospace';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.textAlign = 'center';
    ctx.fillText('PHOTO', o.x + o.w / 2, o.y + o.h / 2);
    ctx.restore();
  }
}

function drawObstacle(ctx, o) {
  ctx.save();
  ctx.strokeStyle = '#00ffff';
  ctx.fillStyle = 'rgba(0, 255, 255, 0.08)';
  ctx.lineWidth = 2.5;
  ctx.shadowColor = '#00ffff';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.rect(o.x, o.y, o.w, o.h);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawLadder(ctx, o) {
  ctx.save();
  ctx.strokeStyle = '#aaff00';
  ctx.lineWidth = 3;
  ctx.shadowColor = '#aaff00';
  ctx.shadowBlur = 8;
  const x1 = o.x + o.w * 0.22;
  const x2 = o.x + o.w * 0.78;
  ctx.beginPath();
  ctx.moveTo(x1, o.y);
  ctx.lineTo(x1, o.y + o.h);
  ctx.moveTo(x2, o.y);
  ctx.lineTo(x2, o.y + o.h);
  const rungGap = Math.max(14, o.h / Math.max(2, Math.round(o.h / 18)));
  for (let y = o.y + rungGap / 2; y < o.y + o.h; y += rungGap) {
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawStairs(ctx, o) {
  ctx.save();
  ctx.strokeStyle = '#ffaa00';
  ctx.fillStyle = 'rgba(255, 170, 0, 0.08)';
  ctx.lineWidth = 2.5;
  ctx.shadowColor = '#ffaa00';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  for (const s of stairStepRects(o)) {
    ctx.rect(s.x, s.y, s.w, s.h);
  }
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawPortal(ctx, o, t, sim) {
  const color = o.data.color ?? '#888888';
  const cx = o.x + o.w / 2;
  const cy = o.y + o.h / 2;
  const pulse = 0.6 + 0.4 * Math.sin(t / 300 + o.seq);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.ellipse(cx, cy, o.w * 0.38, o.h * 0.48, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = pulse;
  ctx.beginPath();
  ctx.ellipse(cx, cy, o.w * 0.2, o.h * 0.3, 0, 0, Math.PI * 2);
  ctx.stroke();
  // In the editor, name the portal and its pair so the pairing dropdown
  // refers to something you can see on the stage.
  if (!sim) {
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 6;
    ctx.fillStyle = color;
    ctx.font = 'bold 13px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`P${o.seq}`, cx, o.y - 6);
    ctx.font = '11px Consolas, monospace';
    ctx.fillText(o.data.pairNo ? `PAIR ${o.data.pairNo}` : 'UNPAIRED', cx, o.y + o.h + 14);
  }
  ctx.restore();
}

function drawJumpPad(ctx, o, t) {
  ctx.save();
  ctx.strokeStyle = '#ffee00';
  ctx.lineWidth = 3;
  ctx.shadowColor = '#ffee00';
  ctx.shadowBlur = 10;
  // Base bar.
  ctx.beginPath();
  ctx.moveTo(o.x, o.y + o.h);
  ctx.lineTo(o.x + o.w, o.y + o.h);
  ctx.stroke();
  // Rising chevrons.
  const rise = (t / 500) % 1;
  for (const k of [0, 0.5]) {
    const f = (rise + k) % 1;
    const y = o.y + o.h - f * o.h;
    ctx.globalAlpha = 1 - f;
    ctx.beginPath();
    ctx.moveTo(o.x + o.w * 0.2, y);
    ctx.lineTo(o.x + o.w * 0.5, y - o.h * 0.18);
    ctx.lineTo(o.x + o.w * 0.8, y);
    ctx.stroke();
  }
  ctx.restore();
}
