// Ember Coast Grand Prix: bootstrap, game loop and screenshot staging.
// Opens ?scene=title|countdown|race|finish to stage a state for screenshots;
// with no parameter it is the title screen and the game plays normally.

import { Race, TOTAL_LAPS } from './race.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { SoundEngine } from './audio.js';
import { AiDriver } from './ai.js';
import { TRACK_LENGTH, pointAt } from './track.js';
import { CAR_DEFS } from './car.js';

const canvas = document.getElementById('game');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const sound = new SoundEngine();
const race = new Race();
const params = new URLSearchParams(window.location.search);
const scene = params.get('scene') || 'title';
// Screenshot runs stage one state: hide the page hint so the frame is only the game.
if (params.has('scene')) document.querySelector('.hint')?.remove();
let autopilot = null;
let lastBeep = 3;

// The renderer needs the race's skid hook.
race.emitSkid = (x, y, angle, drifting) => renderer.addSkid(x, y, angle, drifting);

/** Put a car at a distance along the track, on a given lap, facing forward. */
function placeCar(car, distance, lap, lateral = 0, lapAge = 24) {
  const s = pointAt(distance);
  const angle = Math.atan2(s.ty, s.tx);
  car.x = s.x + s.nx * lateral;
  car.y = s.y + s.ny * lateral;
  car.angle = angle;
  car.vx = Math.cos(angle) * 380;
  car.vy = Math.sin(angle) * 380;
  car.speed = 380;
  car.distanceHint = distance;
  car.lap = lap;
  car.progress = (lap - 1) * TRACK_LENGTH + distance;
  car.startedLap = true;
  car.lapStartTime = race.time - lapAge;
  car.bestLap = 61.4;
  car.lapTimes = [62.1];
}

/** Stage a state for a screenshot. All of it is the game's own live state. */
function stageScene() {
  if (scene === 'countdown') {
    race.startRace();
    return;
  }
  if (scene === 'race' || scene === 'finish') {
    const lap = scene === 'race' ? 2 : TOTAL_LAPS;
    // Final lap: the player leads onto the last third, rivals well behind.
    const at = scene === 'race' ? TRACK_LENGTH * 0.38 : TRACK_LENGTH * 0.7;
    race.startRace();
    race.mode = 'racing';
    race.time = lap === 2 ? 96 : 184;
    race.countdown = 0;
    race.cars.forEach((car, i) => {
      const offsets = scene === 'finish' ? [0, -500, -900, -1300] : [0, -260, 100, -520];
      const laterals = [0, -18, 20, -8];
      placeCar(car, (at + offsets[i] + TRACK_LENGTH) % TRACK_LENGTH, lap, laterals[i], scene === 'finish' ? 45 : 24);
      car.finalLapCalled = lap === TOTAL_LAPS;
    });
    if (scene === 'finish') race.showMessage('FINAL LAP', 999);
    race.player.position = scene === 'race' ? 2 : 1;
    autopilot = new AiDriver(race.player, 0.85);
    return;
  }
  // title: park the camera over the whole circuit.
  renderer.camera.x = 1400;
  renderer.camera.y = 950;
  renderer.camera.zoom = 0.42;
}

stageScene();

// Debug handle for automated play-tests: lets a test drive the race.
window.__game = { race, renderer };

function handleTitleKeys() {
  if (input.wasPressed('1')) { race.selectedCar = 0; race.buildGrid(CAR_DEFS[0]); }
  if (input.wasPressed('2')) { race.selectedCar = 1; race.buildGrid(CAR_DEFS[1]); }
  if (input.wasPressed('3')) { race.selectedCar = 2; race.buildGrid(CAR_DEFS[2]); }
  if (input.wasPressed('arrowleft')) {
    race.selectedCar = (race.selectedCar + 2) % 3;
    race.buildGrid(CAR_DEFS[race.selectedCar]);
  }
  if (input.wasPressed('arrowright')) {
    race.selectedCar = (race.selectedCar + 1) % 3;
    race.buildGrid(CAR_DEFS[race.selectedCar]);
  }
  if (input.wasPressed('enter') || input.wasPressed(' ')) {
    sound.unlock();
    race.startRace();
  }
  for (const click of input.takeClicks()) {
    sound.unlock();
    // Clicking a car card selects it; anywhere else starts the race.
    const card = cardAt(click.x, click.y);
    if (card >= 0) {
      race.selectedCar = card;
      race.buildGrid(CAR_DEFS[card]);
    } else {
      race.startRace();
    }
  }
}

function cardAt(x, y) {
  const bw = 300;
  const gap = 24;
  const totalW = 3 * bw + 2 * gap;
  const x0 = (1280 - totalW) / 2;
  if (y < 300 || y > 450) return -1;
  for (let i = 0; i < 3; i++) {
    if (x >= x0 + i * (bw + gap) && x <= x0 + i * (bw + gap) + bw) return i;
  }
  return -1;
}

let last = performance.now();
let finishedFanfare = false;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;

  if (input.wasPressed('m')) sound.toggleMute();

  if (race.mode === 'title') {
    handleTitleKeys();
  } else if (race.mode === 'finished') {
    if (input.wasPressed('r') || input.takeClicks().length > 0) race.backToTitle();
  } else {
    if (input.wasPressed('r')) race.startRace();
    if (input.wasPressed('enter') && race.mode === 'countdown') {
      // Skip the countdown.
      race.mode = 'racing';
      for (const car of race.cars) car.lapStartTime = 0;
    }
    const driving = autopilot ? autopilot.drive(dt, race.player.progress) : input.driving();
    if (scene !== 'countdown') race.update(dt, driving);
    // Countdown beeps.
    if (race.mode === 'countdown' && race.countdownShown !== lastBeep) {
      lastBeep = race.countdownShown;
      sound.countdownTick(false);
    }
    if (race.mode === 'racing' && lastBeep !== 0) {
      lastBeep = 0;
      sound.countdownTick(true);
    }
    if (race.player.finished && !finishedFanfare) {
      finishedFanfare = true;
      sound.finishFanfare();
    }
  }

  if (race.mode === 'title') {
    renderer.camera.x = 1400;
    renderer.camera.y = 950;
    renderer.camera.zoom = 0.42;
  } else {
    renderer.follow(race.player, dt);
    // Speed zoom: the camera pulls back a touch at full speed, so velocity
    // reads in the frame without the cars ever getting small.
    const speedRatio = Math.min(1, race.player.speed / race.player.def.topSpeed);
    const targetZoom = 0.92 - speedRatio * 0.14;
    renderer.camera.zoom += (targetZoom - renderer.camera.zoom) * Math.min(1, dt * 2.5);
  }

  sound.update(race.player.speed, race.player.def.topSpeed, race.player.drifting, race.mode === 'racing');
  renderer.render(race, dt);
  input.endFrame();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
