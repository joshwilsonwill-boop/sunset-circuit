// The heads-up display: lap, speed, lap time, best lap and position, plus the
// big centre banner, the title screen and the finish screen. All DOM, so the
// canvas stays a pure drawing surface.

const ORDINALS = ['1st', '2nd', '3rd', '4th'];

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.-';
  const total = Math.max(0, seconds);
  const minutes = Math.floor(total / 60);
  const secs = total - minutes * 60;
  return `${minutes}:${secs < 10 ? '0' : ''}${secs.toFixed(1)}`;
}

/** Speed in km/h from the car's px/s speed. */
export function speedKmh(speed) {
  return Math.round(Math.abs(speed) * 0.55);
}

export class Hud {
  constructor() {
    this.hud = document.getElementById('hud');
    this.lapValue = document.getElementById('lap-value');
    this.speedValue = document.getElementById('speed-value');
    this.timeValue = document.getElementById('time-value');
    this.bestValue = document.getElementById('best-value');
    this.posValue = document.getElementById('pos-value');
    this.muteButton = document.getElementById('mute-button');
    this.banner = document.getElementById('banner');
    this.titleScreen = document.getElementById('title-screen');
    this.finishScreen = document.getElementById('finish-screen');
    this.finishTitle = document.getElementById('finish-title');
    this.finishPlace = document.getElementById('finish-place');
    this.totalTime = document.getElementById('total-time');
    this.finishBest = document.getElementById('finish-best');
    this.finishTop = document.getElementById('finish-top');
    this.status = document.getElementById('status');
    this.bannerTimer = 0;
  }

  showRace() {
    this.hud.classList.remove('hidden');
    this.titleScreen.classList.add('hidden');
    this.finishScreen.classList.add('hidden');
  }

  showTitle() {
    this.hud.classList.add('hidden');
    this.titleScreen.classList.remove('hidden');
    this.finishScreen.classList.add('hidden');
    this.hideBanner();
  }

  showFinish(place, totalSeconds, bestLap, topKmh) {
    this.hud.classList.add('hidden');
    this.titleScreen.classList.add('hidden');
    this.finishScreen.classList.remove('hidden');
    this.hideBanner();
    this.finishTitle.textContent = place === 1 ? 'YOU WIN' : 'RACE COMPLETE';
    this.finishPlace.textContent = place === 1
      ? 'First across the line. The coast road is yours.'
      : `You finished ${ORDINALS[place - 1]} of 4. The coast road will wait for a rematch.`;
    this.totalTime.textContent = formatTime(totalSeconds);
    this.finishBest.textContent = formatTime(bestLap);
    this.finishTop.textContent = `${topKmh} km/h`;
    this.status.textContent = `Race complete. Finished ${ORDINALS[place - 1]}. Total time ${formatTime(totalSeconds)}.`;
  }

  /** Update the live numbers every frame. Cheap text writes only when changed. */
  update(lap, totalLaps, speed, lapTime, bestLap, position) {
    this.setText(this.lapValue, `${Math.min(lap, totalLaps)}/${totalLaps}`);
    this.setText(this.speedValue, String(speedKmh(speed)));
    this.setText(this.timeValue, formatTime(lapTime));
    this.setText(this.bestValue, formatTime(bestLap));
    this.setText(this.posValue, ORDINALS[position - 1] || `${position}th`);
  }

  setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  showBanner(text, seconds = 1.2) {
    this.banner.textContent = text;
    this.banner.classList.remove('hidden');
    this.bannerTimer = seconds;
  }

  hideBanner() {
    this.banner.classList.add('hidden');
    this.bannerTimer = 0;
  }

  /** Tick the banner timer down. dt in seconds. */
  tickBanner(dt) {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.hideBanner();
    }
  }

  setMuted(muted) {
    this.muteButton.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
  }

  announce(text) {
    this.status.textContent = text;
  }
}
