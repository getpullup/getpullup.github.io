// The athlete: a 3D skeleton posed by three numbers (reach, settle, pull), drawn as a
// backlit silhouette. Limbs are capsules, the torso a stack of elliptical sections, so the
// outline stays right from any camera angle. The rim light is cut from the silhouette mask.
import { add, sub, mul, dot, norm, cross, len, lerp, clamp, smooth, easeInOut, range, makeCanvas, fitCanvas, pathCapsule, hull, pathPoly, rgba, TAU } from './math.js';
import { P } from './palette.js';
import { BAR_Y } from './gym.js';
import { Rim } from './rim.js';

const UPPER = 0.3;
const FORE = 0.28;
const SHOULDER = 0.19;
const GRIP = 0.43;
const WRIST = [GRIP, BAR_Y - 0.062, 0.03];
const STAND_Y = 1.44;
const HANG_Y = 1.716;
const TOP_Y = 2.16;

function ik(s, w, pole) {
  const sw = sub(w, s);
  let d = len(sw);
  const dir = mul(sw, 1 / (d || 1));
  d = clamp(d, Math.abs(UPPER - FORE) + 0.002, UPPER + FORE - 0.0005);
  const cosA = (UPPER * UPPER + d * d - FORE * FORE) / (2 * UPPER * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  let perp = sub(pole, mul(dir, dot(pole, dir)));
  perp = norm(perp);
  const elbow = add(s, add(mul(dir, UPPER * cosA), mul(perp, UPPER * sinA)));
  return { elbow, wrist: add(s, mul(dir, d)) };
}

// reach: arms rise and grab the bar (0..1). settle: legs leave the floor (0..1). pull: dead hang → chin over bar.
export function pose({ reach = 1, settle = 1, pull = 0, breathe = 0 }) {
  const jump = smooth(range(reach, 0.62, 1));
  const pe = easeInOut(clamp(pull)) + breathe;
  const sy = lerp(lerp(STAND_Y, HANG_Y, jump), TOP_Y, pe);
  const sz = lerp(lerp(0.16, 0.05, jump), 0.13, pe);
  const hipsForward = lerp(0, -0.07, pe);
  const J = { sy, sz };

  // Torso sections [dy, half width, half depth]; lats flare once the body hangs and pulls.
  const lat = Math.max(jump * 0.6, pe);
  const sections = [
    [0.08, 0.07, 0.058],
    [0.04, 0.15, 0.085],
    [-0.01, 0.205, 0.1],
    [-0.11, 0.212 + 0.025 * lat, 0.115],
    [-0.22, 0.186 + 0.012 * lat, 0.11],
    [-0.33, 0.148, 0.098],
    [-0.43, 0.157, 0.1],
    [-0.52, 0.168, 0.106],
  ];
  J.sections = sections.map(([dy, w, d]) => ({ c: [0, sy + dy, sz + hipsForward * clamp(-dy / 0.52)], w, d }));
  const neckLen = lerp(0.275, 0.24, jump * (1 - pe));
  J.neck = [0, sy + 0.05, sz - 0.01];
  J.head = [0, sy + neckLen + 0.02 * pe, sz - 0.02 + 0.025 * pe];

  J.arms = [-1, 1].map((side) => {
    const s = [side * SHOULDER, sy, sz];
    let w;
    let pole;
    if (reach < 1) {
      const r1 = easeInOut(range(reach, 0, 0.62));
      const ang = lerp(-1.45, 1.22, r1);
      const up = [s[0] + side * Math.cos(ang) * 0.575, sy + Math.sin(ang) * 0.575, sz + lerp(0.02, -0.04, r1)];
      const grab = [side * WRIST[0], WRIST[1], WRIST[2]];
      w = reach < 0.62 ? up : add(up, mul(sub(grab, up), easeInOut(range(reach, 0.62, 1))));
    } else {
      w = [side * WRIST[0], WRIST[1], WRIST[2]];
    }
    const u = clamp((w[1] - sy) / 0.5 + 0.5);
    pole = norm(add(mul([side * 0.3, -0.2, 1], 1 - u), mul([side * 1, -0.65, 0.35], u)));
    const { elbow, wrist } = ik(s, w, pole);
    const grip = reach >= 0.98;
    const tip = grip ? add(wrist, [side * 0.01, 0.1, -0.035]) : add(wrist, mul(norm(sub(wrist, elbow)), 0.1));
    return { s, elbow, wrist, tip, side };
  });

  // Legs: straight when standing, knees bent and ankles crossed once hanging.
  const legs = smooth(settle);
  J.legs = [-1, 1].map((side) => {
    const hip = [side * 0.095, sy - 0.5, sz + hipsForward];
    const kneeA = add(hip, [side * 0.005, -0.44, -0.01]);
    const ankA = add(kneeA, [0, -0.42, 0.01]);
    const toeA = add(ankA, [0, -0.04, -0.14]);
    const kneeB = add(hip, [side * 0.01, -0.4, -0.08 - 0.05 * pe]);
    const ankB = add(kneeB, [-side * 0.075, -0.26, 0.31]);
    const toeB = add(ankB, [0, -0.12, 0.05]);
    const m = (a, b) => a.map((v, i) => lerp(v, b[i], legs));
    return { hip, knee: m(kneeA, kneeB), ankle: m(ankA, ankB), toe: m(toeA, toeB), side };
  });
  return J;
}

// Path2D list for one pose, seen from one camera.
function parts(J, cam) {
  const out = [];
  const cap = (a, ra, b, rb) => {
    const A = cam.project(a);
    const B = cam.project(b);
    if (A.z < 0.1 || B.z < 0.1) return;
    const p = new Path2D();
    pathCapsule(p, A.x, A.y, ra * A.s, B.x, B.y, rb * B.s);
    out.push(p);
  };
  const ball = (c, r) => {
    const q = cam.project(c);
    if (q.z < 0.1) return;
    const p = new Path2D();
    p.arc(q.x, q.y, r * q.s, 0, TAU);
    out.push(p);
  };
  // Torso: hull of each pair of neighbouring sections keeps the waist pinch.
  const ring = (sec) => {
    const pts = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      pts.push(cam.project(add(sec.c, [Math.cos(a) * sec.w, 0, Math.sin(a) * sec.d])));
    }
    return pts;
  };
  const rings = J.sections.map(ring);
  for (let i = 0; i < rings.length - 1; i++) {
    const p = new Path2D();
    pathPoly(p, hull(rings[i].concat(rings[i + 1])));
    out.push(p);
  }
  cap(J.neck, 0.058, J.head, 0.05);
  const hq = cam.project(J.head);
  if (hq.z > 0.1) {
    const p = new Path2D();
    p.ellipse(hq.x, hq.y, 0.096 * hq.s, 0.112 * hq.s, 0, 0, TAU);
    out.push(p);
  }
  for (const a of J.arms) {
    ball([a.s[0] * 1.06, a.s[1] - 0.005, a.s[2]], 0.068);
    cap(a.s, 0.062, a.elbow, 0.046);
    cap(a.elbow, 0.05, a.wrist, 0.034);
    cap(a.wrist, 0.038, a.tip, 0.03);
  }
  for (const l of J.legs) {
    cap(l.hip, 0.09, l.knee, 0.058);
    cap(l.knee, 0.058, l.ankle, 0.04);
    cap(l.ankle, 0.04, l.toe, 0.03);
  }
  return out;
}

// Back muscles caught by the light: traps, shoulder blades, lats, spine.
function relief(J, cam, g, k) {
  const sy = J.sy;
  const sz = J.sz;
  const pe = clamp((sy - 1.716) / (2.16 - 1.716));
  const line = (pts, w, a) => {
    const q = pts.map((p) => cam.project(p));
    if (q.some((p) => p.z < 0.1)) return;
    g.beginPath();
    g.moveTo(q[0].x, q[0].y);
    for (let i = 1; i < q.length - 1; i++) {
      const mx = (q[i].x + q[i + 1].x) / 2;
      const my = (q[i].y + q[i + 1].y) / 2;
      g.quadraticCurveTo(q[i].x, q[i].y, mx, my);
    }
    g.lineTo(q[q.length - 1].x, q[q.length - 1].y);
    g.lineWidth = w * q[0].s;
    g.strokeStyle = rgba(P.emberHot, a * k);
    g.stroke();
  };
  const back = sz + 0.1;
  for (const s of [-1, 1]) {
    const med = lerp(0.075, 0.045, pe);
    line([[s * 0.06, sy + 0.07, back - 0.03], [s * 0.13, sy + 0.04, back - 0.02], [s * 0.2, sy + 0.01, back - 0.04]], 0.06, 0.32);
    line([[s * (med + 0.03), sy - 0.03, back], [s * (med + 0.045), sy - 0.13, back], [s * (med + 0.07), sy - 0.21, back]], 0.07, 0.2);
    line([[s * 0.19, sy - 0.06, back - 0.03], [s * 0.18, sy - 0.18, back - 0.02], [s * 0.14, sy - 0.33, back - 0.03]], 0.06, 0.26);
    line([[s * 0.2, sy + 0.02, back - 0.05], [s * 0.24, sy - 0.04, back - 0.06]], 0.06, 0.24);
  }
}

export class Athlete {
  constructor() {
    this.rim = new Rim();
    this.F = makeCanvas();
  }

  resize(w, h) {
    fitCanvas(this.F, w / 3, h / 3);
  }

  // light: world position of the light; power 0..1.
  draw(ctx, cam, J, light, power) {
    const W = cam.w;
    const H = cam.h;
    fitCanvas(this.F, W / 3, H / 3);
    const list = parts(J, cam);

    // Silhouette on screen and in the mask.
    ctx.fillStyle = P.skin;
    for (const p of list) ctx.fill(p);
    const m = this.rim.begin(W, H);
    for (const p of list) m.fill(p);

    // Where is the light, seen from here? Behind the body gives a thin rim all around.
    const chest = cam.project([0, J.sy - 0.1, J.sz]);
    const lq = cam.project(light);
    const lv = cam.toView(light);
    const cv = cam.toView([0, J.sy - 0.1, J.sz]);
    const behind = clamp((lv[2] - cv[2]) / 1.2 + 0.1);
    let lx = lq.x - chest.x;
    let ly = lq.y - chest.y;
    if (lv[2] < 0.05) {
      lx = -lx;
      ly = -ly;
    }
    const ll = Math.hypot(lx, ly) || 1;
    lx /= ll;
    ly /= ll;
    const unit = chest.s;
    const head = cam.project(J.head);
    const feet = cam.project(J.legs[0].toe);

    // Relief on the back, kept inside the silhouette: wide, soft, low.
    const f = this.F.getContext('2d');
    f.globalCompositeOperation = 'source-over';
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.clearRect(0, 0, this.F.width, this.F.height);
    f.setTransform(this.F.width / W, 0, 0, this.F.height / H, 0, 0);
    f.lineCap = 'round';
    relief(J, cam, f, power * behind);
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.globalCompositeOperation = 'destination-in';
    f.drawImage(this.rim.M, 0, 0, this.F.width, this.F.height);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(power * 0.45);
    ctx.drawImage(this.F, 0, 0, W, H);
    ctx.restore();

    this.rim.apply(ctx, {
      lx,
      ly,
      wrap: 0.0035 * unit * behind,
      reach: 0.022 * unit,
      power,
      paint: (r) => {
        const grad = r.createLinearGradient(lq.x, Math.min(lq.y, head.y - 0.2 * unit), chest.x, feet.y);
        grad.addColorStop(0, P.emberCore);
        grad.addColorStop(0.3, P.emberHot);
        grad.addColorStop(0.7, P.ember);
        grad.addColorStop(1, P.emberDeep);
        r.fillStyle = grad;
        r.fillRect(0, 0, W, H);
      },
    });
  }
}
