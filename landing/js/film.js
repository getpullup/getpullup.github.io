// The film: five scenes on one canvas, picked and cross-faded from the scroll position.
// Scroll units: 1 unit = one viewport height of scrolling.
import { Camera, lerp, clamp, smooth, easeInOut, easeOut, range, makeCanvas, fitCanvas, rgba, sprite, hull, pathPoly, TAU } from './math.js';
import { P } from './palette.js';
import { drawGym, drawRackFront, drawBar, neonBeam, neonCenter, Dust, NEON, BAR_Y, ellipseOnFloor, beam, segment } from './gym.js';
import { pose, Athlete } from './athlete.js';
import { ChalkScene } from './chalk.js';

export const SCENES = [
  { key: 'neon', start: 0, end: 1.75 },
  { key: 'chalk', start: 1.4, end: 3.75 },
  { key: 'pull', start: 3.4, end: 6.15 },
  { key: 'orbit', start: 5.8, end: 8.15 },
  { key: 'showroom', start: 7.8, end: 10.6 },
];
export const TOTAL = 10.6;

// Neon ignition on page load: a few blinks, then steady.
const BLINKS = [[0.0, 0.05, 0.7], [0.12, 0.16, 0.35], [0.3, 0.33, 0.9], [0.38, 0.4, 0.5], [0.52, 1e9, 1]];
export function ignition(t) {
  let v = 0;
  for (const [a, b, level] of BLINKS) if (t >= a && t < b) v = level;
  return v * (t >= 0.52 ? smooth(range(t, 0.52, 0.75)) * 0.35 + 0.65 : 1);
}

export class Film {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.X = makeCanvas();
    this.G = makeCanvas();
    this.Gb = makeCanvas();
    this.Bg = makeCanvas();
    this.cam = new Camera();
    this.athlete = new Athlete();
    this.chalkScene = new ChalkScene();
    this.dust = new Dust(380, 7, [-2.4, 2.4], [0.2, 3.4], [-2.2, 1.4]);
    this.spotDust = new Dust(220, 11, [-1.4, 1.4], [0.1, 4.2], [-1.0, 1.4]);
    this.ignite = 1;
    this.dpr = 1;
  }

  resize(w, h, dpr) {
    this.dpr = dpr;
    this.W = Math.round(w * dpr);
    this.H = Math.round(h * dpr);
    fitCanvas(this.canvas, this.W, this.H);
    fitCanvas(this.X, this.W, this.H);
    fitCanvas(this.G, this.W / 4, this.H / 4);
    fitCanvas(this.Gb, this.W / 16, this.H / 16);
    fitCanvas(this.Bg, this.W / 7, this.H / 7);
    this.cam.resize(this.W, this.H);
    this.athlete.resize(this.W, this.H);
  }

  get portrait() {
    return this.H > this.W * 1.05;
  }

  glowCtx() {
    const g = this.G.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, this.G.width, this.G.height);
    g.setTransform(this.G.width / this.W, 0, 0, this.G.height / this.H, 0, 0);
    g.globalCompositeOperation = 'lighter';
    return g;
  }

  flushGlow(ctx, strength = 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = strength;
    ctx.drawImage(this.G, 0, 0, this.W, this.H);
    const b = this.Gb.getContext('2d');
    b.clearRect(0, 0, this.Gb.width, this.Gb.height);
    b.drawImage(this.G, 0, 0, this.Gb.width, this.Gb.height);
    ctx.globalAlpha = 0.7 * strength;
    ctx.drawImage(this.Gb, 0, 0, this.W, this.H);
    ctx.restore();
  }

  // u: scroll position in units (0..TOTAL). time: seconds.
  render(u, time) {
    const ctx = this.ctx;
    const live = SCENES.filter((s) => u >= s.start && u <= s.end);
    if (!live.length) live.push(u < 0 ? SCENES[0] : SCENES[SCENES.length - 1]);
    const a = live[0];
    this.scene(ctx, a, u, time);
    if (live.length > 1) {
      const b = live[1];
      const w = smooth(range(u, b.start, a.end));
      const x = this.X.getContext('2d');
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalCompositeOperation = 'source-over';
      x.globalAlpha = 1;
      this.scene(x, b, u, time);
      ctx.save();
      ctx.globalAlpha = w;
      ctx.drawImage(this.X, 0, 0);
      ctx.restore();
    }
  }

  scene(ctx, s, u, time) {
    const t = clamp((u - s.start) / (s.end - s.start));
    ctx.save();
    this[s.key](ctx, t, time);
    ctx.restore();
  }

  // 1. Empty gym at night, one neon above the bar.
  neon(ctx, t, time) {
    const pt = this.portrait;
    const k = easeInOut(t);
    const pos = pt ? [lerp(0.7, 0.35, k), lerp(1.45, 1.6, k), lerp(9.4, 6.6, k)] : [lerp(1.5, 0.6, k), lerp(1.45, 1.6, k), lerp(8.6, 5.6, k)];
    this.cam.look(pos, [0, pt ? 2.9 : 1.85, -0.6], pt ? 60 : 38);
    const n = this.ignite;
    const g = this.glowCtx();
    drawGym(ctx, g, this.cam, { neon: n, time });
    this.flushGlow(ctx);
    this.dust.draw(ctx, this.cam, time, neonBeam, n * 1.1, P.emberCore, 6);
  }

  // 2. Chalk close-up.
  chalk(ctx, t, time) {
    const g = this.glowCtx();
    this.chalkScene.draw(ctx, g, this.W, this.H, t, time, () => {
      this.flushGlow(ctx, 0.9);
      return this.glowCtx();
    });
    this.flushGlow(ctx, 0.9);
  }

  pullPose(t) {
    return pose({
      reach: range(t, 0.06, 0.24),
      settle: range(t, 0.2, 0.3),
      pull: range(t, 0.3, 0.84),
    });
  }

  // 3. The pull-up, seen from behind, under the neon.
  pull(ctx, t, time) {
    const pt = this.portrait;
    const J = this.pullPose(t);
    const k = smooth(t);
    const pos = pt ? [lerp(0.3, 0.18, k), lerp(1.0, 1.2, k), lerp(6.0, 5.4, k)] : [lerp(-1.05, -0.8, k), lerp(0.95, 1.2, k), lerp(4.9, 4.3, k)];
    const ty = lerp(1.8, 2.02, smooth(range(t, 0.1, 0.9)));
    const target = pt ? [0, ty + 0.5, -0.1] : [-0.78, ty, -0.1];
    this.cam.look(pos, target, pt ? 60 : 42);
    const g = this.glowCtx();
    drawGym(ctx, g, this.cam, { neon: 1, time, equipment: true });
    this.flushGlow(ctx, 0.72);
    // The chalk cloud of the previous scene gathers into the athlete as this one fades in.
    const form = smooth(range(t, 0.015, 0.17));
    this.athlete.draw(ctx, this.cam, J, [0, NEON.y, NEON.z], 1, { time, form });
    this.dust.draw(ctx, this.cam, time, neonBeam, 0.9, P.emberCore, 3);
  }

  // 4. Orbit around the athlete at the top of the pull-up, the gym blurred behind.
  orbit(ctx, t, time) {
    const pt = this.portrait;
    const J = pose({ reach: 1, settle: 1, pull: 1, breathe: Math.sin(time * 1.6) * 0.012 - 0.012 });
    const th = lerp(0.35, 2.15, easeInOut(t));
    const R = pt ? 4.4 : 3.4;
    const off = pt ? 0 : 0.62;
    const tgt = [Math.cos(th) * off, 1.95, 0.08 - Math.sin(th) * off];
    const pos = [Math.sin(th) * R, lerp(1.5, 1.85, smooth(t)), Math.cos(th) * R];
    this.cam.look(pos, tgt, pt ? 56 : 36);

    // Background, drawn small then stretched: a soft, out-of-focus gym.
    const bg = this.Bg.getContext('2d');
    const saveW = this.cam.w;
    const saveH = this.cam.h;
    const bs = this.Bg.width / this.W;
    this.cam.resize(this.Bg.width, this.Bg.height);
    this.cam.look(pos, tgt, pt ? 56 : 36);
    const gb = this.G.getContext('2d');
    gb.setTransform(1, 0, 0, 1, 0, 0);
    gb.clearRect(0, 0, this.G.width, this.G.height);
    const gscale = this.G.width / this.Bg.width;
    gb.setTransform(gscale, 0, 0, gscale, 0, 0);
    gb.globalCompositeOperation = 'lighter';
    bg.setTransform(1, 0, 0, 1, 0, 0);
    drawGym(bg, gb, this.cam, { neon: 1, time, rackFront: false, floorLines: false });
    this.cam.resize(saveW, saveH);
    this.cam.look(pos, tgt, pt ? 56 : 36);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.Bg, 0, 0, this.W, this.H);
    this.flushGlow(ctx, 0.42);
    void bs;

    // Bokeh: the neon and the windows become discs.
    const nq = this.cam.project(neonCenter);
    if (nq.z > 0.2) {
      const img = sprite(P.emberHot, 0.55);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = -3; i <= 3; i++) {
        const q = this.cam.project([i * 0.26, NEON.y, NEON.z]);
        if (q.z < 0.2) continue;
        const r = 0.16 * q.s;
        ctx.globalAlpha = 0.22;
        ctx.drawImage(img, q.x - r, q.y - r, r * 2, r * 2);
      }
      ctx.restore();
    }

    const camBehind = pos[2] > 0.05;
    if (camBehind) drawRackFront(ctx, this.cam, 1);
    this.athlete.draw(ctx, this.cam, J, [0, NEON.y, NEON.z], 1, { time });
    if (!camBehind) drawRackFront(ctx, this.cam, 1);
    this.dust.draw(ctx, this.cam, time, neonBeam, 0.7, P.emberCore, R);
  }

  // 5. Showroom: total black, the bar alone under a spotlight, a mirror floor.
  showroom(ctx, t, time) {
    const pt = this.portrait;
    const k = easeOut(t);
    const pos = pt ? [0, lerp(1.2, 1.35, k), lerp(5.6, 5.0, k)] : [0, lerp(1.25, 1.4, k), lerp(4.6, 4.0, k)];
    this.cam.look(pos, [0, pt ? 0.25 : 1.32, 0], pt ? 62 : 40);
    const on = clamp(smooth(range(t, 0.06, 0.16)) * 1.08 - 0.08 * smooth(range(t, 0.16, 0.24)));
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.W, this.H);
    const g = this.glowCtx();
    const spot = [0, 5.6, 0.25];
    const SPOT_R = 1.0;
    const spotBeam = (p) => {
      if (p[1] > spot[1] || p[1] < 0) return 0;
      const f = (spot[1] - p[1]) / spot[1];
      const r = lerp(0.05, SPOT_R, f);
      const d = Math.hypot(p[0], p[2] - spot[2]) / r;
      return Math.pow(clamp(1.1 - d * d), 1.3) * (0.55 + 0.45 * f);
    };

    if (on > 0.001) {
      // Reflection of the cone, then the cone.
      for (const mirror of [true, false]) {
        const pts = [];
        const sy = mirror ? -spot[1] : spot[1];
        const apex = this.cam.project([0, sy, spot[2]]);
        pts.push(apex);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * TAU;
          pts.push(this.cam.project([Math.cos(a) * SPOT_R, 0, spot[2] + Math.sin(a) * SPOT_R]));
        }
        const vis = pts.filter((p) => p.z > 0.1);
        const floorC = this.cam.project([0, 0, spot[2]]);
        const gr = g.createLinearGradient(0, apex.y, 0, floorC.y);
        gr.addColorStop(0, rgba(P.emberCore, (mirror ? 0.0 : 0.16) * on));
        gr.addColorStop(1, rgba(P.emberHot, (mirror ? 0.04 : 0.07) * on));
        for (const shrink of [1, 0.72, 0.45]) {
          g.beginPath();
          pathPoly(g, hull(vis.map((p) => ({ x: floorC.x + (p.x - floorC.x) * shrink, y: p.y }))));
          g.fillStyle = gr;
          g.fill();
        }
      }
      ellipseOnFloor(ctx, this.cam, 0, spot[2], SPOT_R * 1.15, SPOT_R * 1.15, '#d9d2c8', 0.32 * on);
      ellipseOnFloor(ctx, this.cam, 0, spot[2], SPOT_R * 0.6, SPOT_R * 0.6, '#ffffff', 0.3 * on);
      ellipseOnFloor(g, this.cam, 0, spot[2], SPOT_R * 1.9, SPOT_R * 1.9, P.ember, 0.3 * on);
    }

    // The bar and its two thin cables, and their reflection.
    const light = this.cam.project(spot);
    const half = 0.72;
    const barAt = (y, a) => {
      ctx.save();
      ctx.globalAlpha = a;
      beam(ctx, this.cam, [-half, y, 0], [half, y, 0], 0.017, light, on * 1.1, 1.6);
      for (const x of [-half + 0.06, half - 0.06]) {
        const s = segment(this.cam, [x, y, 0], [x, y + Math.sign(y) * 3.4, 0]);
        if (!s) continue;
        const gr = ctx.createLinearGradient(s[0].x, s[0].y, s[1].x, s[1].y);
        gr.addColorStop(0, rgba('#8a96a2', 0.8));
        gr.addColorStop(1, rgba('#8a96a2', 0));
        ctx.strokeStyle = gr;
        ctx.lineWidth = Math.max(1, 0.006 * s[0].s);
        ctx.beginPath();
        ctx.moveTo(s[0].x, s[0].y);
        ctx.lineTo(s[1].x, s[1].y);
        ctx.stroke();
      }
      ctx.restore();
    };
    barAt(-BAR_Y, 0.28 * Math.max(on, 0.2));
    // Fade the reflection into the floor.
    const horizon = this.cam.project([0, 0, -6]);
    const fade = ctx.createLinearGradient(0, horizon.y, 0, this.H);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(0,0,0,0.75)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, horizon.y, this.W, this.H - horizon.y);
    barAt(BAR_Y, Math.max(on, 0.15));

    // Hot specular on the bar where the spot hits it.
    if (on > 0.01) {
      const c = this.cam.project([0, BAR_Y + 0.01, 0]);
      const r = 0.32 * c.s;
      const hg = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
      hg.addColorStop(0, rgba(P.emberCore, 0.45 * on));
      hg.addColorStop(1, rgba(P.ember, 0));
      g.fillStyle = hg;
      g.fillRect(c.x - r, c.y - r, r * 2, r * 2);
    }
    this.flushGlow(ctx);
    this.spotDust.draw(ctx, this.cam, time, spotBeam, on * 0.9, P.emberCore, 4);
  }
}
