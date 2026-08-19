// Simulation-mode HUD. Without it, going live hides every control and the
// cursor, leaving no scene name, no frame rate and no way back but
// remembering E. It fades out after a few idle seconds so it never ends up
// projected during a real show, and any mouse move brings it back.

import { getState, subscribe, toggleEditing, togglePaused, toggleBlackout } from '../state.js';

const IDLE_MS = 3000;

export class ShowHud {
  constructor({ getScenes, getActiveId, onCue, onToggleOutput, isOutputOpen }) {
    this.getScenes = getScenes;
    this.getActiveId = getActiveId;
    this.onCue = onCue;
    this.onToggleOutput = onToggleOutput;
    this.isOutputOpen = isOutputOpen;

    this.visible = true;
    this.idleTimer = null;
    this.startedAt = 0;
    this.fps = 0;
    this.figures = 0;

    this.build();
    subscribe((state) => {
      this.root.classList.toggle('hidden', state.editing);
      if (!state.editing) {
        this.startedAt = performance.now();
        this.rebuildCues();
        this.wake();
      }
      this.refreshControls();
    });

    window.addEventListener('mousemove', () => {
      if (!getState().editing) this.wake();
    });
  }

  build() {
    const root = document.createElement('div');
    root.id = 'show-hud';
    root.className = 'hidden';

    // Top bar: what is running right now.
    const top = document.createElement('div');
    top.className = 'hud-bar hud-top';
    this.liveDot = span('hud-dot');
    this.sceneName = span('hud-scene');
    this.clock = span('hud-dim');
    this.stats = span('hud-dim');
    const keys = span('hud-dim');
    keys.textContent = 'H HUD';
    top.append(this.liveDot, this.sceneName, this.clock, this.stats, keys);
    keys.style.marginLeft = 'auto';

    // Cue list: the scenes, switchable mid-show.
    this.cues = document.createElement('div');
    this.cues.className = 'hud-cues';

    // Bottom bar: the controls an operator actually reaches for.
    const bottom = document.createElement('div');
    bottom.className = 'hud-bar hud-bottom';
    this.pauseBtn = button('PAUSE', 'SPACE', () => togglePaused());
    this.blackBtn = button('BLACKOUT', 'B', () => toggleBlackout());
    this.outBtn = button('OUTPUT WINDOW', 'O', () => this.onToggleOutput?.());
    const editBtn = button('BACK TO EDITOR', 'E', () => toggleEditing());
    bottom.append(this.pauseBtn, this.blackBtn, this.outBtn, editBtn);
    editBtn.style.marginLeft = 'auto';

    root.append(top, this.cues, bottom);
    document.body.appendChild(root);
    this.root = root;

    // The HUD is chrome, never part of the projected image.
    root.addEventListener('mousemove', () => this.wake());
  }

  wake() {
    this.visible = true;
    this.root.classList.remove('idle');
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.visible = false;
      this.root.classList.add('idle');
    }, IDLE_MS);
  }

  toggle() {
    this.visible = !this.visible;
    this.root.classList.toggle('idle', !this.visible);
    clearTimeout(this.idleTimer);
    if (this.visible) this.wake();
  }

  rebuildCues() {
    this.cues.replaceChildren();
    const activeId = this.getActiveId();
    this.getScenes().forEach((scene, i) => {
      const row = document.createElement('button');
      row.className = 'hud-cue';
      row.classList.toggle('live', scene.id === activeId);
      const n = span('hud-cue-n');
      n.textContent = i < 9 ? String(i + 1) : '·';
      const name = span('');
      name.textContent = scene.name;
      row.append(n, name);
      row.addEventListener('click', () => this.onCue?.(scene.id));
      this.cues.appendChild(row);
    });
  }

  refreshControls() {
    const { paused, blackout } = getState();
    this.pauseBtn?.classList.toggle('on', paused);
    this.pauseBtn?.firstChild && (this.pauseBtn.firstChild.textContent = paused ? 'RESUME' : 'PAUSE');
    this.blackBtn?.classList.toggle('on', blackout);
    this.outBtn?.classList.toggle('on', !!this.isOutputOpen?.());
  }

  // Called from the frame loop with live numbers.
  update(fps, figures) {
    if (getState().editing || !this.root || this.root.classList.contains('hidden')) return;
    const scenes = this.getScenes();
    const active = scenes.find((s) => s.id === this.getActiveId());
    this.sceneName.textContent = active ? active.name : 'UNSAVED';
    this.clock.textContent = elapsed(performance.now() - this.startedAt);
    this.stats.textContent = `${figures} FIGURES · ${Math.round(fps)} FPS`;
  }
}

function span(className) {
  const el = document.createElement('span');
  if (className) el.className = className;
  return el;
}

function button(label, key, onClick) {
  const btn = document.createElement('button');
  btn.className = 'hud-btn';
  const text = document.createElement('span');
  text.textContent = label;
  const kbd = document.createElement('span');
  kbd.className = 'hud-key';
  kbd.textContent = key;
  btn.append(text, kbd);
  btn.addEventListener('click', onClick);
  return btn;
}

function elapsed(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}
