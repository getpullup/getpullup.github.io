// The athlete: a 3D skeleton posed by three numbers (reach, settle, pull), dressed in round
// cones (one per muscle group) and drawn as chalk dust: thousands of grains sitting on the
// skin, chalk white where the cold window light reaches and neon yellow on what faces up.
import { add, sub, mul, dot, norm, cross, len, mix, lerp, clamp, smooth, easeInOut, range, rng, pathCapsule, parseColor, makeCanvas, fitCanvas, TAU } from './math.js';
import { P } from './palette.js';
import { BAR_Y } from './gym.js';

const UPPER = 0.3;
const FORE = 0.275;
const GRIP = 0.42;
const STAND_Y = 1.46;
const HANG_Y = 1.72;
const TOP_Y = 2.17;
const GRAINS = 26000;

function ik(s, w, pole) {
  const sw = sub(w, s);
  let d = len(sw);
  const dir = mul(sw, 1 / (d || 1));
  d = clamp(d, Math.abs(UPPER - FORE) + 0.002, UPPER + FORE - 0.0005);
  const cosA = (UPPER * UPPER + d * d - FORE * FORE) / (2 * UPPER * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const perp = norm(sub(pole, mul(dir, dot(pole, dir))));
  return add(s, add(mul(dir, UPPER * cosA), mul(perp, UPPER * sinA)));
}

// reach: arms rise and grab the bar (0..1). settle: legs leave the floor (0..1).
// pull: dead hang → chin over the bar. The athlete faces -z; the film sees his back.
export function pose({ reach = 1, settle = 1, pull = 0, breathe = 0 }) {
  const prims = [];
  const cone = (a, ra, b, rb) => prims.push({ a, b, ra, rb });
  const ball = (c, r) => prims.push({ a: c, b: c, ra: r, rb: r });
  const raise = easeInOut(range(reach, 0, 0.62));
  const jump = smooth(range(reach, 0.62, 1));
  const hang = smooth(clamp(settle));
  const e = easeInOut(clamp(pull)) + breathe;
  const flare = clamp(Math.max(jump * 0.6, e));

  // Shoulders shrug up when the arms go overhead, then drop and pull back at the top.
  const elev = lerp(lerp(0, 0.05, raise), -0.004, e);
  const sx = lerp(lerp(0.204, 0.192, raise), 0.214, e);
  const zoff = lerp(lerp(0, -0.012, raise), 0.03, e);
  const jy = lerp(lerp(STAND_Y, HANG_Y, jump), TOP_Y, e);
  const sz = lerp(lerp(0.16, 0.035, jump), 0.15, e);
  const lean = lerp(lerp(0, 0.03, jump), 0.2, e);
  const cu = Math.cos(lean);
  const su = Math.sin(lean);
  const S = [0, jy - elev, sz];
  // Torso space: x to his right, y up the spine, z out of his back.
  const L = (x, y, z) => [S[0] + x, S[1] + y * cu - z * su, S[2] + y * su + z * cu];

  // Head, neck, traps.
  const hy = lerp(0.262, 0.272, e);
  const hz = lerp(-0.035, -0.006, e);
  cone(L(0, hy + 0.022, hz + 0.012), 0.1, L(0, hy - 0.05, hz - 0.03), 0.08);
  cone(L(0, 0.05, 0.006), 0.063, L(0, 0.19, hz * 0.4), 0.055);
  for (const s of [-1, 1]) cone(L(0, 0.105, 0.02), 0.04, L(s * (sx - 0.05), elev + 0.028, zoff * 0.6 + 0.008), 0.05);

  // Shoulder girdle, rib cage, lats, core, pelvis, glutes.
  cone(L(-(sx - 0.04), elev - 0.012, zoff * 0.5), 0.07, L(sx - 0.04, elev - 0.012, zoff * 0.5), 0.07);
  cone(L(-0.105, -0.12, -0.004), 0.112, L(0.105, -0.12, -0.004), 0.112);
  for (const s of [-1, 1]) {
    cone(L(s * (sx - 0.015 + 0.016 * flare), elev - 0.078, 0.022), 0.077, L(s * 0.105, -0.34, 0.012), 0.064);
    cone(L(s * 0.055, -0.2, 0), 0.09, L(s * 0.05, -0.43, 0), 0.085);
  }
  cone(L(-0.075, -0.5, 0), 0.098, L(0.075, -0.5, 0), 0.098);
  for (const s of [-1, 1]) ball(L(s * 0.085, -0.535, 0.04), 0.098);

  // Arms: they swing up from the sides, reach the bar as he jumps, then the hands close on it.
  for (const s of [-1, 1]) {
    const sh = L(s * sx, elev, zoff);
    const grab = [s * GRIP, BAR_Y - 0.058, 0.024];
    let wr = grab;
    if (reach < 1) {
      const ang = lerp(-1.45, 1.22, raise);
      const up = [sh[0] + s * Math.cos(ang) * 0.571, sh[1] + Math.sin(ang) * 0.571, sh[2] + lerp(0.02, -0.04, raise)];
      wr = reach < 0.62 ? up : mix(up, grab, easeInOut(range(reach, 0.62, 1)));
    }
    const high = clamp((wr[1] - sh[1]) / 0.5 + 0.5);
    const el = ik(sh, wr, norm(mix([s * 0.3, -0.2, 1], [s * 0.5, -0.85, 0.15], high)));
    const grip = smooth(range(reach, 0.9, 1));
    const tip = mix(add(wr, mul(norm(sub(wr, el)), 0.1)), [s * GRIP, BAR_Y + 0.006, 0], grip);
    ball(add(sh, [s * 0.012, -0.004, 0]), 0.086);
    cone(sh, 0.064, el, 0.05);
    cone(mix(sh, el, 0.3), 0.07 + 0.007 * flare, mix(sh, el, 0.62), 0.06);
    cone(el, 0.053, wr, 0.036);
    cone(mix(el, wr, 0.1), 0.058, mix(el, wr, 0.46), 0.046);
    cone(wr, 0.037, tip, lerp(0.03, 0.043, grip));
  }

  // Legs: planted while he stands, then straight, a hand apart and slightly forward, toes pointed.
  for (const s of [-1, 1]) {
    const h1 = (lerp(0.05, 0.2, e) + s * 0.03) * hang;
    const h2 = h1 - 0.1 * hang;
    const h3 = h2 + lerp(1.45, 0.75, hang);
    const hip = L(s * 0.094, -0.525, 0);
    const knee = add(hip, [s * 0.016, -Math.cos(h1) * 0.44, -Math.sin(h1) * 0.44]);
    const ank = add(knee, [s * 0.004, -Math.cos(h2) * 0.42, -Math.sin(h2) * 0.42]);
    const toe = add(ank, [0, -Math.cos(h3) * 0.19, -Math.sin(h3) * 0.19]);
    cone(hip, 0.092, knee, 0.06);
    cone(add(mix(hip, knee, 0.14), [0, 0, -0.012]), 0.097, mix(hip, knee, 0.6), 0.073);
    cone(knee, 0.058, ank, 0.037);
    cone(add(mix(knee, ank, 0.12), [0, 0, 0.014]), 0.066, mix(knee, ank, 0.5), 0.048);
    cone(ank, 0.038, toe, 0.025);
  }
  return { prims, chest: L(0, -0.12, 0), jy };
}

const blend = (a, b, t) => {
  const ca = parseColor(a);
  const cb = parseColor(b);
  return `rgb(${ca.map((v, i) => Math.round(v + (cb[i] - v) * t)).join(',')})`;
};
// From shadow to light: three chalk tones for the body, then the neon on what faces up.
const INKS = [blend(P.steel, '#000000', 0.22), blend(P.chalk, P.steel, 0.6), P.chalk, P.ember, P.emberHot];
const SIZES = [0.9, 1, 1.1, 1.15, 1.35];
const SKIN = blend(P.chalk, '#000000', 0.87);

export class Athlete {
  constructor() {
    // Scatter the grains over the skin once, by area; each remembers its muscle and its spot on it.
    const ref = pose({ pull: 0.5 }).prims;
    const r = rng(7);
    const areas = ref.map((q) => {
      const l = len(sub(q.b, q.a));
      return Math.PI * (q.ra + q.rb) * l + TAU * (q.ra * q.ra + q.rb * q.rb);
    });
    const total = areas.reduce((a, b) => a + b, 0);
    const n = GRAINS;
    this.prim = new Uint8Array(n);
    this.t = new Float32Array(n);
    this.nw = new Float32Array(n);
    this.n1 = new Float32Array(n);
    this.n2 = new Float32Array(n);
    this.sc = new Float32Array(n * 3);
    this.ph = new Float32Array(n);
    this.rank = new Float32Array(n);
    let i = 0;
    ref.forEach((q, pi) => {
      const l = len(sub(q.b, q.a));
      const side = Math.PI * (q.ra + q.rb) * l;
      const capA = TAU * q.ra * q.ra;
      const count = Math.round((areas[pi] / total) * n);
      for (let c = 0; c < count && i < n; c++, i++) {
        const u = r() * areas[pi];
        const phi = r() * TAU;
        let t = r();
        let nw = 0;
        let rad = 1;
        if (u >= side) {
          const z = r();
          rad = Math.sqrt(1 - z * z);
          if (u < side + capA) { t = 0; nw = -z; } else { t = 1; nw = z; }
        }
        this.prim[i] = pi;
        this.t[i] = t;
        this.nw[i] = nw;
        this.n1[i] = Math.cos(phi) * rad;
        this.n2[i] = Math.sin(phi) * rad;
        // Where the grain floats while the body is still a cloud.
        const a = r() * TAU;
        const zz = r() * 2 - 1;
        const rr = Math.sqrt(1 - zz * zz);
        const m = 0.2 + Math.pow(r(), 0.7) * 1.15;
        this.sc[i * 3] = Math.cos(a) * rr * m;
        this.sc[i * 3 + 1] = zz * m * 0.75 + 0.2;
        this.sc[i * 3 + 2] = Math.sin(a) * rr * m;
        this.ph[i] = r();
        this.rank[i] = r();
      }
    });
    this.n = i;
    this.SX = new Float32Array(i);
    this.SY = new Float32Array(i);
    this.SZ = new Float32Array(i);
    this.ink = new Uint8Array(i);
    this.flag = new Uint8Array(i);
    this.WP = new Float32Array(i * 3);
    this.order = INKS.map(() => new Int32Array(i));
    this.count = INKS.map(() => 0);
    this.haze = makeCanvas();
    this.free = [];
    this.debt = 0;
    this.last = null;
    this.prevY = null;
  }

  resize() {}

  // light: world position of the neon; power 0..1. form: 0 = loose cloud, 1 = the body.
  draw(ctx, cam, J, light, power, { time = 0, form = 1 } = {}) {
    const W = cam.w;
    const H = cam.h;
    const prims = J.prims;
    const np = prims.length;

    // The skin under the dust hides the gym behind him.
    const outline = new Path2D();
    for (const q of prims) {
      const A = cam.project(q.a);
      const B = cam.project(q.b);
      if (A.z < 0.1 || B.z < 0.1) continue;
      pathCapsule(outline, A.x, A.y, q.ra * A.s, B.x, B.y, q.rb * B.s);
    }
    ctx.save();
    ctx.globalAlpha = form * form;
    ctx.fillStyle = SKIN;
    ctx.fill(outline);
    ctx.restore();

    // One frame per muscle, and the muscles it can hide grains inside.
    const F = [];
    for (let i = 0; i < np; i++) {
      const q = prims[i];
      const ab = sub(q.b, q.a);
      const l = len(ab);
      const w = l > 1e-5 ? mul(ab, 1 / l) : [0, 1, 0];
      const e1 = norm(cross(w, Math.abs(w[2]) > 0.92 ? [1, 0, 0] : [0, 0, 1]));
      const e2 = cross(w, e1);
      F.push({ a: q.a, ab, L2: l * l, w, e1, e2, ra: q.ra, rb: q.rb, mid: mix(q.a, q.b, 0.5), br: l / 2 + Math.max(q.ra, q.rb), nb: [] });
    }
    for (let i = 0; i < np; i++) {
      for (let j = i + 1; j < np; j++) {
        if (len(sub(F[i].mid, F[j].mid)) < F[i].br + F[j].br) { F[i].nb.push(F[j]); F[j].nb.push(F[i]); }
      }
    }

    // Small screens show a smaller figure: fewer grains keep the same texture.
    const density = clamp(Math.sqrt(W * H) / 1900, 0.6, 1);
    const cs = 6;
    const gw = Math.ceil(W / cs) + 2;
    const gh = Math.ceil(H / cs) + 2;
    if (!this.zb || this.zb.length !== gw * gh) this.zb = new Float32Array(gw * gh);
    const zb = this.zb;
    zb.fill(1e9);
    const cp = cam.pos;
    const cf = cam.f;
    const cr = cam.r;
    const cu = cam.u;
    const ck = cam.focal;
    // The neon sits in front of him; for the dust, treat it as a top light just behind his back.
    const key = [light[0], light[1] - 0.15, light[2] + 1.55];
    const fillDir = norm(add(add(mul(cr, -0.8), mul(cu, 0.25)), mul(cf, -0.55)));
    const lit = clamp(power);
    const n = this.n;
    const { SX, SY, SZ, ink: INK, flag, WP } = this;

    for (let i = 0; i < n; i++) {
      if (this.rank[i] > density) { flag[i] = 0; continue; }
      const f = F[this.prim[i]];
      const t = this.t[i];
      const nw = this.nw[i];
      const n1 = this.n1[i];
      const n2 = this.n2[i];
      const nx = f.w[0] * nw + f.e1[0] * n1 + f.e2[0] * n2;
      const ny = f.w[1] * nw + f.e1[1] * n1 + f.e2[1] * n2;
      const nz = f.w[2] * nw + f.e1[2] * n1 + f.e2[2] * n2;
      const ph = this.ph[i];
      const ph2 = (ph * 7.31) % 1;
      const ph3 = (ph * 3.77) % 1;
      // Most grains sit on the skin; a few float just above it.
      const fuzz = ph2 > 0.84 ? Math.pow((ph2 - 0.84) / 0.16, 2) * 0.04 : 0;
      const r = (f.ra + (f.rb - f.ra) * t) * (1.012 + 0.012 * Math.sin(time * 2.3 + ph * 40)) + fuzz;
      let px = f.a[0] + f.ab[0] * t + nx * r;
      let py = f.a[1] + f.ab[1] * t + ny * r;
      let pz = f.a[2] + f.ab[2] * t + nz * r;
      const loose = 1 - smooth(clamp(form * 1.7 - ph * 0.7));
      let state = 1;
      let ink = 2;
      if (loose < 0.02) {
        const nb = f.nb;
        for (let j = 0; j < nb.length; j++) {
          const q = nb[j];
          const dx = px - q.a[0];
          const dy = py - q.a[1];
          const dz = pz - q.a[2];
          let tt = q.L2 > 1e-9 ? (dx * q.ab[0] + dy * q.ab[1] + dz * q.ab[2]) / q.L2 : 0;
          tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
          const cx = dx - q.ab[0] * tt;
          const cy = dy - q.ab[1] * tt;
          const cz = dz - q.ab[2] * tt;
          const rr = (q.ra + (q.rb - q.ra) * tt) * 0.99;
          if (cx * cx + cy * cy + cz * cz < rr * rr) { state = 0; break; }
        }
      } else {
        state = 2;
      }
      if (state) {
        const vx = cp[0] - px;
        const vy = cp[1] - py;
        const vz = cp[2] - pz;
        const nv = (nx * vx + ny * vy + nz * vz) / Math.hypot(vx, vy, vz);
        if (state === 1 && nv < (fuzz > 0.004 ? -0.4 : -0.03)) {
          state = 0;
        } else {
          const lx = key[0] - px * 0.5;
          const ly = key[1] - py;
          const lz = key[2] - pz;
          let kq = clamp(((nx * lx + ny * ly + nz * lz) / Math.hypot(lx, ly, lz) + 0.32) / 1.32);
          kq = (Math.pow(kq, 1.15) + (ph3 - 0.5) * 0.22) * lit;
          if (kq > 0.86) ink = 4;
          else if (kq > 0.6) ink = 3;
          else {
            const fl = Math.max(0, nx * fillDir[0] + ny * fillDir[1] + nz * fillDir[2]);
            const edge = 1 - Math.abs(nv);
            const w = 0.36 + 0.58 * fl * Math.sqrt(fl) + 0.2 * edge * edge + (ph3 - 0.5) * 0.24;
            if (kq > 0.42 && ph2 < 0.3) ink = 3;
            else if (w > 0.6) ink = 2;
            else if (w > 0.4) ink = 1;
            else ink = ph < 0.8 ? 0 : -1;
          }
          if (state === 2) {
            const k2 = loose * loose;
            px += this.sc[i * 3] * k2;
            py += this.sc[i * 3 + 1] * k2;
            pz += this.sc[i * 3 + 2] * k2;
            if (loose > 0.25 || ink < 0) ink = ph3 > 0.8 ? 3 : ph3 > 0.4 ? 2 : 1;
          }
          if (ink < 0) state = 0;
        }
      }
      if (state) {
        const dx = px - cp[0];
        const dy = py - cp[1];
        const dz = pz - cp[2];
        const z = dx * cf[0] + dy * cf[1] + dz * cf[2];
        if (z < 0.2) {
          state = 0;
        } else {
          const s = ck / z;
          SX[i] = W / 2 + (dx * cr[0] + dy * cr[1] + dz * cr[2]) * s;
          SY[i] = H / 2 - (dx * cu[0] + dy * cu[1] + dz * cu[2]) * s;
          SZ[i] = z;
          INK[i] = ink;
          WP[i * 3] = px;
          WP[i * 3 + 1] = py;
          WP[i * 3 + 2] = pz;
          const gx = (SX[i] / cs) | 0;
          const gy = (SY[i] / cs) | 0;
          if (SX[i] < 0 || SY[i] < 0 || gx >= gw - 2 || gy >= gh - 2) {
            state = 0;
          } else if (state === 1) {
            const cell = (gy + 1) * gw + gx + 1;
            if (z < zb[cell]) zb[cell] = z;
          }
        }
      }
      flag[i] = state;
    }

    // A grain hidden behind nearer grains is dropped; the rest are drawn ink by ink.
    const count = this.count;
    count.fill(0);
    const order = this.order;
    for (let i = 0; i < n; i++) {
      const state = flag[i];
      if (!state) continue;
      if (state === 1) {
        const cell = (((SY[i] / cs) | 0) + 1) * gw + ((SX[i] / cs) | 0) + 1;
        const near = Math.min(zb[cell], zb[cell - 1], zb[cell + 1], zb[cell - gw], zb[cell + gw]);
        if (SZ[i] > near + 0.075) { flag[i] = 0; continue; }
      }
      const b = INK[i];
      order[b][count[b]++] = i;
    }
    const unit = cam.project(J.chest).s;
    const base = clamp(unit * 0.0048, 1.3, 3.2);

    // The finest dust, too small to see grain by grain: the same grains drawn small and
    // blurred, kept inside the body. It gives the chalk its tone between the grains.
    const settled = smooth(range(form, 0.8, 1));
    if (settled > 0.01) {
      const q = 6;
      fitCanvas(this.haze, W / q, H / q);
      const hz = this.haze.getContext('2d');
      hz.globalAlpha = 1;
      hz.clearRect(0, 0, this.haze.width, this.haze.height);
      // Wide, half-transparent dabs: neighbours average out into a smooth tone.
      hz.globalAlpha = 0.4;
      const dot = Math.max(3, Math.round((unit * 0.03) / q));
      for (let b = 0; b < INKS.length; b++) {
        hz.fillStyle = INKS[b];
        const list = order[b];
        for (let j = 0; j < count[b]; j++) {
          const i = list[j];
          if (flag[i] === 1) hz.fillRect((SX[i] / q - dot / 2) | 0, (SY[i] / q - dot / 2) | 0, dot, dot);
        }
      }
      ctx.save();
      ctx.clip(outline);
      ctx.globalAlpha = 0.5 * settled;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.haze, 0, 0, W, H);
      ctx.restore();
    }

    ctx.save();
    for (let b = 0; b < INKS.length; b++) {
      ctx.fillStyle = INKS[b];
      // Whole pixels: crisper grains, and far cheaper to draw than soft-edged ones.
      const sz = Math.max(1, Math.round(base * SIZES[b]));
      const h = sz / 2;
      const list = order[b];
      for (let j = 0; j < count[b]; j++) {
        const i = list[j];
        ctx.fillRect((SX[i] - h) | 0, (SY[i] - h) | 0, sz, sz);
      }
    }

    // Powder that leaves the body when it moves. Stepped once per frame, even when two
    // scenes draw the athlete during a cross-fade.
    const free = this.free;
    const stepped = time !== this.last;
    const dt = this.last === null ? 0 : clamp(time - this.last, 0, 0.05);
    this.last = time;
    if (stepped) {
      const speed = this.prevY === null || dt <= 0 ? 0 : clamp((J.jy - this.prevY) / dt, -1.2, 1.2);
      this.prevY = J.jy;
      if (form > 0.98) {
        this.debt = Math.min(40, this.debt + Math.min(34, Math.abs(speed) * 1300 * dt + 6 * dt));
        let tries = 0;
        while (this.debt >= 1 && tries < 120 && free.length < 900) {
          tries++;
          const i = (Math.random() * n) | 0;
          if (flag[i] !== 1) continue;
          this.debt -= 1;
          const life = 0.7 + Math.random() * 1.1;
          free.push({
            x: WP[i * 3], y: WP[i * 3 + 1], z: WP[i * 3 + 2],
            vx: (Math.random() - 0.5) * 0.16, vy: speed * 0.35 - 0.02 - Math.random() * 0.06, vz: (Math.random() - 0.5) * 0.16 + 0.03,
            life, max: life, hot: INK[i] >= 3,
          });
        }
      }
      for (let j = free.length - 1; j >= 0; j--) {
        const p = free[j];
        p.life -= dt;
        if (p.life <= 0) { free[j] = free[free.length - 1]; free.pop(); continue; }
        const drag = 1 - 1.6 * dt;
        p.vx *= drag;
        p.vz *= drag;
        p.vy = p.vy * drag - 0.4 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      }
    }
    const fsz = Math.max(1, Math.round(base * 0.95));
    for (const p of free) {
      const q = cam.project([p.x, p.y, p.z]);
      if (q.z < 0.2) continue;
      ctx.globalAlpha = 0.7 * clamp((p.life / p.max) * 1.6) * form;
      ctx.fillStyle = p.hot ? P.ember : P.chalk;
      ctx.fillRect(q.x | 0, q.y | 0, fsz, fsz);
    }
    ctx.restore();
  }
}
