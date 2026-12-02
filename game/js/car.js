// The player car: arcade physics on the track, edge collisions, boost pads,
// off-track slowdown, and the procedural top-down car drawing shared by rivals.

import { HALF_WIDTH } from './track.js';

export const CAR_LENGTH = 34;
export const CAR_WIDTH = 18;

const ACCEL = 300;
const BRAKE = 520;
const REVERSE_MAX = 130;
const BASE_MAX_SPEED = 430;
const BOOST_MAX_SPEED = 580;
const BOOST_ACCEL = 620;
const OFFTRACK_MAX_SPEED = 150;
const DRAG = 0.55;
const STEER_RATE = 2.9;

export class PlayerCar {
  constructor(track) {
    this.track = track;
    this.reset();
  }

  reset() {
    const start = this.track.pointAt(-46);
    this.x = start.x;
    this.y = start.y;
    this.angle = this.track.headingAt(-46);
    this.speed = 0;
    this.boostTimer = 0;
    this.offTrack = false;
    this.scraping = false;
    this.topSpeed = 0;
    this.progress = 0;
    this.lapProgress = 0;
    this.nearestIndex = 0;
    this.boosting = false;
  }

  /** Advance one step. input: {up, down, left, right} held keys. dt in seconds. */
  update(input, dt) {
    this.scraping = false;
    this.boosting = false;
    const onPad = this.track.isBoostIndex(this.nearestIndex);
    if (onPad && this.speed > 60) {
      this.boostTimer = 0.55;
      this.boosting = true;
    }
    if (this.boostTimer > 0) this.boostTimer -= dt;

    const maxSpeed = this.offTrack ? OFFTRACK_MAX_SPEED : (this.boostTimer > 0 ? BOOST_MAX_SPEED : BASE_MAX_SPEED);
    if (input.up && this.speed < maxSpeed) {
      const accel = this.boostTimer > 0 ? BOOST_ACCEL : ACCEL;
      this.speed = Math.min(maxSpeed, this.speed + accel * dt);
    }
    if (input.down) {
      if (this.speed > 20) this.speed -= BRAKE * dt;
      else this.speed -= ACCEL * 0.6 * dt;
    }
    if (!input.up && !input.down) this.speed -= this.speed * DRAG * dt * 0.6;
    if (this.speed > maxSpeed) this.speed -= (this.speed - maxSpeed) * Math.min(1, 3.2 * dt);
    if (this.speed < -REVERSE_MAX) this.speed = -REVERSE_MAX;
    if (Math.abs(this.speed) < 4 && !input.up && !input.down) this.speed = 0;

    // Steering bites harder the faster the car goes, and reverses when reversing,
    // but a crawling car can still turn: a floor keeps a wall scrape escapable.
    const steerAuthority = 0.35 + 0.65 * Math.min(1, Math.abs(this.speed) / 150);
    if (input.left) this.angle -= STEER_RATE * steerAuthority * dt * Math.sign(this.speed || 1);
    if (input.right) this.angle += STEER_RATE * steerAuthority * dt * Math.sign(this.speed || 1);

    this.x += Math.cos(this.angle) * this.speed * dt;
    this.y += Math.sin(this.angle) * this.speed * dt;
    if (Math.abs(this.speed) > this.topSpeed) this.topSpeed = Math.abs(this.speed);

    this.followTrack(dt);
  }

  /** Keep the car honest against the road: off-track drag, edge scrape, lap progress. */
  followTrack(dt) {
    const prevIndex = this.nearestIndex;
    this.nearestIndex = this.track.nearestIndex(this.x, this.y);
    const lateral = this.track.lateralOffset(this.x, this.y, this.nearestIndex);
    const distance = Math.abs(lateral);
    this.offTrack = distance > HALF_WIDTH - 8;

    // Lap progress from the distance delta, wrapped at the start line. Clamped to
    // what the car could really cover in one step, so a hairpin jump between two
    // nearby stretches of road can never fake a lap.
    const dNow = this.track.distanceOfIndex(this.nearestIndex);
    const dPrev = this.track.distanceOfIndex(prevIndex);
    let step = dNow - dPrev;
    if (step > this.track.length / 2) step -= this.track.length;
    if (step < -this.track.length / 2) step += this.track.length;
    const maxStep = Math.max(40, Math.abs(this.speed) * dt * 2 + 20);
    step = Math.max(-maxStep, Math.min(maxStep, step));
    this.progress += step;
    this.lapProgress += step;

    // Edge scrape: too far off the road, shove the car back. The wall only kills
    // the part of the speed that points out of the road, and nudges the nose
    // back toward the tarmac, so a scrape costs time without wedging the car.
    const limit = HALF_WIDTH + 16;
    if (distance > limit) {
      const excess = distance - limit;
      const heading = this.track.headingAt(this.track.distanceOfIndex(this.nearestIndex));
      const nx = -Math.sin(heading);
      const ny = Math.cos(heading);
      const side = lateral > 0 ? 1 : -1;
      const ox = nx * side;
      const oy = ny * side;
      this.x -= ox * excess;
      this.y -= oy * excess;
      const outward = Math.cos(this.angle) * ox + Math.sin(this.angle) * oy;
      if (outward > 0) {
        this.speed *= Math.max(0.55, 1 - outward * 0.45);
        let diff = heading - this.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.angle += Math.max(-0.06, Math.min(0.06, diff * 0.2));
        this.scraping = true;
      }
    }
    if (this.offTrack) this.speed -= this.speed * 1.4 * dt;
  }
}

/** Draw one car from above: body, cabin, nose stripe, wheels, headlights. */
export function drawCar(ctx, x, y, angle, color, opts = {}) {
  const { boosting = false, scraping = false, number = 0, label = '' } = opts;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  // Boost flame behind the car.
  if (boosting) {
    ctx.fillStyle = '#ff9a1f';
    ctx.beginPath();
    ctx.moveTo(-CAR_LENGTH / 2 - 4, -6);
    ctx.lineTo(-CAR_LENGTH / 2 - 22, 0);
    ctx.lineTo(-CAR_LENGTH / 2 - 4, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.moveTo(-CAR_LENGTH / 2 - 4, -3);
    ctx.lineTo(-CAR_LENGTH / 2 - 14, 0);
    ctx.lineTo(-CAR_LENGTH / 2 - 4, 3);
    ctx.closePath();
    ctx.fill();
  }
  // Wheels.
  ctx.fillStyle = '#101014';
  const wheelW = 9;
  const wheelH = 5;
  for (const [wx, wy] of [[10, -CAR_WIDTH / 2 - 1], [10, CAR_WIDTH / 2 - 4], [-11, -CAR_WIDTH / 2 - 1], [-11, CAR_WIDTH / 2 - 4]]) {
    ctx.fillRect(wx, wy, wheelW, wheelH);
  }
  // Body with a darker outline.
  ctx.fillStyle = '#1a1a20';
  roundRect(ctx, -CAR_LENGTH / 2 - 1, -CAR_WIDTH / 2 - 1, CAR_LENGTH + 2, CAR_WIDTH + 2, 7);
  ctx.fill();
  ctx.fillStyle = color;
  roundRect(ctx, -CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 6);
  ctx.fill();
  // Nose stripe and cabin.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(2, -3, CAR_LENGTH / 2 - 4, 6);
  ctx.fillStyle = '#20242e';
  roundRect(ctx, -6, -7, 13, 14, 4);
  ctx.fill();
  ctx.fillStyle = '#9fd8ff';
  roundRect(ctx, -3, -6, 7, 12, 3);
  ctx.fill();
  // Headlights.
  ctx.fillStyle = '#fff6c9';
  ctx.fillRect(CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 + 2, 3, 3);
  ctx.fillRect(CAR_LENGTH / 2 - 2, CAR_WIDTH / 2 - 5, 3, 3);
  // Scrape sparks on the edge side.
  if (scraping) {
    ctx.fillStyle = '#ffd23e';
    for (let i = 0; i < 4; i += 1) {
      ctx.fillRect(-CAR_LENGTH / 2 + i * 3, (i % 2 === 0 ? -1 : 1) * (CAR_WIDTH / 2 + 2), 2, 2);
    }
  }
  ctx.restore();
  // Name plate above the car, drawn unrotated so it stays readable.
  if (number > 0 || label) {
    const text = label || String(number);
    ctx.save();
    ctx.translate(x, y - 24);
    ctx.font = 'bold 11px Arial, sans-serif';
    const width = ctx.measureText(text).width + 12;
    ctx.fillStyle = 'rgba(10,8,24,0.75)';
    roundRect(ctx, -width / 2, -9, width, 18, 9);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
