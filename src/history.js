// Undo/redo over whole-layout snapshots.
//
// A snapshot is the same JSON the profile is saved from, so anything that
// round-trips through getLayout/setLayout (quads, objects, runners, corner
// links, plane topology, backgrounds) is undoable without per-action
// bookkeeping. Steps are pushed on the same debounce as the auto-save, so a
// drag collapses into one entry however many mousemoves it took.

const LIMIT = 50;

export class History {
  constructor({ snapshot, restore, onChange }) {
    this.snapshot = snapshot;
    this.restore = restore;
    this.onChange = onChange;
    this.stack = [];
    this.index = -1;
  }

  // Start (or restart) the timeline from the current layout.
  reset() {
    this.stack = [JSON.stringify(this.snapshot())];
    this.index = 0;
    this.onChange?.(this);
  }

  // Record the current layout as a new step. A step identical to the
  // current one is dropped, so idle saves don't fill the stack.
  push() {
    const snap = JSON.stringify(this.snapshot());
    if (snap === this.stack[this.index]) return;
    this.stack.splice(this.index + 1); // a new edit discards the redo tail
    this.stack.push(snap);
    if (this.stack.length > LIMIT) this.stack.shift();
    this.index = this.stack.length - 1;
    this.onChange?.(this);
  }

  // Timelines are kept per scene, so switching away and back does not throw
  // away the steps that belong to the scene you left.
  exportState() {
    return { stack: [...this.stack], index: this.index };
  }

  importState(saved) {
    this.stack = [...saved.stack];
    this.index = saved.index;
    this.onChange?.(this);
  }

  canUndo() {
    return this.index > 0;
  }

  canRedo() {
    return this.index < this.stack.length - 1;
  }

  undo() {
    return this.step(-1);
  }

  redo() {
    return this.step(1);
  }

  step(delta) {
    const next = this.index + delta;
    if (next < 0 || next >= this.stack.length) return false;
    this.index = next;
    this.restore(JSON.parse(this.stack[this.index]));
    this.onChange?.(this);
    return true;
  }
}
