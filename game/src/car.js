// Cars: their stats, their physics, and how they slide.
// Three original machines that play differently: a grippy all-rounder, a
// fast but tail-happy sprinter, and a steady heavyweight.

import { TRACK_LENGTH, nearestDistance, ROAD_HALF_WIDTH } from './track.js';

export const CAR_DEFS = [
  {
    id: 'comet',
    name: 'Vermilion Comet',
    driver: 'You',
    color: '#e63b2e',
    dark: '#8f1d14',
    accent: '#ffd23f',
    topSpeed: 540,
    accel: 330,
    grip: 8.5,
    turn: 2.7,
    body: 'dart',
    blurb: 'Balanced — quick everywhere.',
  },
  {
    id: 'heron',
    name: 'Teal Heron',
    driver: 'Mara Voss',
    color: '#12a5a0',
    dark: '#0b5f5c',
    accent: '#e8f6f5',
    topSpeed: 575,
    accel: 300,
    grip: 6.8,
    turn: 2.9,
    body: 'coupe',
    blurb: 'Fastest on the straights.',
  },
  {
    id: 'badger',
    name: 'Amber Badger',
    driver: 'Otto Kett',
    color: '#e8912d',
    dark: '#8a5410',
    accent: '#2b2118',
    topSpeed: 505,
    accel: 380,
    grip: 10.0,
    turn: 2.4,
    body: 'hatch',
    blurb: 'Grips hard, launches hard.',
  },
  {
    id: 'wren',
    name: 'Violet Wren',
    driver: 'Ines Wren',
    color: '#7a5af8',
    dark: '#3d2a8f',
    accent: '#ffe66d',
    topSpeed: 555,
    accel: 315,
    grip: 7.6,
    turn: 2.8,
    body: 'dart',
    blurb: 'A late braker — brave in, tidy out.',
  },
];

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

export class Car {
  constructor(def, x, y, angle) {
    this.def = def;
    this.x = x;
    this.y = y;
    this.angle = angle; // heading, radians
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    this.steer = 0; // -1..1, smoothed
    this.throttle = 0;
    this.brake = 0;
    this.drifting = false;
    this.offRoad = false;
    this.skidAmount = 0;
    this.progress = 0; // distance along track incl. laps
    this.lap = 1;
    this.lapStartTime = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.finished = false;
    this.finishTime = null;
    this.position = 1;
    this.startedLap = false;
    this.finalLapCalled = false;
    this.raceLine = 0; // preferred lateral offset for AI
    this.distanceHint = 0;
  }

  speedKmh() {
    return Math.round(this.speed * 0.36);
  }

  /** One physics step. `dt` in seconds. `input` is {steer, throttle, brake}. */
  step(dt, input, emitSkid) {
    const def = this.def;
    // Smooth the steering toward the target so the car feels weighty.
    const steerTarget = Math.max(-1, Math.min(1, input.steer || 0));
    this.steer += (steerTarget - this.steer) * Math.min(1, dt * 10);

    const speedFactor = Math.min(1, this.speed / 160);
    const turnRate = def.turn * speedFactor * (this.speed < 4 ? 0 : 1) * (1 - Math.min(0.45, this.speed / def.topSpeed * 0.45));
    this.angle += this.steer * turnRate * dt * (this.speed >= 0 ? 1 : -1);

    const fx = Math.cos(this.angle);
    const fy = Math.sin(this.angle);
    const forwardSpeed = this.vx * fx + this.vy * fy;

    // Longitudinal forces.
    let accel = 0;
    if (input.throttle) accel += def.accel * (1 - Math.max(0, forwardSpeed) / def.topSpeed);
    if (input.brake) {
      accel -= forwardSpeed > 12 ? 760 : 420; // brake, or reverse when slow
      if (forwardSpeed < -170) accel = 0;
    }
    // Rolling drag + air drag.
    accel -= forwardSpeed * 0.12 + Math.sign(forwardSpeed) * forwardSpeed * forwardSpeed * 0.00045;
    this.vx += fx * accel * dt;
    this.vy += fy * accel * dt;

    // Lateral grip: pull velocity toward the heading. Hard steering at speed
    // overcomes the grip and the car drifts.
    const rx = -fy;
    const ry = fx;
    const lateralSpeed = this.vx * rx + this.vy * ry;
    const hardTurn = Math.abs(this.steer) > 0.75 && this.speed > 260;
    const grip = hardTurn ? def.grip * 0.32 : def.grip;
    const gripImpulse = lateralSpeed * Math.min(1, grip * dt);
    this.vx -= rx * gripImpulse;
    this.vy -= ry * gripImpulse;
    this.drifting = hardTurn && Math.abs(lateralSpeed) > 60;

    // Off the asphalt: heavy drag, dust, and a speed ceiling.
    const near = nearestDistance(this.x, this.y, this.distanceHint);
    this.distanceHint = near.distance;
    this.offRoad = Math.abs(near.lateral) > ROAD_HALF_WIDTH;
    if (this.offRoad) {
      const drag = Math.min(1, dt * 1.6);
      this.vx *= 1 - drag;
      this.vy *= 1 - drag;
      if (this.speed > 200) {
        const s = 200 / this.speed;
        this.vx *= s;
        this.vy *= s;
      }
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.speed = Math.hypot(this.vx, this.vy);

    // Skid marks + smoke while sliding or spinning the wheels off-road.
    this.skidAmount = this.drifting ? 1 : Math.max(0, this.skidAmount - dt * 3);
    if (emitSkid && (this.drifting || (this.offRoad && this.speed > 120))) {
      emitSkid(this.x - fx * 16, this.y - fy * 16, this.angle, this.drifting);
    }
  }

  /** Advance lap/progress bookkeeping from the car's position. */
  updateProgress(trackLength, now) {
    const near = nearestDistance(this.x, this.y, this.distanceHint);
    this.distanceHint = near.distance;
    const prev = this.progress % trackLength;
    let d = near.distance;
    // Detect the wrap: crossing the line forward or being lapped backwards.
    if (prev > trackLength * 0.75 && d < trackLength * 0.25) {
      if (!this.startedLap) {
        // First crossing is the race start: start the clock, no lap counted.
        this.startedLap = true;
        this.lapStartTime = now;
      } else {
        this.lap += 1;
        const lapTime = now - this.lapStartTime;
        this.lapTimes.push(lapTime);
        if (this.bestLap === null || lapTime < this.bestLap) this.bestLap = lapTime;
        this.lapStartTime = now;
      }
    } else if (prev < trackLength * 0.25 && d > trackLength * 0.75) {
      this.lap = Math.max(1, this.lap - 1);
    }
    this.progress = (this.lap - 1) * trackLength + d;
  }
}
