// Matter.js world for one surface. Static bodies mirror obstacles and stair
// steps; ladders, portals and jump pads act as sensor regions handled
// geometrically each tick. Runners patrol, jump over obstacles, hop up
// stairs, climb ladders, launch off jump pads and step through portals.
// Open edges hand runners to the neighboring surface via hooks.onExit.

import Matter from 'matter-js';
import { stairStepRects, toObjectLocal } from './objects.js';

export const RUNNER_W = 16;
export const RUNNER_H = 44;
const RUNNER_SPEED = 2.2;
const CLIMB_SPEED = 2.6;
const STAIR_HOP_VY = 5.5;
const PAD_VY = 14;
const EXIT_MARGIN = 30;

export class SurfacePhysics {
  constructor({ w, h, leftOpen = false, rightOpen = false }) {
    this.w = w;
    this.h = h;
    this.leftOpen = leftOpen;
    this.rightOpen = rightOpen;

    this.engine = Matter.Engine.create({ gravity: { x: 0, y: 1 } });
    this.world = this.engine.world;
    this.obstacleBodies = [];
    this.stairBodies = [];
    this.ladders = [];
    this.portals = [];
    this.pads = [];
    this.runners = [];

    this.floor = Matter.Bodies.rectangle(w / 2, h + 30, w * 3, 60, { isStatic: true });
    Matter.Composite.add(this.world, this.floor);
  }

  setObjects(objects) {
    Matter.Composite.remove(this.world, [...this.obstacleBodies, ...this.stairBodies]);
    this.obstacleBodies = [];
    this.stairBodies = [];
    this.ladders = [];
    this.portals = [];
    this.pads = [];

    for (const o of objects) {
      const angle = ((o.data.angle ?? 0) * Math.PI) / 180;
      if (o.type === 'obstacle') {
        this.obstacleBodies.push(
          Matter.Bodies.rectangle(o.x + o.w / 2, o.y + o.h / 2, o.w, o.h, {
            isStatic: true,
            label: 'obstacle',
            angle,
          })
        );
      } else if (o.type === 'stairs') {
        // Each step is rotated with the stairs, orbiting the stairs center.
        const cx = o.x + o.w / 2;
        const cy = o.y + o.h / 2;
        for (const s of stairStepRects(o)) {
          let sx = s.x + s.w / 2;
          let sy = s.y + s.h / 2;
          // Mirror step centers for flipped stairs (flips ascend direction).
          if (o.data.flipX) sx = 2 * cx - sx;
          if (o.data.flipY) sy = 2 * cy - sy;
          if (angle) {
            const dx = sx - cx;
            const dy = sy - cy;
            sx = cx + dx * Math.cos(angle) - dy * Math.sin(angle);
            sy = cy + dx * Math.sin(angle) + dy * Math.cos(angle);
          }
          this.stairBodies.push(
            Matter.Bodies.rectangle(sx, sy, s.w, s.h, {
              isStatic: true,
              label: 'stairs',
              angle,
            })
          );
        }
      } else if (o.type === 'ladder') {
        this.ladders.push(o);
      } else if (o.type === 'portal') {
        this.portals.push(o);
      } else if (o.type === 'jumppad') {
        this.pads.push(o);
      }
    }
    Matter.Composite.add(this.world, [...this.obstacleBodies, ...this.stairBodies]);
  }

  statics() {
    return [this.floor, ...this.obstacleBodies, ...this.stairBodies];
  }

  spawnRunner(x, dir, color, config = {}) {
    const body = Matter.Bodies.rectangle(x, this.h - RUNNER_H / 2 - 2, RUNNER_W, RUNNER_H, {
      inertia: Infinity,
      friction: 0.001,
      frictionAir: 0.0,
      restitution: 0,
      label: 'runner',
      // Figures pass through each other (same negative collision group);
      // otherwise two walking head-on push each other into a deadlock.
      collisionFilter: { group: -1 },
    });
    const runner = {
      body,
      dir,
      color,
      // Per-figure behavior:
      //   patrol — walk back and forth, turning at closed edges
      //   right / left — one direction only; wraps around the whole
      //   surface loop instead of turning
      behavior: config.behavior ?? 'patrol',
      jumpEvery: config.jumpEvery ?? 0, // seconds; 0 = no timed jump
      jumpPower: config.jumpPower ?? 1, // multiplier on jump/pad velocity
      jumpTimer: 0,
      phase: Math.random() * Math.PI * 2,
      grounded: false,
      climbing: null, // ladder object while climbing
      ladderCd: 0,
      portalCd: 0,
      padCd: 0,
      mode: 'run',
    };
    Matter.Composite.add(this.world, body);
    this.runners.push(runner);
    return runner;
  }

  removeRunner(runner) {
    Matter.Composite.remove(this.world, runner.body);
    this.runners = this.runners.filter((r) => r !== runner);
  }

  adoptRunner(runner, x, y) {
    Matter.Composite.add(this.world, runner.body);
    Matter.Body.setPosition(runner.body, { x, y });
    this.runners.push(runner);
  }

  step(dtMs, hooks = {}) {
    // Iterate a copy: hooks may transfer runners out of this surface.
    for (const r of [...this.runners]) {
      const { body } = r;
      r.ladderCd = Math.max(0, r.ladderCd - 1);
      r.portalCd = Math.max(0, r.portalCd - 1);
      r.padCd = Math.max(0, r.padCd - 1);

      const feetY = body.position.y + RUNNER_H / 2;

      // ---- ladder climbing --------------------------------------------
      if (r.climbing) {
        const lad = r.climbing;
        Matter.Body.setVelocity(body, { x: 0, y: -CLIMB_SPEED });
        r.mode = 'climb';
        r.phase += 0.008 * dtMs;
        // Top of the (possibly rotated) ladder's bounding box.
        const la = ((lad.data.angle ?? 0) * Math.PI) / 180;
        const ladTop =
          lad.y + lad.h / 2 -
          (lad.h * Math.abs(Math.cos(la)) + lad.w * Math.abs(Math.sin(la))) / 2;
        if (feetY <= ladTop + 4 || !this.ladders.includes(lad)) {
          r.climbing = null;
          r.ladderCd = 120;
          // A ladder with a target plane hands the figure to the group
          // (it continues on that plane); otherwise hop onto the ledge.
          const transferred =
            lad.data.target != null && hooks.onLadderTop?.(r, lad) === true;
          if (!transferred) {
            Matter.Body.setVelocity(body, { x: r.dir * RUNNER_SPEED * 1.2, y: -6 });
          }
        }
        continue;
      }

      // Ground check: short ray from feet downward.
      const groundHits = Matter.Query.ray(
        this.statics(),
        { x: body.position.x, y: feetY - 4 },
        { x: body.position.x, y: feetY + 6 }
      );
      r.grounded = groundHits.length > 0;

      // ---- portals ----------------------------------------------------
      if (r.portalCd === 0) {
        const inPortal = this.portals.find((p) => {
          const l = toObjectLocal(p, body.position.x, body.position.y);
          return Math.abs(l.x) < p.w / 2 && Math.abs(l.y) < p.h / 2 + RUNNER_H / 2;
        });
        if (inPortal && hooks.onPortal) {
          hooks.onPortal(r, inPortal);
          if (!this.runners.includes(r)) continue; // transferred away
        }
      }

      // ---- ladder entry -----------------------------------------------
      if (r.grounded && r.ladderCd === 0) {
        const lad = this.ladders.find((l) => {
          const lf = toObjectLocal(l, body.position.x, feetY);
          return (
            Math.abs(lf.x) < Math.max(10, l.w / 2) &&
            lf.y > -l.h / 2 + 20 &&
            lf.y < l.h / 2 + 8
          );
        });
        if (lad) {
          r.climbing = lad;
          Matter.Body.setPosition(body, { x: lad.x + lad.w / 2, y: body.position.y });
          continue;
        }
      }

      // ---- jump pads --------------------------------------------------
      if (r.grounded && r.padCd === 0) {
        const pad = this.pads.find((p) => {
          const l = toObjectLocal(p, body.position.x, feetY);
          return Math.abs(l.x) < p.w / 2 && l.y > -p.h / 2 - 8 && l.y < p.h / 2 + 12;
        });
        if (pad) {
          Matter.Body.setVelocity(body, { x: body.velocity.x, y: -PAD_VY * r.jumpPower });
          r.padCd = 30;
          r.grounded = false;
        }
      }

      // ---- movement behavior + edges ----------------------------------
      if (r.behavior === 'right') r.dir = 1;
      else if (r.behavior === 'left') r.dir = -1;
      const oneway = r.behavior !== 'patrol';

      // Patrol figures turn at closed edges; one-way figures walk through
      // and the group wraps them around to the far end of the loop.
      if (!oneway) {
        if (!this.leftOpen && body.position.x < RUNNER_W && r.dir < 0) r.dir = 1;
        if (!this.rightOpen && body.position.x > this.w - RUNNER_W && r.dir > 0) r.dir = -1;
      }
      Matter.Body.setVelocity(body, { x: r.dir * RUNNER_SPEED, y: body.velocity.y });

      if ((this.leftOpen || oneway) && body.position.x < -EXIT_MARGIN) {
        hooks.onExit?.(r, 'left');
        continue;
      }
      if ((this.rightOpen || oneway) && body.position.x > this.w + EXIT_MARGIN) {
        hooks.onExit?.(r, 'right');
        continue;
      }

      // ---- timed jump (jump every n seconds) --------------------------
      if (r.jumpEvery > 0) {
        r.jumpTimer += dtMs;
        if (r.jumpTimer >= r.jumpEvery * 1000 && r.grounded) {
          Matter.Body.setVelocity(body, { x: body.velocity.x, y: -10.5 * r.jumpPower });
          r.jumpTimer = 0;
          r.grounded = false;
        }
      }

      // ---- obstacle wall / stair hop ----------------------------------
      // Obstacles are solid walls: figures cannot jump over them on their
      // own — clearing one takes a jump pad, ladder or portal. Patrol
      // figures turn around at a wall; one-way figures wait against it.
      if (r.grounded) {
        const wallHits = Matter.Query.ray(
          this.obstacleBodies,
          { x: body.position.x, y: feetY - 12 },
          { x: body.position.x + r.dir * (RUNNER_W / 2 + 8), y: feetY - 12 }
        );
        if (wallHits.length > 0) {
          if (r.behavior === 'patrol') r.dir = -r.dir;
        } else {
          // Stairs ahead at shin height: small hop climbs one step.
          const stairHits = Matter.Query.ray(
            this.stairBodies,
            { x: body.position.x, y: feetY - 6 },
            { x: body.position.x + r.dir * 26, y: feetY - 6 }
          );
          if (stairHits.length > 0) {
            Matter.Body.setVelocity(body, { x: body.velocity.x, y: -STAIR_HOP_VY });
            r.grounded = false;
          }
        }
      }

      if (r.grounded) r.phase += 0.014 * dtMs;
      r.mode = r.grounded ? 'run' : 'jump';

      // Safety: recycle anything that fell out of the world.
      if (body.position.y > this.h + 300 || body.position.x < -400 || body.position.x > this.w + 400) {
        Matter.Body.setPosition(body, { x: this.w / 2, y: this.h - RUNNER_H });
        Matter.Body.setVelocity(body, { x: 0, y: 0 });
        r.climbing = null;
      }
    }

    Matter.Engine.update(this.engine, dtMs);
  }
}
