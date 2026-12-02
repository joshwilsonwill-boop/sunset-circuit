// Entry point: build the game, wire the frame loop, and stage a screenshot scene
// when the page is opened with ?shot=start|race|boost|finish.

import { Game, stageShot } from './game.js';

const game = new Game();
window.__game = game;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

if (shot) {
  stageShot(game, shot);
} else {
  let lastTime = performance.now();
  const loop = (time) => {
    const dt = (time - lastTime) / 1000;
    lastTime = time;
    game.frame(time, dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
