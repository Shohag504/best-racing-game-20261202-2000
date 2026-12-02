// Race: the state machine of a grand prix — title, countdown, laps, finish.
// It owns the clock, the standings, and what the screens say.

import { TRACK_LENGTH, pointAt } from './track.js';
import { Car, CAR_DEFS } from './car.js';
import { AiDriver, resolveCarContact } from './ai.js';

export const TOTAL_LAPS = 5;
export const COUNTDOWN_SECONDS = 3;

export class Race {
  constructor() {
    this.mode = 'title'; // title | countdown | racing | finished
    this.time = 0; // race clock, seconds (runs only while racing)
    this.countdown = COUNTDOWN_SECONDS;
    this.countdownShown = COUNTDOWN_SECONDS;
    this.message = '';
    this.messageUntil = 0;
    this.selectedCar = 0;
    this.cars = [];
    this.drivers = [];
    this.player = null;
    this.results = null;
    this.finishOrder = [];
    this.bestLapOverall = null;
    this.emitSkid = null; // set by main.js: (x, y, angle, drifting) => void
    this.buildGrid(CAR_DEFS[0]);
  }

  /** Place all four cars on the grid behind the start line. */
  buildGrid(playerDef) {
    const start = pointAt(0);
    const angle = Math.atan2(start.ty, start.tx);
    const defs = [playerDef, ...CAR_DEFS.filter((d) => d.id !== playerDef.id)];
    this.cars = defs.map((def, i) => {
      const row = Math.floor(i / 2);
      const col = i % 2;
      const back = 115 + row * 88;
      const side = col === 0 ? -26 : 26;
      const x = start.x - start.tx * back + start.nx * side;
      const y = start.y - start.ty * back + start.ny * side;
      const car = new Car(def, x, y, angle);
      car.distanceHint = TRACK_LENGTH - back;
      car.progress = -back;
      car.lap = 1;
      return car;
    });
    this.player = this.cars[0];
    this.drivers = this.cars.slice(1).map((car, i) => new AiDriver(car, 0.55 + i * 0.12));
    this.time = 0;
    this.countdown = COUNTDOWN_SECONDS;
    this.countdownShown = COUNTDOWN_SECONDS;
    this.results = null;
    this.finishOrder = [];
    this.message = '';
  }

  startRace() {
    this.buildGrid(CAR_DEFS[this.selectedCar]);
    this.mode = 'countdown';
  }

  backToTitle() {
    this.mode = 'title';
    this.buildGrid(CAR_DEFS[this.selectedCar]);
  }

  /** Advance the race by dt seconds. */
  update(dt, playerInput) {
    if (this.mode === 'countdown') {
      this.countdown -= dt;
      this.countdownShown = Math.ceil(this.countdown);
      if (this.countdown <= 0) {
        this.mode = 'racing';
        for (const car of this.cars) car.lapStartTime = 0;
        this.showMessage('GO!', 1.0);
      }
      return;
    }
    if (this.mode !== 'racing') return;

    this.time += dt;
    const now = this.time;

    // Player car.
    const p = this.player;
    p.step(dt, playerInput, this.emitSkid);
    p.updateProgress(TRACK_LENGTH, now);

    // AI cars.
    for (const driver of this.drivers) {
      if (driver.car.finished) continue;
      const input = driver.drive(dt, p.progress);
      driver.car.step(dt, input, this.emitSkid);
      driver.car.updateProgress(TRACK_LENGTH, now);
    }
    resolveCarContact(this.cars);

    // Standings by progress along the track.
    const order = [...this.cars].sort((a, b) => b.progress - a.progress);
    order.forEach((car, i) => { car.position = i + 1; });

    // Final lap callout.
    if (p.lap === TOTAL_LAPS && !p.finalLapCalled) {
      p.finalLapCalled = true;
      this.showMessage('FINAL LAP', 2.2);
    }

    // Finish: player crosses the line after the last lap.
    if (p.lap > TOTAL_LAPS && !p.finished) {
      p.finished = true;
      p.finishTime = now;
      this.finishOrder.push(p);
      this.showMessage('FINISH!', 2.5);
    }
    for (const car of this.cars) {
      if (car !== p && car.lap > TOTAL_LAPS && !car.finished) {
        car.finished = true;
        car.finishTime = now;
        this.finishOrder.push(car);
      }
    }

    // Race over once everyone has finished, or the player finished and the
    // field has had a few seconds to come home.
    const allDone = this.cars.every((c) => c.finished);
    const playerDoneLongAgo = p.finished && now - p.finishTime > 6;
    if (allDone || playerDoneLongAgo) this.endRace();
  }

  endRace() {
    this.mode = 'finished';
    const rows = [...this.cars]
      .map((car) => ({
        name: car.def.name,
        driver: car.def.driver,
        color: car.def.color,
        position: car.position,
        total: car.finished ? car.finishTime : null,
        bestLap: car.bestLap,
        laps: Math.min(car.lap, TOTAL_LAPS),
      }))
      .sort((a, b) => (a.total ?? Infinity) - (b.total ?? Infinity));
    rows.forEach((r, i) => {
      r.place = i + 1;
      const car = this.cars.find((c) => c.def.name === r.name);
      if (car) car.position = i + 1;
    });
    this.results = rows;
  }

  showMessage(text, seconds) {
    this.message = text;
    this.messageUntil = this.time + seconds;
  }

  /** Format seconds as M:SS.mmm. */
  static formatTime(t) {
    if (t === null || t === undefined) return '--:--.---';
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${m}:${s.toFixed(3).padStart(6, '0')}`;
  }
}
