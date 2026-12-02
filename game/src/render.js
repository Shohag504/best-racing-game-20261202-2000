// Renderer: every pixel of Ember Coast — the coast, the circuit, the cars,
// the skid marks, the HUD and the screens. Canvas 2D only, no assets.

import { TRACK, TRACK_LENGTH, ROAD_HALF_WIDTH, WORLD_WIDTH, WORLD_HEIGHT, pointAt, cornerNameAt } from './track.js';
import { CAR_LENGTH, CAR_WIDTH, CAR_DEFS } from './car.js';
import { TOTAL_LAPS, Race } from './race.js';

const VIEW_W = 1280;
const VIEW_H = 800;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = { x: 1400, y: 950, zoom: 0.9 };
    this.skids = document.createElement('canvas');
    this.skids.width = WORLD_WIDTH;
    this.skids.height = WORLD_HEIGHT;
    this.particles = [];
    this.background = this.paintBackground();
    this.trackLayer = this.paintTrack();
  }

  // ---- static layers, painted once -------------------------------------

  paintBackground() {
    const c = document.createElement('canvas');
    c.width = WORLD_WIDTH;
    c.height = WORLD_HEIGHT;
    const g = c.getContext('2d');
    // Grass base with mow stripes.
    g.fillStyle = '#4d8a3f';
    g.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    g.fillStyle = '#46823a';
    for (let y = 0; y < WORLD_HEIGHT; y += 120) g.fillRect(0, y, WORLD_WIDTH, 60);
    // The sea along the west edge, with a sandy shore.
    g.fillStyle = '#e8d8a0';
    g.fillRect(0, 0, 150, WORLD_HEIGHT);
    g.fillStyle = '#2f7fb8';
    g.fillRect(0, 0, 110, WORLD_HEIGHT);
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 3;
    for (let y = 20; y < WORLD_HEIGHT; y += 90) {
      g.beginPath();
      g.moveTo(18, y);
      g.quadraticCurveTo(55, y + 22, 92, y + 8);
      g.stroke();
    }
    // Grass speckle.
    let seed = 12345;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
      g.fillRect(rnd() * WORLD_WIDTH, rnd() * WORLD_HEIGHT, 5, 5);
    }
    // A few pine trees away from the road.
    for (let i = 0; i < 90; i++) {
      const x = 200 + rnd() * (WORLD_WIDTH - 400);
      const y = 120 + rnd() * (WORLD_HEIGHT - 240);
      if (Math.abs(x - 1400) < 60 && Math.abs(y - 950) < 60) continue;
      g.fillStyle = '#2c5d2a';
      g.beginPath();
      g.arc(x, y, 13 + rnd() * 8, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#3a7a35';
      g.beginPath();
      g.arc(x - 3, y - 3, 9 + rnd() * 6, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  paintTrack() {
    const c = document.createElement('canvas');
    c.width = WORLD_WIDTH;
    c.height = WORLD_HEIGHT;
    const g = c.getContext('2d');
    const pts = TRACK.samples;
    const path = () => {
      g.beginPath();
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
      g.closePath();
    };
    // Gravel runoff, then asphalt.
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = '#b09a72';
    g.lineWidth = ROAD_HALF_WIDTH * 2 + 26;
    path(); g.stroke();
    g.strokeStyle = '#3c3f46';
    g.lineWidth = ROAD_HALF_WIDTH * 2;
    path(); g.stroke();
    // Red-white curbs on the corners: short dashes hugging the edge.
    g.lineWidth = 10;
    for (let i = 0; i < pts.length; i += 2) {
      const s = pts[i];
      if (s.curvature < 0.06) continue;
      g.strokeStyle = (Math.floor(i / 14) % 2 === 0) ? '#d8443a' : '#f2ede2';
      g.beginPath();
      g.moveTo(s.x + s.nx * (ROAD_HALF_WIDTH + 4), s.y + s.ny * (ROAD_HALF_WIDTH + 4));
      g.lineTo(s.x + s.nx * (ROAD_HALF_WIDTH + 4) + s.tx * 10, s.y + s.ny * (ROAD_HALF_WIDTH + 4) + s.ty * 10);
      g.stroke();
    }
    // Centre dashes.
    g.strokeStyle = 'rgba(240,238,225,0.75)';
    g.lineWidth = 4;
    g.setLineDash([26, 34]);
    path(); g.stroke();
    g.setLineDash([]);
    // Edge lines.
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 3;
    for (const side of [-1, 1]) {
      g.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const s = pts[i];
        const x = s.x + s.nx * ROAD_HALF_WIDTH * side;
        const y = s.y + s.ny * ROAD_HALF_WIDTH * side;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
      g.stroke();
    }
    // Start/finish: checkered band across the road at distance 0.
    const s0 = pointAt(0);
    g.save();
    g.translate(s0.x, s0.y);
    g.rotate(Math.atan2(s0.ty, s0.tx));
    const sq = 11.5;
    for (let r = -2; r < 2; r++) {
      for (let col = 0; col < 8; col++) {
        g.fillStyle = (r + col) % 2 === 0 ? '#111' : '#fff';
        g.fillRect(col * sq - 46, r * sq, sq, sq);
      }
    }
    g.restore();
    // Corner names painted on the asphalt.
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.font = 'bold 26px sans-serif';
    g.textAlign = 'center';
    for (const frac of [0.06, 0.22, 0.38, 0.55, 0.74, 0.9]) {
      const s = pointAt(frac * TRACK_LENGTH);
      g.save();
      g.translate(s.x, s.y);
      g.rotate(Math.atan2(s.ty, s.tx));
      g.fillText(cornerNameAt(frac * TRACK_LENGTH), 0, -ROAD_HALF_WIDTH - 18);
      g.restore();
    }
    return c;
  }

  // ---- effects ----------------------------------------------------------

  addSkid(x, y, angle, drifting) {
    const g = this.skids.getContext('2d');
    g.strokeStyle = drifting ? 'rgba(20,16,12,0.55)' : 'rgba(20,16,12,0.3)';
    g.lineWidth = 5;
    g.lineCap = 'round';
    const px = Math.cos(angle + Math.PI / 2) * 9;
    const py = Math.sin(angle + Math.PI / 2) * 9;
    g.beginPath();
    g.moveTo(x - px - Math.cos(angle) * 8, y - py - Math.sin(angle) * 8);
    g.lineTo(x - px + Math.cos(angle) * 8, y - py + Math.sin(angle) * 8);
    g.moveTo(x + px - Math.cos(angle) * 8, y + py - Math.sin(angle) * 8);
    g.lineTo(x + px + Math.cos(angle) * 8, y + py + Math.sin(angle) * 8);
    g.stroke();
  }

  addPuff(x, y, color, size) {
    this.particles.push({ x, y, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, life: 0.7, maxLife: 0.7, size, color });
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      p.size += dt * 26;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    // Fade the skid layer very slowly so old marks linger, then vanish.
    const g = this.skids.getContext('2d');
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = 'rgba(0,0,0,0.012)';
    g.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    g.globalCompositeOperation = 'source-over';
  }

  // ---- camera -----------------------------------------------------------

  follow(car, dt) {
    const look = 0.32;
    const tx = car.x + car.vx * look;
    const ty = car.y + car.vy * look;
    const k = Math.min(1, dt * 4);
    this.camera.x += (tx - this.camera.x) * k;
    this.camera.y += (ty - this.camera.y) * k;
    const vw = VIEW_W / this.camera.zoom / 2;
    const vh = VIEW_H / this.camera.zoom / 2;
    this.camera.x = Math.max(vw - 40, Math.min(WORLD_WIDTH - vw + 40, this.camera.x));
    this.camera.y = Math.max(vh - 40, Math.min(WORLD_HEIGHT - vh + 40, this.camera.y));
  }

  // ---- cars -------------------------------------------------------------

  drawCar(g, car, isPlayer) {
    g.save();
    g.translate(car.x, car.y);
    g.rotate(car.angle);
    // Shadow.
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.beginPath();
    g.ellipse(2, 4, CAR_LENGTH / 2 + 2, CAR_WIDTH / 2 + 3, 0, 0, Math.PI * 2);
    g.fill();
    // Wheels.
    g.fillStyle = '#141414';
    const wl = CAR_LENGTH / 2 - 8;
    const ww = CAR_WIDTH / 2 - 2;
    g.fillRect(-wl, -ww - 3, 14, 6);
    g.fillRect(wl - 8, -ww - 3, 14, 6);
    g.fillRect(-wl, ww - 3, 14, 6);
    g.fillRect(wl - 8, ww - 3, 14, 6);
    // Body: a silhouette per body style, so cars read apart at a glance.
    const body = car.def.body;
    g.fillStyle = car.def.color;
    g.strokeStyle = car.def.dark;
    g.lineWidth = 2;
    g.beginPath();
    if (body === 'dart') {
      g.moveTo(CAR_LENGTH / 2, 0);
      g.lineTo(CAR_LENGTH / 2 - 12, -CAR_WIDTH / 2 + 2);
      g.lineTo(-CAR_LENGTH / 2 + 6, -CAR_WIDTH / 2 + 2);
      g.lineTo(-CAR_LENGTH / 2, 0);
      g.lineTo(-CAR_LENGTH / 2 + 6, CAR_WIDTH / 2 - 2);
      g.lineTo(CAR_LENGTH / 2 - 12, CAR_WIDTH / 2 - 2);
    } else if (body === 'coupe') {
      g.moveTo(CAR_LENGTH / 2 - 4, -CAR_WIDTH / 2 + 4);
      g.quadraticCurveTo(CAR_LENGTH / 2, 0, CAR_LENGTH / 2 - 4, CAR_WIDTH / 2 - 4);
      g.lineTo(-CAR_LENGTH / 2 + 8, CAR_WIDTH / 2 - 2);
      g.quadraticCurveTo(-CAR_LENGTH / 2 - 2, 0, -CAR_LENGTH / 2 + 8, -CAR_WIDTH / 2 + 2);
    } else {
      g.roundRect(-CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 2, CAR_LENGTH - 4, CAR_WIDTH - 4, 9);
    }
    g.closePath();
    g.fill();
    g.stroke();
    // Windshield + roof stripe.
    g.fillStyle = 'rgba(20,24,32,0.85)';
    g.beginPath();
    g.roundRect(2, -CAR_WIDTH / 2 + 5, 12, CAR_WIDTH - 10, 4);
    g.fill();
    g.fillStyle = car.def.accent;
    g.fillRect(-CAR_LENGTH / 2 + 8, -2, 8, 4);
    // Number roundel on the roof.
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(-6, 0, 7, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#111';
    g.font = 'bold 10px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(car.position), -6, 0.5);
    g.restore();
    // Player marker: a small chevron above the car.
    if (isPlayer) {
      g.save();
      g.translate(car.x, car.y - 34);
      g.fillStyle = '#ffd23f';
      g.strokeStyle = '#7a5b00';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(0, 8);
      g.lineTo(-8, -4);
      g.lineTo(8, -4);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    }
    // Name tag.
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.font = 'bold 12px sans-serif';
    g.textAlign = 'center';
    const label = car.def.driver;
    const w = g.measureText(label).width + 10;
    g.beginPath();
    g.roundRect(car.x - w / 2, car.y + 26, w, 17, 8);
    g.fill();
    g.fillStyle = '#fff';
    g.fillText(label, car.x, car.y + 38.5);
    g.restore();
  }

  // ---- HUD --------------------------------------------------------------

  drawHud(g, race) {
    const p = race.player;
    g.textBaseline = 'alphabetic';
    // Top-left: lap + position.
    g.fillStyle = 'rgba(10,14,10,0.62)';
    g.beginPath(); g.roundRect(16, 14, 210, 74, 12); g.fill();
    g.fillStyle = '#fff';
    g.font = 'bold 30px sans-serif';
    g.textAlign = 'left';
    g.fillText(`LAP ${Math.min(p.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 30, 46);
    g.font = 'bold 20px sans-serif';
    g.fillStyle = p.position === 1 ? '#ffd23f' : '#fff';
    g.fillText(`P${p.position} / 4`, 30, 74);
    // Top-centre: race time + best lap.
    g.fillStyle = 'rgba(10,14,10,0.62)';
    g.beginPath(); g.roundRect(VIEW_W / 2 - 130, 14, 260, 74, 12); g.fill();
    g.fillStyle = '#fff';
    g.font = 'bold 24px sans-serif';
    g.textAlign = 'center';
    g.fillText(Race.formatTime(race.time), VIEW_W / 2, 44);
    g.font = '16px sans-serif';
    g.fillStyle = '#cfe8c9';
    g.fillText(`BEST ${Race.formatTime(p.bestLap)}`, VIEW_W / 2, 70);
    // Top-right: speed.
    g.fillStyle = 'rgba(10,14,10,0.62)';
    g.beginPath(); g.roundRect(VIEW_W - 226, 14, 210, 74, 12); g.fill();
    g.fillStyle = '#fff';
    g.font = 'bold 34px sans-serif';
    g.textAlign = 'right';
    g.fillText(String(p.speedKmh()), VIEW_W - 66, 52);
    g.font = '16px sans-serif';
    g.fillStyle = '#cfe8c9';
    g.fillText('km/h', VIEW_W - 30, 52);
    g.font = '13px sans-serif';
    g.fillStyle = '#ffd23f';
    g.fillText(p.offRoad ? 'OFF TRACK' : (p.drifting ? 'DRIFT!' : cornerNameAt(p.distanceHint) || ''), VIEW_W - 30, 76);
    // Minimap.
    this.drawMinimap(g, race);
    // Centre message.
    if (race.message && race.time < race.messageUntil) {
      g.font = 'bold 54px sans-serif';
      g.textAlign = 'center';
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.fillText(race.message, VIEW_W / 2 + 3, VIEW_H / 2 - 120 + 3);
      g.fillStyle = '#ffd23f';
      g.fillText(race.message, VIEW_W / 2, VIEW_H / 2 - 120);
    }
    // Countdown lights.
    if (race.mode === 'countdown') {
      const n = race.countdownShown;
      g.textAlign = 'center';
      g.font = 'bold 120px sans-serif';
      g.fillStyle = 'rgba(0,0,0,0.4)';
      g.fillText(String(n), VIEW_W / 2 + 4, VIEW_H / 2 + 4);
      g.fillStyle = n === 3 ? '#e63b2e' : n === 2 ? '#e8912d' : '#37c24a';
      g.fillText(String(n), VIEW_W / 2, VIEW_H / 2);
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.arc(VIEW_W / 2 - 56 + i * 56, VIEW_H / 2 + 70, 16, 0, Math.PI * 2);
        g.fillStyle = i < 4 - n ? '#e63b2e' : 'rgba(255,255,255,0.25)';
        g.fill();
      }
    }
  }

  drawMinimap(g, race) {
    const mw = 210;
    const mh = 140;
    const mx = VIEW_W - mw - 16;
    const my = VIEW_H - mh - 16;
    g.fillStyle = 'rgba(10,14,10,0.62)';
    g.beginPath(); g.roundRect(mx, my, mw, mh, 12); g.fill();
    const sx = mw / WORLD_WIDTH;
    const sy = mh / WORLD_HEIGHT;
    g.save();
    g.translate(mx, my);
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 5;
    g.lineJoin = 'round';
    g.beginPath();
    TRACK.samples.forEach((s, i) => {
      if (i === 0) g.moveTo(s.x * sx, s.y * sy);
      else g.lineTo(s.x * sx, s.y * sy);
    });
    g.closePath();
    g.stroke();
    for (const car of race.cars) {
      g.fillStyle = car.def.color;
      g.strokeStyle = '#fff';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(car.x * sx, car.y * sy, car === race.player ? 6 : 4.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.restore();
  }

  // ---- screens ----------------------------------------------------------

  drawTitle(g, race) {
    g.fillStyle = 'rgba(8,16,10,0.55)';
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    g.textAlign = 'center';
    g.fillStyle = '#ffd23f';
    g.font = 'bold 64px sans-serif';
    g.fillText('EMBER COAST', VIEW_W / 2, 150);
    g.fillStyle = '#fff';
    g.font = 'bold 44px sans-serif';
    g.fillText('GRAND PRIX', VIEW_W / 2, 205);
    g.fillStyle = '#cfe8c9';
    g.font = '20px sans-serif';
    g.fillText('Five laps around the cliff circuit. Brake early, drift the hairpin, own the straight.', VIEW_W / 2, 245);
    // Car select.
    const options = this.carOptions();
    const bw = 300;
    const gap = 24;
    const totalW = options.length * bw + (options.length - 1) * gap;
    let x0 = (VIEW_W - totalW) / 2;
    options.forEach((def, i) => {
      const x = x0 + i * (bw + gap);
      const y = 300;
      const selected = i === race.selectedCar;
      g.fillStyle = selected ? 'rgba(255,210,63,0.92)' : 'rgba(10,14,10,0.72)';
      g.beginPath(); g.roundRect(x, y, bw, 150, 14); g.fill();
      g.fillStyle = selected ? '#1c1c10' : '#fff';
      g.font = 'bold 22px sans-serif';
      g.fillText(def.name, x + bw / 2, y + 36);
      g.font = '15px sans-serif';
      g.fillStyle = selected ? '#3a3413' : '#cfe8c9';
      g.fillText(def.blurb, x + bw / 2, y + 62);
      g.font = 'bold 15px sans-serif';
      g.fillStyle = selected ? '#1c1c10' : '#ffd23f';
      g.fillText(`TOP ${Math.round(def.topSpeed * 0.36)} km/h   GRIP ${def.grip.toFixed(1)}`, x + bw / 2, y + 92);
      // Car swatch.
      g.fillStyle = def.color;
      g.beginPath(); g.roundRect(x + bw / 2 - 46, y + 108, 92, 26, 12); g.fill();
      g.fillStyle = '#fff';
      g.font = 'bold 14px sans-serif';
      g.fillText(selected ? 'SELECTED' : 'PRESS ' + (i + 1), x + bw / 2, y + 126);
    });
    g.fillStyle = '#fff';
    g.font = 'bold 26px sans-serif';
    g.fillText('Press ENTER or click to race', VIEW_W / 2, 520);
    g.font = '17px sans-serif';
    g.fillStyle = '#cfe8c9';
    g.fillText('Steer:  ← →  or  A / D      Accelerate:  ↑  or  W      Brake / reverse:  ↓  or  S      Restart: R      Mute: M', VIEW_W / 2, 556);
    g.fillText('First across the line after 5 laps wins. Mind the grass — it eats speed.', VIEW_W / 2, 584);
  }

  carOptions() {
    // The three cars the player may pick; the fourth always joins as an AI.
    return CAR_DEFS.slice(0, 3);
  }

  drawResults(g, race) {
    g.fillStyle = 'rgba(8,16,10,0.6)';
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    g.textAlign = 'center';
    g.fillStyle = '#ffd23f';
    g.font = 'bold 52px sans-serif';
    g.fillText('RACE COMPLETE', VIEW_W / 2, 130);
    const rows = race.results;
    const pw = 640;
    const px = (VIEW_W - pw) / 2;
    let y = 190;
    g.font = 'bold 20px sans-serif';
    rows.forEach((r) => {
      const isPlayer = r.driver === 'You';
      g.fillStyle = isPlayer ? 'rgba(255,210,63,0.92)' : 'rgba(10,14,10,0.72)';
      g.beginPath(); g.roundRect(px, y, pw, 56, 10); g.fill();
      g.fillStyle = isPlayer ? '#1c1c10' : '#fff';
      g.textAlign = 'left';
      g.fillText(`${r.place}.  ${r.name}  (${r.driver})`, px + 20, y + 35);
      g.textAlign = 'right';
      g.fillText(r.total !== null ? Race.formatTime(r.total) : 'DNF', px + pw - 20, y + 35);
      y += 68;
    });
    g.fillStyle = '#fff';
    g.font = 'bold 24px sans-serif';
    g.textAlign = 'center';
    g.fillText('Press R or click to race again', VIEW_W / 2, y + 30);
  }

  // ---- frame ------------------------------------------------------------

  render(race, dt) {
    const g = this.ctx;
    const cam = this.camera;
    this.updateParticles(dt);
    // World space.
    g.save();
    g.clearRect(0, 0, VIEW_W, VIEW_H);
    g.translate(VIEW_W / 2, VIEW_H / 2);
    g.scale(cam.zoom, cam.zoom);
    g.translate(-cam.x, -cam.y);
    g.drawImage(this.background, 0, 0);
    g.drawImage(this.trackLayer, 0, 0);
    g.drawImage(this.skids, 0, 0);
    // Dust puffs from off-road cars, smoke from drifters.
    for (const car of race.cars) {
      if (car.offRoad && car.speed > 120) this.addPuff(car.x, car.y, 'rgba(200,180,130,0.5)', 10);
      if (car.drifting) this.addPuff(car.x, car.y, 'rgba(230,230,230,0.55)', 8);
    }
    for (const p of this.particles) {
      g.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.6;
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    for (const car of race.cars) this.drawCar(g, car, car === race.player);
    g.restore();

    // Speed lines at very high speed.
    const p = race.player;
    if (p.speed > 430 && race.mode === 'racing') {
      g.strokeStyle = 'rgba(255,255,255,0.25)';
      g.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + p.angle;
        const r0 = 330 + ((i * 37) % 90);
        const x0 = VIEW_W / 2 + Math.cos(a) * r0;
        const y0 = VIEW_H / 2 + Math.sin(a) * r0;
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x0 + Math.cos(a) * 46, y0 + Math.sin(a) * 46);
        g.stroke();
      }
    }

    // Screen space: HUD and overlays.
    if (race.mode === 'title') {
      this.drawTitle(g, race);
    } else {
      this.drawHud(g, race);
      if (race.mode === 'finished') this.drawResults(g, race);
    }
  }
}
