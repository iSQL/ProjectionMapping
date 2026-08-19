// "SCENES" sidebar section: the named layouts this installation switches
// between. The active scene is the one being edited; picking another one
// stores the current layout first, so switching never loses work.

import { describeScene } from '../persistence.js';

export class ScenePanel {
  constructor(el, { getLibrary, onSwitch, onCreate, onDuplicate, onRename, onDelete }) {
    this.el = el;
    this.getLibrary = getLibrary;
    this.onSwitch = onSwitch;
    this.onCreate = onCreate;
    this.onDuplicate = onDuplicate;
    this.onRename = onRename;
    this.onDelete = onDelete;
    this.rebuild();
  }

  rebuild() {
    this.el.replaceChildren();
    const lib = this.getLibrary();

    lib.scenes.forEach((scene, i) => {
      this.el.appendChild(this.buildRow(scene, i, lib));
    });

    const actions = document.createElement('div');
    actions.className = 'dash-row';
    actions.style.marginTop = '8px';

    const add = document.createElement('button');
    add.textContent = '+ NEW SCENE';
    add.addEventListener('click', () => this.onCreate?.());

    const dup = document.createElement('button');
    dup.textContent = 'DUPLICATE';
    dup.addEventListener('click', () => this.onDuplicate?.());

    actions.append(add, dup);
    this.el.appendChild(actions);

    const hint = document.createElement('div');
    hint.className = 'dash-hint';
    const line = document.createElement('span');
    line.textContent = 'in simulation, number keys jump straight to a scene';
    hint.appendChild(line);
    this.el.appendChild(hint);
  }

  buildRow(scene, i, lib) {
    const row = document.createElement('div');
    row.className = 'scene-row';
    row.classList.toggle('active', scene.id === lib.activeId);

    const cue = document.createElement('span');
    cue.className = 'scene-cue';
    cue.textContent = i < 9 ? String(i + 1) : '';

    const label = document.createElement('button');
    label.className = 'scene-name';
    const name = document.createElement('span');
    name.textContent = scene.name;
    const meta = document.createElement('span');
    meta.className = 'scene-meta';
    meta.textContent = describeScene(scene);
    label.append(name, meta);
    label.addEventListener('click', () => this.onSwitch?.(scene.id));

    const ren = document.createElement('button');
    ren.className = 'rot-btn';
    ren.textContent = 'REN';
    ren.title = 'Rename this scene';
    ren.addEventListener('click', () => {
      const next = window.prompt('Scene name', scene.name);
      if (next && next.trim()) this.onRename?.(scene.id, next.trim());
    });

    const del = document.createElement('button');
    del.className = 'fig-del';
    del.textContent = '×';
    del.title = 'Delete this scene';
    del.disabled = lib.scenes.length < 2;
    del.addEventListener('click', () => {
      if (window.confirm(`Delete "${scene.name}"? This cannot be undone.`)) {
        this.onDelete?.(scene.id);
      }
    });

    row.append(cue, label, ren, del);
    return row;
  }
}
