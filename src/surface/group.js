// Coordinates a row of linked surfaces: runners walk off an open edge of one
// surface and continue on the neighbor, and portals pair up across the whole
// group in draw order (1st+2nd, 3rd+4th, …) so a portal on surface A can
// teleport a runner to surface C.

import Matter from 'matter-js';
import { RUNNER_H } from './physics.js';

const RUNNER_COLORS = ['#aaff00', '#00ffff', '#ff00ff'];
const PORTAL_PAIR_COLORS = ['#ff00ff', '#00ffff', '#aaff00', '#ffaa00', '#ff4488', '#66aaff'];

export class SurfaceGroup {
  constructor(surfaces, topology = null) {
    this.surfaces = surfaces;
    // topology[i] = { left: surfaceIdx|null, right: surfaceIdx|null }
    // describes where walking off each edge leads. null = closed edge.
    this.topology = topology ?? surfaces.map(() => ({ left: null, right: null }));
    this.applyTopology();
    this.recomputePortalPairs();
  }

  applyTopology() {
    this.surfaces.forEach((surf, i) => {
      surf.physics.leftOpen = this.topology[i].left != null;
      surf.physics.rightOpen = this.topology[i].right != null;
    });
  }

  ensureRunners(total) {
    let spawned = 0;
    let i = 0;
    while (spawned < total) {
      const surf = this.surfaces[i % this.surfaces.length];
      const slot = Math.floor(i / this.surfaces.length);
      const x = ((slot + 1) / (Math.ceil(total / this.surfaces.length) + 1)) * surf.w;
      surf.physics.spawnRunner(x, spawned % 2 === 0 ? 1 : -1, RUNNER_COLORS[spawned % RUNNER_COLORS.length]);
      spawned++;
      i++;
    }
  }

  step(dtMs) {
    this.surfaces.forEach((surf, idx) => {
      surf.step(dtMs, {
        onExit: (runner, side) => this.handleExit(runner, side, idx),
        onPortal: (runner, portal) => this.handlePortal(runner, portal, idx),
        onLadderTop: (runner, ladder) => this.handleLadderTop(runner, ladder, idx),
      });
    });
  }

  render(timeMs, opts) {
    for (const surf of this.surfaces) surf.render(timeMs, opts);
  }

  handleExit(runner, side, idx) {
    let targetIdx = this.topology[idx][side];
    if (targetIdx == null) {
      if (runner.behavior === 'patrol') {
        runner.dir *= -1;
        return;
      }
      // One-way figures loop: past a closed edge they re-enter at the far
      // end of this surface's walkable chain (may be the same surface).
      targetIdx = this.chainEnd(idx, side === 'right' ? 'left' : 'right');
    }
    const target = this.surfaces[targetIdx];
    const from = this.surfaces[idx];
    const y = runner.body.position.y;
    from.physics.removeRunner(runner);
    target.physics.adoptRunner(runner, side === 'right' ? -20 : target.w + 20, y);
  }

  // Follow left/right topology links from idx to the last surface of the
  // chain in the given direction (with a guard against link cycles).
  chainEnd(idx, side) {
    let cur = idx;
    for (let guard = 0; guard < this.surfaces.length + 1; guard++) {
      const next = this.topology[cur][side];
      if (next == null || next === idx) break;
      cur = next;
    }
    return cur;
  }

  // Ladder with a target plane: figure that finishes the climb continues
  // on the target surface's floor at the same relative x.
  handleLadderTop(runner, ladder, idx) {
    const target = this.surfaces[ladder.data.target];
    if (!target) return false;
    const from = this.surfaces[idx];
    const x = Math.min(target.w - 30, Math.max(30, ladder.x + ladder.w / 2));
    from.physics.removeRunner(runner);
    target.physics.adoptRunner(runner, x, target.h - RUNNER_H / 2 - 2);
    Matter.Body.setVelocity(runner.body, { x: runner.dir * 2.2, y: 0 });
    return true;
  }

  // ---- per-figure management (figure panel + persistence) -----------------

  allRunners() {
    return this.surfaces.flatMap((s) => s.physics.runners);
  }

  addRunner(config = {}) {
    // Spawn on the emptiest surface to keep figures spread out.
    const surf = [...this.surfaces].sort(
      (a, b) => a.physics.runners.length - b.physics.runners.length
    )[0];
    const n = this.allRunners().length;
    return surf.physics.spawnRunner(
      surf.w * (0.25 + Math.random() * 0.5),
      n % 2 === 0 ? 1 : -1,
      config.color ?? RUNNER_COLORS[n % RUNNER_COLORS.length],
      config
    );
  }

  removeRunner(runner) {
    for (const surf of this.surfaces) {
      if (surf.physics.runners.includes(runner)) surf.physics.removeRunner(runner);
    }
  }

  serializeRunners() {
    return this.allRunners().map(({ behavior, jumpEvery, jumpPower, color }) => ({
      behavior, jumpEvery, jumpPower, color,
    }));
  }

  loadRunners(list) {
    if (!Array.isArray(list)) return;
    for (const r of this.allRunners()) this.removeRunner(r);
    for (const config of list) this.addRunner(config);
  }

  // All portals across the group ordered by creation.
  allPortals() {
    const list = [];
    this.surfaces.forEach((surf, idx) => {
      for (const o of surf.objects.objects) {
        if (o.type === 'portal') list.push({ obj: o, surfIdx: idx });
      }
    });
    list.sort((a, b) => a.obj.seq - b.obj.seq);
    return list;
  }

  // Resolve who leads where. A portal can name its partner explicitly
  // (data.pair holds the partner's seq, and both sides must agree); whatever
  // is left over still pairs off in draw order, as it always did.
  portalPairs() {
    const portals = this.allPortals();
    const bySeq = new Map(portals.map((p) => [p.obj.seq, p]));
    const partner = new Map();
    for (const p of portals) {
      if (partner.has(p)) continue;
      const want = p.obj.data.pair;
      if (want == null) continue;
      const q = bySeq.get(want);
      if (q && q !== p && q.obj.data.pair === p.obj.seq) {
        partner.set(p, q);
        partner.set(q, p);
      }
    }
    const rest = portals.filter((p) => !partner.has(p));
    for (let i = 0; i + 1 < rest.length; i += 2) {
      partner.set(rest[i], rest[i + 1]);
      partner.set(rest[i + 1], rest[i]);
    }
    return { portals, partner };
  }

  // Link two portals explicitly, dropping whatever either was pointing at.
  setPortalPair(objA, seqB) {
    const all = this.allPortals().map((p) => p.obj);
    const dropLinksTo = (seq) => {
      for (const o of all) if (o.data.pair === seq) o.data.pair = null;
    };
    dropLinksTo(objA.data.pair);
    dropLinksTo(objA.seq);
    objA.data.pair = null;
    if (seqB != null) {
      const objB = all.find((o) => o.seq === seqB);
      if (objB && objB !== objA) {
        dropLinksTo(objB.data.pair);
        dropLinksTo(objB.seq);
        objA.data.pair = objB.seq;
        objB.data.pair = objA.seq;
      }
    }
    this.recomputePortalPairs();
  }

  recomputePortalPairs() {
    const { portals, partner } = this.portalPairs();
    const numbers = new Map();
    let pairNo = 0;
    for (const p of portals) {
      const q = partner.get(p);
      if (!q) {
        p.obj.data.color = '#666666';
        p.obj.data.pairNo = null;
        continue;
      }
      if (!numbers.has(p)) {
        pairNo++;
        numbers.set(p, pairNo);
        numbers.set(q, pairNo);
      }
      const n = numbers.get(p);
      p.obj.data.pairNo = n;
      p.obj.data.color = PORTAL_PAIR_COLORS[(n - 1) % PORTAL_PAIR_COLORS.length];
    }
  }

  handlePortal(runner, portal, idx) {
    const { portals, partner: partnerOf } = this.portalPairs();
    const self = portals.find((p) => p.obj === portal);
    const partner = self && partnerOf.get(self);
    if (!partner) return; // unpaired portal is inert

    runner.portalCd = 100;
    const dest = partner.obj;
    const dx = dest.x + dest.w / 2;
    const dy = dest.y + dest.h - RUNNER_H / 2 - 1;

    if (partner.surfIdx === idx) {
      Matter.Body.setPosition(runner.body, { x: dx, y: dy });
    } else {
      this.surfaces[idx].physics.removeRunner(runner);
      this.surfaces[partner.surfIdx].physics.adoptRunner(runner, dx, dy);
    }
    Matter.Body.setVelocity(runner.body, { x: runner.dir * 2.2, y: 0 });
  }
}
