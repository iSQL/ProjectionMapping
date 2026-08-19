// 4-corner perspective warp for one surface: draggable magenta anchors drive
// a homography applied to the surface's stage as a CSS matrix3d transform.

// Solve the homography mapping (0,0),(W,0),(W,H),(0,H) -> 4 dest points
// via the standard 8-equation DLT system with Gaussian elimination.
function computeHomography(dst, W, H) {
  const src = [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ];
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [X, Y] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]);
    b.push(X);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]);
    b.push(Y);
  }
  const h = solve(A, b);
  if (!h) return null;
  // Column-major matrix3d with the perspective terms in row 4.
  return [
    h[0], h[3], 0, h[6],
    h[1], h[4], 0, h[7],
    0, 0, 1, 0,
    h[2], h[5], 0, 1,
  ];
}

function solve(A, b) {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-10) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / M[i][i]);
}

export class QuadWarp {
  // viewRect: initial viewport rectangle the surface should occupy.
  // isPickMode/onHandlePick: corner-linking support — while pick mode is
  // active, clicking a handle picks it (for gluing) instead of dragging.
  // onDrag fires on every drag move so glued partners can follow live.
  constructor(stageEl, handleLayer, { w, h, labelPrefix = '', viewRect = null, isPickMode = null, onHandlePick = null }) {
    this.isPickMode = isPickMode;
    this.onHandlePick = onHandlePick;
    this.stageEl = stageEl;
    this.handleLayer = handleLayer;
    this.w = w;
    this.h = h;
    this.initialViewRect = viewRect; // kept so RESET QUAD has somewhere to go
    this.corners = this.defaultCorners(viewRect);
    this.handles = [];

    const labels = ['TL', 'TR', 'BR', 'BL'];
    for (let i = 0; i < 4; i++) {
      const el = document.createElement('div');
      el.className = 'quad-handle';
      const label = document.createElement('div');
      label.className = 'coord-label';
      el.appendChild(label);
      handleLayer.appendChild(el);
      this.handles.push(el);
      this.makeDraggable(el, i);
      el.dataset.label = labelPrefix + labels[i];
    }
    this.apply();
    window.addEventListener('resize', () => this.apply());
  }

  defaultCorners(viewRect) {
    let x, y, w, h;
    if (viewRect) {
      ({ x, y, w, h } = viewRect);
    } else {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const scale = Math.min(vw / this.w, vh / this.h) * 0.85;
      w = this.w * scale;
      h = this.h * scale;
      x = (vw - w) / 2;
      y = (vh - h) / 2;
    }
    return [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ];
  }

  makeDraggable(el, idx) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.isPickMode?.()) {
        this.onHandlePick?.(idx);
        return;
      }
      el.setPointerCapture(e.pointerId);
      const move = (ev) => {
        this.corners[idx] = [ev.clientX, ev.clientY];
        this.onDrag?.(idx);
        this.apply();
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        this.onChange?.();
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
    });
  }

  apply() {
    const m = computeHomography(this.corners, this.w, this.h);
    if (m) {
      this.stageEl.style.transform = `matrix3d(${m.join(',')})`;
    }
    this.corners.forEach(([x, y], i) => {
      const el = this.handles[i];
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.querySelector('.coord-label').textContent =
        `${el.dataset.label} ${Math.round(x)},${Math.round(y)}`;
    });
  }

  // Map a viewport point into design-resolution stage space (inverse warp),
  // so drawing works correctly on the warped stage.
  toStageSpace(clientX, clientY) {
    const m = computeHomography(this.corners, this.w, this.h);
    if (!m) return { x: clientX, y: clientY };
    const H = [
      [m[0], m[4], m[12]],
      [m[1], m[5], m[13]],
      [m[3], m[7], 1],
    ];
    const inv = invert3(H);
    if (!inv) return { x: clientX, y: clientY };
    const w = inv[2][0] * clientX + inv[2][1] * clientY + inv[2][2];
    return {
      x: (inv[0][0] * clientX + inv[0][1] * clientY + inv[0][2]) / w,
      y: (inv[1][0] * clientX + inv[1][1] * clientY + inv[1][2]) / w,
    };
  }

  getCorners() {
    return this.corners.map((c) => [...c]);
  }

  setCorners(corners) {
    if (Array.isArray(corners) && corners.length === 4) {
      this.corners = corners.map((c) => [c[0], c[1]]);
      this.apply();
    }
  }
}

function invert3(m) {
  const [a, b, c] = m[0];
  const [d, e, f] = m[1];
  const [g, h, i] = m[2];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < 1e-12) return null;
  const s = 1 / det;
  return [
    [(e * i - f * h) * s, (c * h - b * i) * s, (b * f - c * e) * s],
    [(f * g - d * i) * s, (a * i - c * g) * s, (c * d - a * f) * s],
    [(d * h - e * g) * s, (b * g - a * h) * s, (a * e - b * d) * s],
  ];
}
