// Second-window output for the projector.
//
// The editor stays on the laptop and this window goes fullscreen on the
// projector, so a layout can be adjusted while the audience is watching.
// There is still exactly ONE simulation: the popup owns no physics and no
// objects, it mirrors each surface's canvas and copies the same warp
// transform, scaled to whatever the projector's resolution turns out to be.
// Same-origin popups share this realm, so the frames are plain DOM writes
// rather than messages.

export class OutputWindow {
  constructor({ onChange }) {
    this.win = null;
    this.root = null;
    this.mirrors = []; // { src: Surface, stage, canvas, ctx }
    this.onChange = onChange;
  }

  get isOpen() {
    return !!this.win && !this.win.closed;
  }

  open() {
    if (this.isOpen) {
      this.win.focus();
      return true;
    }
    const win = window.open('', 'projmap-output', 'width=1280,height=720');
    if (!win) return false; // blocked by the popup blocker

    win.document.title = 'Projection Mapper — OUTPUT';
    win.document.head.replaceChildren();
    const style = win.document.createElement('style');
    style.textContent = `
      html, body { margin: 0; height: 100%; overflow: hidden; background: #000; cursor: none; }
      #out-root { position: absolute; transform-origin: 0 0; }
      .out-stage { position: absolute; top: 0; left: 0; transform-origin: 0 0; will-change: transform; }
      #out-hint {
        position: absolute; left: 0; right: 0; bottom: 0; padding: 10px;
        text-align: center; font: 12px Consolas, monospace; letter-spacing: 2px;
        color: rgba(0, 255, 255, 0.35);
      }
      body.live #out-hint { display: none; }
    `;
    win.document.head.appendChild(style);
    const root = win.document.createElement('div');
    root.id = 'out-root';
    const hint = win.document.createElement('div');
    hint.id = 'out-hint';
    hint.textContent = 'OUTPUT — DRAG ME TO THE PROJECTOR, THEN PRESS F FOR FULLSCREEN';
    win.document.body.replaceChildren(root, hint);

    this.win = win;
    this.root = root;
    this.mirrors = [];

    // The hint has said its piece by the time the window is in position.
    win.setTimeout(() => win.document.body?.classList.add('live'), 6000);

    // F fullscreens the output on whichever display it was dragged to.
    win.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyF') return;
      e.preventDefault();
      if (win.document.fullscreenElement) win.document.exitFullscreen();
      else win.document.documentElement.requestFullscreen().catch(() => {});
    });
    win.addEventListener('beforeunload', () => {
      this.win = null;
      this.root = null;
      this.mirrors = [];
      this.onChange?.(false);
    });

    this.onChange?.(true);
    return true;
  }

  close() {
    if (this.isOpen) this.win.close();
    this.win = null;
    this.root = null;
    this.mirrors = [];
    this.onChange?.(false);
  }

  toggle() {
    if (this.isOpen) {
      this.close();
      return false;
    }
    return this.open();
  }

  // Point the mirror at a different set of surfaces (2D has one, 3D has three).
  setSurfaces(surfaces) {
    if (!this.isOpen) return;
    const same =
      this.mirrors.length === surfaces.length &&
      this.mirrors.every((m, i) => m.src === surfaces[i]);
    if (same) return;

    this.root.replaceChildren();
    this.mirrors = surfaces.map((src) => {
      const stage = this.win.document.createElement('div');
      stage.className = 'out-stage';
      stage.style.width = `${src.w}px`;
      stage.style.height = `${src.h}px`;
      const canvas = this.win.document.createElement('canvas');
      canvas.width = src.w;
      canvas.height = src.h;
      stage.appendChild(canvas);
      this.root.appendChild(stage);
      return { src, stage, canvas, ctx: canvas.getContext('2d') };
    });
  }

  // Called once per frame with the editor's stage area as the reference box,
  // so the projector shows the same framing at its own resolution.
  present(areaW, areaH, { blackout = false } = {}) {
    if (!this.isOpen || !this.mirrors.length) return;
    const win = this.win;
    const scale = Math.min(win.innerWidth / areaW, win.innerHeight / areaH);
    this.root.style.width = `${areaW}px`;
    this.root.style.height = `${areaH}px`;
    this.root.style.left = `${(win.innerWidth - areaW * scale) / 2}px`;
    this.root.style.top = `${(win.innerHeight - areaH * scale) / 2}px`;
    this.root.style.transform = `scale(${scale})`;
    this.root.style.visibility = blackout ? 'hidden' : 'visible';
    if (blackout) return;

    for (const m of this.mirrors) {
      m.stage.style.transform = m.src.stageEl.style.transform;
      m.ctx.clearRect(0, 0, m.canvas.width, m.canvas.height);
      m.ctx.drawImage(m.src.canvas, 0, 0);
    }
  }
}
