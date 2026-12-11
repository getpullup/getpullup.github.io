// Small math kit shared by every scene: easing, seeded randomness, 3D vectors,
// a look-at camera, near-plane clipping and a few canvas helpers.

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const range = (x, a, b) => clamp((x - a) / (b - a));
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const easeIn = (t) => t * t * t;
export const TAU = Math.PI * 2;

// Seeded random (mulberry32): the same particle always gets the same path,
// so scrolling back plays the exact same frames.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 3D vectors as plain arrays.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => mul(a, 1 / (len(a) || 1));
export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

const NEAR = 0.05;

export class Camera {
  constructor() {
    this.w = 1;
    this.h = 1;
    this.look([0, 1.6, 5], [0, 1.6, 0], 40);
  }

  resize(w, h) {
    this.w = w;
    this.h = h;
  }

  // fov is the vertical field of view in degrees.
  look(pos, target, fov) {
    this.pos = pos;
    this.target = target;
    this.f = norm(sub(target, pos));
    this.r = norm(cross(this.f, [0, 1, 0]));
    this.u = cross(this.r, this.f);
    this.focal = this.h / 2 / Math.tan((fov * Math.PI) / 360);
    return this;
  }

  toView(p) {
    const d = sub(p, this.pos);
    return [dot(d, this.r), dot(d, this.u), dot(d, this.f)];
  }

  // Screen position in canvas pixels, depth z (metres) and pixels per metre s.
  project(p) {
    return this.viewToScreen(this.toView(p));
  }

  viewToScreen(v) {
    const z = Math.max(v[2], NEAR);
    const s = this.focal / z;
    return { x: this.w / 2 + v[0] * s, y: this.h / 2 - v[1] * s, z: v[2], s };
  }

  // Projects a 3D polygon, clipped against the near plane. Returns [] when hidden.
  polygon(points) {
    const view = points.map((p) => this.toView(p));
    const out = [];
    for (let i = 0; i < view.length; i++) {
      const a = view[i];
      const b = view[(i + 1) % view.length];
      const ain = a[2] > NEAR;
      const bin = b[2] > NEAR;
      if (ain) out.push(a);
      if (ain !== bin) {
        const t = (NEAR - a[2]) / (b[2] - a[2]);
        out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), NEAR]);
      }
    }
    return out.map((v) => this.viewToScreen(v));
  }
}

export function makeCanvas(w = 1, h = 1) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function fitCanvas(c, w, h) {
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return c;
}

export function pathPoly(ctx, pts) {
  if (!pts.length) return;
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

// Outline of two circles joined by their outer tangents: a limb seen from any angle.
export function pathCapsule(ctx, x1, y1, r1, x2, y2, r2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const d = Math.hypot(dx, dy);
  if (d <= Math.abs(r1 - r2) + 0.01) {
    const big = r1 > r2;
    ctx.moveTo((big ? x1 : x2) + Math.max(r1, r2), big ? y1 : y2);
    ctx.arc(big ? x1 : x2, big ? y1 : y2, Math.max(r1, r2), 0, TAU);
    return;
  }
  const th = Math.atan2(dy, dx);
  const ph = Math.acos(clamp((r1 - r2) / d, -1, 1));
  ctx.moveTo(x1 + r1 * Math.cos(th + ph), y1 + r1 * Math.sin(th + ph));
  ctx.arc(x1, y1, r1, th + ph, th - ph);
  ctx.arc(x2, y2, r2, th - ph, th + ph);
  ctx.closePath();
}

// Convex hull (monotone chain) of {x, y} points.
export function hull(points) {
  const p = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const crossZ = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && crossZ(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && crossZ(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

// Soft round sprite, cached per colour: dust, chalk, bokeh.
const sprites = new Map();
export function sprite(color, hardness = 0) {
  const key = color + hardness;
  if (sprites.has(key)) return sprites.get(key);
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  const h = clamp(hardness, 0, 0.9);
  grad.addColorStop(0, rgba(color, 1));
  grad.addColorStop(h, rgba(color, 1));
  grad.addColorStop(h + (1 - h) * 0.3, rgba(color, 0.55));
  grad.addColorStop(h + (1 - h) * 0.6, rgba(color, 0.16));
  grad.addColorStop(1, rgba(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  sprites.set(key, c);
  return c;
}

export function parseColor(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgba(hex, a) {
  const [r, g, b] = parseColor(hex);
  return `rgba(${r},${g},${b},${clamp(a)})`;
}
