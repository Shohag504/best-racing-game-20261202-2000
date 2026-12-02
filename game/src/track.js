// Ember Coast Circuit: the track's shape, sampled from a closed Catmull-Rom
// spline through hand-placed control points. Everything about the road — its
// centre line, width, curvature, start line and corner names — lives here.

export const ROAD_HALF_WIDTH = 46;
export const WORLD_WIDTH = 2800;
export const WORLD_HEIGHT = 1900;

// Control points of the circuit, clockwise. The shape is a coastal loop:
// a long start straight, a tight hairpin, an S-section and a fast carousel.
const CONTROL_POINTS = [
  { x: 420, y: 1520 },
  { x: 1000, y: 1580 },
  { x: 1650, y: 1560 },
  { x: 2200, y: 1480 },
  { x: 2480, y: 1280 },
  { x: 2440, y: 940 },
  { x: 2180, y: 760 },
  { x: 1960, y: 900 },
  { x: 1820, y: 640 },
  { x: 1520, y: 460 },
  { x: 1120, y: 480 },
  { x: 880, y: 720 },
  { x: 700, y: 620 },
  { x: 480, y: 880 },
  { x: 360, y: 1220 },
];

const CORNER_NAMES = [
  { at: 0.06, name: 'T1 Harbourside' },
  { at: 0.22, name: 'T2 Cliff Hairpin' },
  { at: 0.38, name: 'T3 Gull S-Bends' },
  { at: 0.55, name: 'T4 Carousel' },
  { at: 0.74, name: 'T5 Lighthouse' },
  { at: 0.9, name: 'T6 Anchor Straight' },
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

function buildSamples() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const raw = [];
  const STEPS = 28;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < STEPS; s++) raw.push(catmullRom(p0, p1, p2, p3, s / STEPS));
  }
  // Resample to near-even spacing so distance along the track is uniform.
  const samples = [];
  let acc = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    const count = Math.max(1, Math.round(seg / 5));
    for (let k = 0; k < count; k++) {
      const t = k / count;
      samples.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, d: acc + seg * t });
    }
    acc += seg;
  }
  const total = acc;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    const c = samples[(i + 2) % samples.length];
    const dx = c.x - a.x;
    const dy = c.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    a.tx = dx / len;
    a.ty = dy / len;
    a.nx = -a.ty;
    a.ny = a.tx;
    // Curvature from the turn of the tangent over the next sample.
    const ddx = b.tx - a.tx;
    const ddy = b.ty - a.ty;
    a.curvature = Math.hypot(ddx, ddy) / 5;
  }
  return { samples, total };
}

export const TRACK = buildSamples();
export const TRACK_LENGTH = TRACK.total;
export const SAMPLE_COUNT = TRACK.samples.length;

/** Point on the centre line at a distance `d` along the track (wraps). */
export function pointAt(d) {
  const dd = ((d % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  const i = Math.floor((dd / TRACK_LENGTH) * SAMPLE_COUNT) % SAMPLE_COUNT;
  return TRACK.samples[i];
}

/** Distance along the track of the sample nearest to (x, y), searching near `hint`. */
export function nearestDistance(x, y, hint = 0) {
  const hintIndex = Math.floor((hint / TRACK_LENGTH) * SAMPLE_COUNT) % SAMPLE_COUNT;
  let best = -1;
  let bestDist = Infinity;
  const WINDOW = 60;
  for (let k = -WINDOW; k <= WINDOW; k++) {
    const i = (hintIndex + k + SAMPLE_COUNT) % SAMPLE_COUNT;
    const s = TRACK.samples[i];
    const dx = s.x - x;
    const dy = s.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDist) {
      bestDist = d2;
      best = i;
    }
  }
  return { distance: TRACK.samples[best].d, lateral: lateralOffset(x, y, best), index: best };
}

/** Signed sideways distance from the centre line at sample `i` (positive = left). */
export function lateralOffset(x, y, i) {
  const s = TRACK.samples[i];
  return (x - s.x) * s.nx + (y - s.y) * s.ny;
}

/** True when (x, y) is on the asphalt. */
export function isOnRoad(x, y, hint = 0) {
  const near = nearestDistance(x, y, hint);
  return Math.abs(near.lateral) <= ROAD_HALF_WIDTH;
}

/** Name of the corner nearest to a distance along the track. */
export function cornerNameAt(d) {
  const frac = ((d % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH / TRACK_LENGTH;
  let name = '';
  for (const c of CORNER_NAMES) if (frac >= c.at) name = c.name;
  return name;
}

/** Start/finish line: distance 0 sits on the start straight. */
export const START_DISTANCE = 0;
