// Sunset Circuit: the race itself. State machine (title, countdown, racing, paused,
// finished), the frame loop, keyboard and mouse input, lap and position logic,
// particles, and the deterministic ?shot= scenes the screenshots are taken from.

import { Track } from './track.js';
import { PlayerCar, drawCar, CAR_LENGTH } from './car.js';
import { Rival, RIVALS } from './rivals.js';
import { SoundEngine } from './audio.js';
import { Hud, speedKmh } from './hud.js';

export const TOTAL_LAPS = 3;
const PLAYER_COLOR = '#e8382a';
const COUNTDOWN_SECONDS = 3.2;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

export class Game {
  constructor() {
    this.track = new Track();
    this.car = new PlayerCar(this.track);
    this.rivals = RIVALS.map((spec, i) => new Rival(this.track, spec, i + 1));
    this.sound = new SoundEngine();
    this.hud = new Hud();
    this.state = 'title';
    this.lap = 1;
    this.raceClock = 0;
    this.lapStart = 0;
    this.lapTime = 0;
    this.bestLap = null;
    this.lapTimes = [];
    this.countdown = 0;
    this.lastCount = 4;
    this.position = 4;
    this.particles = [];
    this.keys = { up: false, down: false, left: false, right: false };
    this.mouse = { held: false, x: 0, y: 0 };
    this.wasBoosting = false;
    this.wasScraping = false;
    this.scrapeCooldown = 0;
    this.lastTime = 0;
    this.shotMode = false;
    this.bindInput();
  }

  bindInput() {
    const keyMap = {
      ArrowUp: 'up', KeyW: 'up',
      ArrowDown: 'down', KeyS: 'down',
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
    };
    window.addEventListener('keydown', (event) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
      const action = keyMap[event.code];
      if (action) this.keys[action] = true;
      if (event.code === 'Enter' || event.code === 'Space') this.primaryAction();
      if (event.code === 'KeyR') this.restart();
      if (event.code === 'KeyM') this.toggleMute();
      if (event.code === 'KeyP') this.togglePause();
    });
    window.addEventListener('keyup', (event) => {
      const action = keyMap[event.code];
      if (action) this.keys[action] = false;
    });
    canvas.addEventListener('pointerdown', (event) => {
      this.sound.ensure();
      this.sound.resume();
      this.mouse.held = true;
      this.updateMouse(event);
    });
    window.addEventListener('pointerup', () => { this.mouse.held = false; });
    window.addEventListener('pointermove', (event) => {
      if (this.mouse.held) this.updateMouse(event);
    });
    document.getElementById('start-button').addEventListener('click', () => this.startRace());
    document.getElementById('restart-button').addEventListener('click', () => this.restart());
    document.getElementById('mute-button').addEventListener('click', () => this.toggleMute());
  }

  updateMouse(event) {
    const rect = canvas.getBoundingClientRect();
    this.mouse.x = (event.clientX - rect.left) * (canvas.width / rect.width);
    this.mouse.y = (event.clientY - rect.top) * (canvas.height / rect.height);
  }

  primaryAction() {
    this.sound.ensure();
    this.sound.resume();
    if (this.state === 'title') this.startRace();
    else if (this.state === 'finished') this.restart();
  }

  toggleMute() {
    this.sound.ensure();
    this.sound.setMuted(!this.sound.muted);
    this.hud.setMuted(this.sound.muted);
  }

  togglePause() {
    if (this.state === 'racing') {
      this.state = 'paused';
      this.hud.showBanner('PAUSED', 999);
      this.hud.announce('Paused. Press P to resume.');
    } else if (this.state === 'paused') {
      this.state = 'racing';
      this.hud.hideBanner();
    }
  }

  startRace() {
    this.sound.ensure();
    this.sound.resume();
    this.car.reset();
    for (const rival of this.rivals) rival.reset();
    this.lap = 1;
    this.raceClock = 0;
    this.lapStart = 0;
    this.lapTime = 0;
    this.bestLap = null;
    this.lapTimes = [];
    this.particles = [];
    this.position = 4;
    this.countdown = COUNTDOWN_SECONDS;
    this.lastCount = 4;
    this.state = 'countdown';
    this.hud.showRace();
    this.hud.update(this.lap, TOTAL_LAPS, 0, 0, null, 4);
    this.hud.announce('Race starting. Three laps of Sunset Circuit.');
  }

  restart() {
    this.hud.showTitle();
    this.state = 'title';
    this.car.reset();
    for (const rival of this.rivals) rival.reset();
    this.particles = [];
    this.render(0);
  }

  /** One frame. dt in seconds, time in milliseconds since page load. */
  frame(time, dt) {
    const clamped = Math.min(dt, 0.05);
    if (this.state === 'countdown') this.updateCountdown(clamped);
    else if (this.state === 'racing') this.updateRace(clamped, time);
    this.hud.tickBanner(clamped);
    this.updateParticles(clamped);
    this.render(time);
    this.sound.setEngine(this.car.speed, this.keys.up || this.mouse.held, this.state === 'racing');
  }

  updateCountdown(dt) {
    this.countdown -= dt;
    const count = Math.ceil(this.countdown);
    if (count !== this.lastCount && count >= 1) {
      this.lastCount = count;
      this.hud.showBanner(String(count), 0.9);
      this.sound.countdownBeep(false);
    }
    if (this.countdown <= 0) {
      this.state = 'racing';
      this.hud.showBanner('GO', 0.9);
      this.sound.countdownBeep(true);
      this.hud.announce('Go. Lap 1 of 3.');
    }
  }

  updateRace(dt, time) {
    this.raceClock += dt;
    this.lapTime = this.raceClock - this.lapStart;
    this.scrapeCooldown = Math.max(0, this.scrapeCooldown - dt);

    const input = this.mouseInput();
    this.car.update(input, dt);
    for (const rival of this.rivals) rival.update(dt, time, this.playerRaceProgress());
    this.resolveCarCollisions();
    this.spawnDrivingParticles(dt);

    if (this.car.boosting && !this.wasBoosting) this.sound.boost();
    if (this.car.scraping && !this.wasScraping && this.scrapeCooldown <= 0) {
      this.sound.scrape();
      this.scrapeCooldown = 0.35;
    }
    this.wasBoosting = this.car.boosting;
    this.wasScraping = this.car.scraping;

    // Lap completion: a full loop of progress past the start line.
    if (this.car.lapProgress >= this.track.length) {
      this.car.lapProgress -= this.track.length;
      const finishedLap = this.lapTime;
      this.lapTimes.push(finishedLap);
      if (this.bestLap === null || finishedLap < this.bestLap) this.bestLap = finishedLap;
      if (this.lap >= TOTAL_LAPS) {
        this.finishRace();
        return;
      }
      this.lap += 1;
      this.lapStart = this.raceClock;
      this.hud.showBanner(`LAP ${this.lap}`, 1.1);
      this.hud.announce(`Lap ${this.lap} of ${TOTAL_LAPS}.`);
    }
    // Rivals cross the line too, for the position table and the finish order.
    for (const rival of this.rivals) {
      if (!rival.finished && rival.progress >= TOTAL_LAPS * this.track.length) {
        rival.finished = true;
        rival.finishTime = this.raceClock;
      }
    }
    this.position = this.computePosition();
    this.hud.update(this.lap, TOTAL_LAPS, this.car.speed, this.lapTime, this.bestLap, this.position);
  }

  /** Player progress on the same scale as the rivals: distance around the loop. */
  playerRaceProgress() {
    return (this.lap - 1) * this.track.length + this.car.lapProgress;
  }

  computePosition() {
    const mine = this.playerRaceProgress();
    let place = 1;
    for (const rival of this.rivals) {
      if (rival.progress > mine) place += 1;
    }
    return place;
  }

  /** Mouse steering: hold the button and the car chases the pointer. */
  mouseInput() {
    const input = { ...this.keys };
    if (this.mouse.held && this.state === 'racing') {
      const dx = this.mouse.x - this.car.x;
      const dy = this.mouse.y - this.car.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 24) {
        const want = Math.atan2(dy, dx);
        let diff = want - this.car.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (diff < -0.12) input.left = true;
        if (diff > 0.12) input.right = true;
        input.up = true;
      }
    }
    return input;
  }

  resolveCarCollisions() {
    for (const rival of this.rivals) {
      if (rival.finished) continue;
      const dx = this.car.x - rival.x;
      const dy = this.car.y - rival.y;
      const dist = Math.hypot(dx, dy);
      const minDist = CAR_LENGTH * 0.95;
      if (dist > 0.01 && dist < minDist) {
        const push = (minDist - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        this.car.x += nx * push;
        this.car.y += ny * push;
        rival.x -= nx * push * 0.6;
        rival.y -= ny * push * 0.6;
        this.car.speed *= 0.96;
      }
    }
  }

  spawnDrivingParticles(dt) {
    if (this.car.offTrack && Math.abs(this.car.speed) > 60) {
      this.particles.push({
        kind: 'dust', x: this.car.x - Math.cos(this.car.angle) * 16, y: this.car.y - Math.sin(this.car.angle) * 16,
        vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, life: 0.6, max: 0.6, size: 5 + Math.random() * 5,
      });
    }
    if (this.car.boosting) {
      for (let i = 0; i < 2; i += 1) {
        this.particles.push({
          kind: 'speed', x: this.car.x + (Math.random() - 0.5) * 60, y: this.car.y + (Math.random() - 0.5) * 60,
          vx: -Math.cos(this.car.angle) * 260, vy: -Math.sin(this.car.angle) * 260, life: 0.25, max: 0.25, size: 2,
        });
      }
    }
  }

  spawnConfetti() {
    const colors = ['#ff5a3c', '#ffd23e', '#19b8a6', '#8a5cf6', '#ffffff'];
    for (let i = 0; i < 160; i += 1) {
      this.particles.push({
        kind: 'confetti', x: 100 + Math.random() * 1080, y: -20 - Math.random() * 200,
        vx: (Math.random() - 0.5) * 60, vy: 60 + Math.random() * 120, life: 4 + Math.random() * 2, max: 6,
        size: 4 + Math.random() * 5, color: colors[i % colors.length], spin: Math.random() * Math.PI,
      });
    }
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'confetti') p.spin += dt * 4;
    }
    this.particles = this.particles.filter((p) => p.life > 0 && p.y < 760);
  }

  finishRace() {
    this.state = 'finished';
    const total = this.raceClock;
    let place = 1;
    for (const rival of this.rivals) {
      if (rival.finished && rival.finishTime !== null && rival.finishTime < total) place += 1;
    }
    this.position = place;
    this.sound.finishChime();
    this.sound.setEngine(0, false, false);
    this.spawnConfetti();
    this.hud.showFinish(place, total, this.bestLap, speedKmh(this.car.topSpeed));
    this.hud.announce(`Race complete. Finished ${place} of 4 in ${total.toFixed(1)} seconds.`);
  }

  render(time) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    this.track.draw(ctx, time);
    this.drawParticles(ctx);
    // Rivals behind the player so the red car always reads first.
    const order = [...this.rivals].sort((a, b) => a.y - b.y);
    for (const rival of order) {
      rival.draw(ctx, this.track.isBoostIndex(this.track.nearestIndex(rival.x, rival.y)));
    }
    drawCar(ctx, this.car.x, this.car.y, this.car.angle, PLAYER_COLOR, {
      boosting: this.car.boosting, scraping: this.car.scraping, label: 'YOU',
    });
    if (this.state === 'title') this.drawTitleBackdrop(ctx, time);
    if (this.state === 'paused') {
      ctx.fillStyle = 'rgba(10,8,24,0.45)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  drawParticles(ctx) {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.max);
      if (p.kind === 'dust') {
        ctx.fillStyle = `rgba(190,175,140,${alpha * 0.7})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + (1 - alpha)), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'speed') {
        ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + p.vx * 0.05, p.y + p.vy * 0.05);
        ctx.stroke();
      } else if (p.kind === 'confetti') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spin);
        ctx.globalAlpha = Math.min(1, alpha * 1.5);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
    }
  }

  drawTitleBackdrop(ctx, time) {
    // A slow sunset wash behind the title overlay, so the title shot has life.
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.0008);
    const g = ctx.createLinearGradient(0, 0, 0, 720);
    g.addColorStop(0, `rgba(255,122,26,${0.10 + pulse * 0.05})`);
    g.addColorStop(1, 'rgba(20,16,33,0.12)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1280, 720);
  }

  /** Snapshot for playtests and debugging, exposed as window.__game. */
  snapshot() {
    return {
      state: this.state,
      lap: this.lap,
      lapTime: this.lapTime,
      bestLap: this.bestLap,
      raceClock: this.raceClock,
      position: this.position,
      speed: this.car.speed,
      speedKmh: speedKmh(this.car.speed),
      x: Math.round(this.car.x),
      y: Math.round(this.car.y),
      offTrack: this.car.offTrack,
      boosting: this.car.boosting,
      rivals: this.rivals.map((r) => ({ name: r.name, progress: Math.round(r.progress), finished: r.finished })),
    };
  }
}

// ---- screenshot staging -------------------------------------------------

function placeCarOnTrack(game, distance, speed, lap, lapProgress) {
  const point = game.track.pointAt(distance);
  game.car.x = point.x;
  game.car.y = point.y;
  game.car.angle = game.track.headingAt(distance);
  game.car.speed = speed;
  game.car.lapProgress = lapProgress;
  game.car.progress = (lap - 1) * game.track.length + lapProgress;
  game.car.nearestIndex = game.track.nearestIndex(point.x, point.y);
  game.car.topSpeed = Math.max(game.car.topSpeed, Math.abs(speed));
}

function placeRival(game, rival, distance, speed) {
  const point = game.track.pointAt(distance);
  const heading = game.track.headingAt(distance);
  const lateral = rival.gridSlot % 2 === 0 ? -24 : 24;
  rival.x = point.x + -Math.sin(heading) * lateral;
  rival.y = point.y + Math.cos(heading) * lateral;
  rival.angle = heading;
  rival.progress = distance;
  rival.speed = speed;
}

/** Stage one deterministic scene, paint it synchronously, flag it ready. */
export function stageShot(game, name) {
  game.shotMode = true;
  const L = game.track.length;
  if (name === 'start') {
    game.state = 'title';
    game.car.reset();
    for (const rival of game.rivals) rival.reset();
    game.hud.showTitle();
  } else if (name === 'race') {
    // Lap 2, on the long bottom straight just past the start line, at speed,
    // with the field around the car and the HUD live.
    game.state = 'racing';
    game.lap = 2;
    game.raceClock = 24.2;
    game.lapStart = 15.8;
    game.lapTime = 8.4;
    game.bestLap = 12.5;
    game.lapTimes = [15.8];
    const dist = 0.06 * L;
    placeCarOnTrack(game, dist, 372, 2, 0.06 * L);
    placeRival(game, game.rivals[0], L + dist + 130, 348);
    placeRival(game, game.rivals[1], L + dist - 60, 350);
    placeRival(game, game.rivals[2], L + dist - 210, 330);
    game.position = 2;
    game.hud.showRace();
    game.hud.update(2, TOTAL_LAPS, 372, 8.4, 12.5, 2);
  } else if (name === 'boost') {
    // Mid boost pad on the back straight, flame out, speed lines in the air.
    game.state = 'racing';
    game.lap = 2;
    game.raceClock = 28.0;
    game.lapStart = 15.8;
    game.lapTime = 12.2;
    game.bestLap = 12.5;
    const dist = 0.36 * L;
    placeCarOnTrack(game, dist, 540, 2, 0.36 * L);
    game.car.boosting = true;
    game.car.boostTimer = 0.5;
    placeRival(game, game.rivals[0], L + dist + 90, 340);
    placeRival(game, game.rivals[1], L + dist - 140, 335);
    placeRival(game, game.rivals[2], L + dist - 320, 320);
    game.position = 1;
    for (let i = 0; i < 14; i += 1) {
      game.particles.push({
        kind: 'speed', x: game.car.x + (Math.random() - 0.5) * 120, y: game.car.y + (Math.random() - 0.5) * 90,
        vx: -Math.cos(game.car.angle) * 260, vy: -Math.sin(game.car.angle) * 260, life: 0.25, max: 0.25, size: 2,
      });
    }
    game.hud.showRace();
    game.hud.update(2, TOTAL_LAPS, 540, 12.2, 12.5, 1);
  } else if (name === 'finish') {
    // The win screen: first place, total time, confetti falling.
    game.state = 'finished';
    game.lap = 3;
    game.raceClock = 42.8;
    game.lapTime = 13.2;
    game.bestLap = 12.5;
    game.lapTimes = [15.8, 12.5, 13.2];
    game.car.topSpeed = 525;
    placeCarOnTrack(game, 40, 0, 3, 40);
    game.car.speed = 0;
    game.position = 1;
    game.spawnConfetti();
    // Let the confetti fall into frame before the paint, so the win shot shows it.
    for (let i = 0; i < 3; i += 1) game.updateParticles(0.5);
    game.hud.showFinish(1, 42.8, 12.5, speedKmh(525));
  } else {
    game.state = 'title';
    game.hud.showTitle();
  }
  // Paint twice so every canvas state settles, then flag the capture.
  game.render(1000);
  game.render(1000);
  window.__shotReady = true;
}
