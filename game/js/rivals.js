// The three rival drivers. Each one follows the centreline at its own pace, easing
// off for tight corners and wandering across the road, with a gentle rubber band
// that keeps the field close for a whole race.

import { drawCar } from './car.js';

export const RIVALS = [
  { name: 'Vega', color: '#19b8a6', baseSpeed: 315, skill: 0.98 },
  { name: 'Kofi', color: '#8a5cf6', baseSpeed: 305, skill: 1.0 },
  { name: 'Mara', color: '#f2a007', baseSpeed: 295, skill: 1.02 },
];

const LOOKAHEAD = 130;

export class Rival {
  constructor(track, spec, gridSlot) {
    this.track = track;
    this.name = spec.name;
    this.color = spec.color;
    this.baseSpeed = spec.baseSpeed;
    this.skill = spec.skill;
    this.gridSlot = gridSlot;
    this.reset();
  }

  reset() {
    // Grid slots sit behind the start line, staggered like a real grid.
    const back = 46 + this.gridSlot * 34;
    const start = this.track.pointAt(-back);
    const heading = this.track.headingAt(-back);
    const lateral = (this.gridSlot % 2 === 0 ? -22 : 22);
    this.x = start.x + -Math.sin(heading) * lateral;
    this.y = start.y + Math.cos(heading) * lateral;
    this.angle = heading;
    this.progress = -back;
    this.speed = 0;
    this.wanderPhase = this.gridSlot * 2.1;
    this.finished = false;
    this.finishTime = null;
  }

  /** Advance one step. playerProgress keeps the rubber band honest. dt in seconds. */
  update(dt, time, playerProgress) {
    if (this.finished) return;
    const near = this.track.pointAt(this.progress + 46);
    const bend = Math.abs(angleDiff(this.track.headingAt(this.progress + LOOKAHEAD), this.track.headingAt(this.progress)));
    // Tight corners ahead mean lifting off; long straights mean full throttle.
    let target = this.baseSpeed * this.skill * (1 - Math.min(0.42, bend * 1.15));
    // Rubber band: a rival far ahead eases off, one far behind finds a little more.
    // Kept gentle, so a clean drive still pulls away and wins.
    const gap = this.progress - playerProgress;
    if (gap > 500) target *= 0.95;
    else if (gap < -500) target *= 1.04;
    // Boost pads launch rivals too.
    if (this.track.isBoostIndex(this.track.nearestIndex(this.x, this.y))) target *= 1.25;

    const accel = 260;
    if (this.speed < target) this.speed = Math.min(target, this.speed + accel * dt);
    else this.speed = Math.max(target, this.speed - 340 * dt);

    // Wander across the road so no two rivals trace the same line.
    const wander = Math.sin(time * 0.00045 + this.wanderPhase) * 24;
    const heading = this.track.headingAt(this.progress);
    const tx = near.x + -Math.sin(heading) * wander;
    const ty = near.y + Math.cos(heading) * wander;
    const want = Math.atan2(ty - this.y, tx - this.x);
    let turn = angleDiff(want, this.angle);
    const maxTurn = 3.4 * dt;
    turn = Math.max(-maxTurn, Math.min(maxTurn, turn));
    this.angle += turn;
    this.x += Math.cos(this.angle) * this.speed * dt;
    this.y += Math.sin(this.angle) * this.speed * dt;
    // Progress follows the road under the car, wrapped at the start line, so the
    // position table and the finish detection always agree with where the car is.
    const nearest = this.track.nearestIndex(this.x, this.y);
    const dNow = this.track.distanceOfIndex(nearest);
    const lapBase = Math.floor(this.progress / this.track.length) * this.track.length;
    let candidate = lapBase + dNow;
    if (candidate - this.progress > this.track.length / 2) candidate -= this.track.length;
    if (candidate - this.progress < -this.track.length / 2) candidate += this.track.length;
    if (Math.abs(candidate - this.progress) < 120) this.progress = candidate;
    else this.progress += this.speed * dt;
    // Keep the rival glued to the road even if the steering overshoots a corner.
    const lateral = this.track.lateralOffset(this.x, this.y, nearest);
    if (Math.abs(lateral) > 40) {
      const h = this.track.headingAt(this.track.distanceOfIndex(nearest));
      const nx = -Math.sin(h);
      const ny = Math.cos(h);
      const side = lateral > 0 ? 1 : -1;
      this.x -= nx * side * (Math.abs(lateral) - 40);
      this.y -= ny * side * (Math.abs(lateral) - 40);
    }
  }

  draw(ctx, boosting) {
    drawCar(ctx, this.x, this.y, this.angle, this.color, { boosting, label: this.name.slice(0, 1) });
  }
}

/** Smallest signed angle from a to b, in (-PI, PI]. */
export function angleDiff(b, a) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}
