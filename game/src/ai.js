// AiDriver: an opponent that chases the racing line, brakes for corners, and
// keeps the field close with gentle rubber-banding toward the player.

import { TRACK_LENGTH, pointAt, nearestDistance, ROAD_HALF_WIDTH } from './track.js';

export class AiDriver {
  constructor(car, aggression) {
    this.car = car;
    this.aggression = aggression; // 0..1, higher = braver, faster
    this.raceLine = (Math.random() * 2 - 1) * 22;
    this.targetSpeed = 0;
  }

  /** Return {steer, throttle, brake} for this tick. `playerProgress` in px. */
  drive(dt, playerProgress) {
    const car = this.car;
    const near = nearestDistance(car.x, car.y, car.distanceHint);
    car.distanceHint = near.distance;

    // Look ahead: faster cars look further down the road.
    const lookAhead = 110 + car.speed * 0.42;
    const ahead = pointAt(near.distance + lookAhead);
    const aheadFar = pointAt(near.distance + lookAhead * 2.2);

    // Steer toward the look-ahead point, offset onto this car's racing line.
    const tx = ahead.x + ahead.nx * this.raceLine;
    const ty = ahead.y + ahead.ny * this.raceLine;
    const desired = Math.atan2(ty - car.y, tx - car.x);
    let diff = desired - car.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const steer = Math.max(-1, Math.min(1, diff * 2.2));

    // Corner speed: slow for the bend ahead, from its curvature.
    const cornerSpeed = Math.min(
      car.def.topSpeed,
      200 + (1 - Math.min(1, aheadFar.curvature * 14)) * 330,
    );
    let target = cornerSpeed * (0.9 + this.aggression * 0.12);

    // Rubber-band: pull back when far ahead, push when far behind, so the
    // field stays close for a whole race.
    const gap = playerProgress - car.progress;
    if (gap > 500) target *= 1.09;
    else if (gap < -500) target *= 0.91;

    // Ease off the throttle when the nose is pointed away from the road.
    const aligned = Math.abs(diff) < 0.5;
    const brake = car.speed > target + 18 || (!aligned && car.speed > 300);
    return {
      steer,
      throttle: brake ? 0 : 1,
      brake: brake ? 1 : 0,
    };
  }
}

/** Resolve light car-to-car contact: push overlapping cars apart. */
export function resolveCarContact(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 40;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        // Scrub a little speed off both cars in the bump.
        a.vx *= 0.985;
        a.vy *= 0.985;
        b.vx *= 0.985;
        b.vy *= 0.985;
      }
    }
  }
}

export { ROAD_HALF_WIDTH, TRACK_LENGTH };
