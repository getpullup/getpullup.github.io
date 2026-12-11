// The gym at night, in metres: floor at y = 0, the pull-up bar along x at z = 0,
// one neon tube above and just beyond it, high windows on the back wall.
import { add, sub, mul, dot, len, norm, lerp, clamp, smooth, rng, sprite, rgba, pathPoly, pathCapsule, hull, TAU } from './math.js';
import { P } from './palette.js';

export const BAR_Y = 2.3;
export const BAR_HALF = 0.78;
export const NEON = { y: 3.45, z: -0.55, half: 0.82 };
export const WALL_Z = -5.2;
const CEIL = 4.9;
const POST_X = 0.86;
const BACK_Z = -1.15;
const POST_H = 2.62;
const WINDOWS = [[-7.6, -4.6], [-4.1, -1.1], [1.1, 4.1], [4.6, 7.6]];
const WIN_Y = [2.85, 4.15];

export const neonCenter = [0, NEON.y, NEON.z];

// Brightness of the neon's light cone at a point (0 outside, 1 near the tube).
export function neonBeam(p) {
  const y = p[1];
  if (y > NEON.y - 0.02 || y < 0) return 0;
  const f = (NEON.y - y) / NEON.y;
  const hx = lerp(NEON.half + 0.06, 1.95, f);
  const zc = lerp(NEON.z, -0.45, f);
  const rz = lerp(0.08, 1.4, f);
  const q = (p[0] / hx) ** 2 + ((p[2] - zc) / rz) ** 2;
  return Math.pow(clamp(1.15 - q), 1.4) * (1 - 0.5 * f);
}

// Segment clipped against the near plane, in screen space.
export function segment(cam, a, b) {
  let va = cam.toView(a);
  let vb = cam.toView(b);
  const near = 0.06;
  if (va[2] < near && vb[2] < near) return null;
  if (va[2] < near || vb[2] < near) {
    const t = (near - va[2]) / (vb[2] - va[2]);
    const c = [lerp(va[0], vb[0], t), lerp(va[1], vb[1], t), near];
    if (va[2] < near) va = c;
    else vb = c;
  }
  return [cam.viewToScreen(va), cam.viewToScreen(vb)];
}

// Light a flat face: dark rubber/steel, warmed by the neon, cooled by the windows.
function shadeFace(normal, center, neon) {
  const L = sub(neonCenter, center);
  const d = len(L);
  const ndl = Math.max(0, dot(normal, mul(L, 1 / d)));
  const warm = (neon * ndl * 2.2) / (1 + d * d * 0.22);
  const cool = (normal[1] > 0.5 ? 0.35 : 0) + Math.max(0, -normal[2]) * 0.12 + Math.max(0, normal[2]) * 0.05;
  const r = 9 + 255 * 0.42 * warm + 40 * cool;
  const g = 10 + 90 * 0.42 * warm + 58 * cool;
  const b = 12 + 20 * 0.42 * warm + 80 * cool;
  return { fill: `rgb(${Math.min(255, r) | 0},${Math.min(255, g) | 0},${Math.min(255, b) | 0})`, warm };
}

const FACES = [
  [[2, 3, 7, 6], [0, 1, 0]],
  [[4, 5, 7, 6], [0, 0, 1]],
  [[0, 1, 3, 2], [0, 0, -1]],
  [[1, 5, 7, 3], [1, 0, 0]],
  [[0, 4, 6, 2], [-1, 0, 0]],
];

function box(ctx, cam, [cx, y0, cz, sx, sy, sz], neon) {
  const c = [];
  for (let i = 0; i < 8; i++) {
    c.push([cx + (i & 1 ? sx / 2 : -sx / 2), y0 + (i & 2 ? sy : 0), cz + (i & 4 ? sz / 2 : -sz / 2)]);
  }
  for (const [idx, n] of FACES) {
    const pts = idx.map((i) => c[i]);
    const center = mul(pts.reduce((a, b) => add(a, b)), 0.25);
    if (dot(n, sub(cam.pos, center)) <= 0) continue;
    const poly = cam.polygon(pts);
    if (poly.length < 3) continue;
    const { fill, warm } = shadeFace(n, center, neon);
    ctx.beginPath();
    pathPoly(ctx, poly);
    ctx.fillStyle = fill;
    ctx.fill();
    if (warm > 0.02 && n[1] > 0.5) {
      ctx.strokeStyle = rgba(P.emberHot, warm * 0.9);
      ctx.lineWidth = Math.max(1, poly[0].s * 0.008);
      ctx.stroke();
    }
  }
}

// A round object (kettlebell, dumbbell head, plate seen face on) lit from the neon side.
function ball(ctx, cam, p, r, neon) {
  const q = cam.project(p);
  if (q.z < 0.2) return;
  const rad = r * q.s;
  const n = cam.project(neonCenter);
  const dx = n.x - q.x;
  const dy = n.y - q.y;
  const dl = Math.hypot(dx, dy) || 1;
  const d = len(sub(neonCenter, p));
  const warm = clamp((neon * 2.4) / (1 + d * d * 0.22));
  const g = ctx.createRadialGradient(q.x + (dx / dl) * rad * 0.6, q.y + (dy / dl) * rad * 0.6, 0, q.x, q.y, rad);
  g.addColorStop(0, rgba(P.emberHot, warm * 0.55));
  g.addColorStop(0.45, rgba(P.emberDeep, warm * 0.35));
  g.addColorStop(1, '#0a0b0d');
  ctx.beginPath();
  ctx.arc(q.x, q.y, rad, 0, TAU);
  ctx.fillStyle = '#0a0b0d';
  ctx.fill();
  ctx.fillStyle = g;
  ctx.fill();
}

// Steel tube: dark body, warm edge on the side facing the light, thin specular line.
export function beam(ctx, cam, a, b, r, light, power, spec = 1) {
  const s = segment(cam, a, b);
  if (!s) return;
  const [A, B] = s;
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const L = Math.hypot(dx, dy) || 1;
  let nx = -dy / L;
  let ny = dx / L;
  const mx = (A.x + B.x) / 2;
  const my = (A.y + B.y) / 2;
  if ((light.x - mx) * nx + (light.y - my) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const wa = Math.max(0.6, r * A.s);
  const wb = Math.max(0.6, r * B.s);
  const quad = (fa, fb, ga, gb) => {
    ctx.beginPath();
    ctx.moveTo(A.x + nx * wa * fa, A.y + ny * wa * fa);
    ctx.lineTo(B.x + nx * wb * fb, B.y + ny * wb * fb);
    ctx.lineTo(B.x + nx * wb * gb, B.y + ny * wb * gb);
    ctx.lineTo(A.x + nx * wa * ga, A.y + ny * wa * ga);
    ctx.closePath();
  };
  quad(1, 1, -1, -1);
  ctx.fillStyle = '#12161b';
  ctx.fill();
  quad(-0.2, -0.2, -1, -1);
  ctx.fillStyle = rgba(P.cold, 0.16);
  ctx.fill();
  if (power > 0.01) {
    quad(1, 1, 0.35, 0.35);
    ctx.fillStyle = rgba(P.ember, power * 0.26);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(A.x + nx * wa * 0.62, A.y + ny * wa * 0.62);
    ctx.lineTo(B.x + nx * wb * 0.62, B.y + ny * wb * 0.62);
    ctx.lineWidth = Math.max(0.8, (wa + wb) * 0.16);
    ctx.strokeStyle = rgba(P.emberCore, clamp(power * spec * 0.55));
    ctx.stroke();
  }
}

function warmAt(p, neon) {
  const d = len(sub(neonCenter, p));
  return clamp((neon * 1.5) / (1 + d * d * 0.3));
}

// Everything behind the athlete. o: { neon, time, equipment, rack, floorLines }
export function drawGym(ctx, glow, cam, o) {
  const neon = o.neon;
  const W = cam.w;
  const H = cam.h;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  // Back wall.
  const wall = cam.polygon([[-11, 0, WALL_Z], [11, 0, WALL_Z], [11, CEIL, WALL_Z], [-11, CEIL, WALL_Z]]);
  if (wall.length) {
    const top = cam.project([0, CEIL, WALL_Z]);
    const bot = cam.project([0, 0, WALL_Z]);
    const g = ctx.createLinearGradient(0, top.y, 0, bot.y);
    g.addColorStop(0, '#040506');
    g.addColorStop(0.55, '#080a0d');
    g.addColorStop(1, '#0b0d10');
    ctx.beginPath();
    pathPoly(ctx, wall);
    ctx.fillStyle = g;
    ctx.fill();
  }

  // High windows: cold city light.
  for (const [x0, x1] of WINDOWS) {
    const q = cam.polygon([[x0, WIN_Y[0], WALL_Z], [x1, WIN_Y[0], WALL_Z], [x1, WIN_Y[1], WALL_Z], [x0, WIN_Y[1], WALL_Z]]);
    if (q.length < 3) continue;
    const t = cam.project([x0, WIN_Y[1], WALL_Z]);
    const b = cam.project([x0, WIN_Y[0], WALL_Z]);
    const g = ctx.createLinearGradient(0, t.y, 0, b.y);
    g.addColorStop(0, '#03060a');
    g.addColorStop(1, '#09121c');
    ctx.beginPath();
    pathPoly(ctx, q);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#030405';
    for (let x = x0 + 0.75; x < x1 - 0.1; x += 0.75) {
      const s = segment(cam, [x, WIN_Y[0], WALL_Z], [x, WIN_Y[1], WALL_Z]);
      if (!s) continue;
      ctx.lineWidth = Math.max(1, 0.07 * s[0].s);
      ctx.beginPath();
      ctx.moveTo(s[0].x, s[0].y);
      ctx.lineTo(s[1].x, s[1].y);
      ctx.stroke();
    }
    const tr = segment(cam, [x0, 3.55, WALL_Z], [x1, 3.55, WALL_Z]);
    if (tr) {
      ctx.lineWidth = Math.max(1, 0.06 * tr[0].s);
      ctx.beginPath();
      ctx.moveTo(tr[0].x, tr[0].y);
      ctx.lineTo(tr[1].x, tr[1].y);
      ctx.stroke();
    }
    // Window glow and the light it throws on the floor.
    glow.beginPath();
    pathPoly(glow, q);
    glow.fillStyle = rgba(P.cold, 0.035);
    glow.fill();
    const d = [0.14, -1, 0.9];
    const onFloor = (x, y) => [x + d[0] * y, 0, WALL_Z + d[2] * y];
    const patch = cam.polygon([onFloor(x0, WIN_Y[0]), onFloor(x1, WIN_Y[0]), onFloor(x1, WIN_Y[1]), onFloor(x0, WIN_Y[1])]);
    if (patch.length > 2) {
      glow.beginPath();
      pathPoly(glow, patch);
      glow.fillStyle = rgba(P.cold, 0.035);
      glow.fill();
    }
  }

  // Floor: black rubber tiles.
  const floor = cam.polygon([[-11, 0, WALL_Z], [11, 0, WALL_Z], [11, 0, 14], [-11, 0, 14]]);
  if (floor.length) {
    const far = cam.project([0, 0, WALL_Z]);
    const g = ctx.createLinearGradient(0, far.y, 0, H);
    g.addColorStop(0, '#08090b');
    g.addColorStop(1, '#020203');
    ctx.beginPath();
    pathPoly(ctx, floor);
    ctx.fillStyle = g;
    ctx.fill();
  }
  if (o.floorLines !== false) {
    ctx.strokeStyle = 'rgba(120,140,160,0.07)';
    for (let x = -10; x <= 10; x += 1) {
      const s = segment(cam, [x, 0, WALL_Z], [x, 0, 12]);
      if (!s) continue;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(s[0].x, s[0].y);
      ctx.lineTo(s[1].x, s[1].y);
      ctx.stroke();
    }
    for (let z = WALL_Z + 1; z <= 12; z += 1) {
      const s = segment(cam, [-11, 0, z], [11, 0, z]);
      if (!s) continue;
      ctx.beginPath();
      ctx.moveTo(s[0].x, s[0].y);
      ctx.lineTo(s[1].x, s[1].y);
      ctx.stroke();
    }
  }

  // Warm wash on the wall and the pool of light under the neon.
  if (neon > 0.001) {
    const wc = cam.project([0, 2.9, WALL_Z]);
    const rad = 5.5 * wc.s;
    const g = glow.createRadialGradient(wc.x, wc.y, 0, wc.x, wc.y, rad);
    g.addColorStop(0, rgba(P.ember, 0.2 * neon));
    g.addColorStop(1, rgba(P.ember, 0));
    glow.fillStyle = g;
    glow.fillRect(0, 0, W, H);
    ellipseOnFloor(glow, cam, 0, -0.45, 2.3, 1.7, P.ember, 0.42 * neon);
    ellipseOnFloor(ctx, cam, 0, -0.45, 1.5, 1.1, P.emberDeep, 0.35 * neon);
  }

  if (o.equipment !== false) drawEquipment(ctx, cam, neon);

  // Rack: back posts and top rails.
  const nl = cam.project(neonCenter);
  if (o.rack !== false) {
    for (const x of [-POST_X, POST_X]) {
      beam(ctx, cam, [x, 0, BACK_Z], [x, POST_H, BACK_Z], 0.038, nl, warmAt([x, 2.4, BACK_Z], neon) * 0.45);
      beam(ctx, cam, [x, POST_H, BACK_Z], [x, POST_H, 0], 0.035, nl, warmAt([x, POST_H, -0.5], neon));
      beam(ctx, cam, [x, 0.04, BACK_Z - 0.2], [x, 0.04, 0.2], 0.04, nl, warmAt([x, 0, -0.5], neon) * 0.5);
    }
    beam(ctx, cam, [-POST_X, POST_H, BACK_Z], [POST_X, POST_H, BACK_Z], 0.035, nl, warmAt([0, POST_H, BACK_Z], neon));
  }

  // Light cone from the tube, then the tube itself.
  if (neon > 0.001) {
    drawNeonCone(glow, cam, neon);
    drawNeonTube(ctx, glow, cam, neon, o.time || 0);
  } else {
    drawNeonTube(ctx, glow, cam, 0, 0);
  }

  if (o.rack !== false && o.rackFront !== false) drawRackFront(ctx, cam, neon);
}

export function drawRackFront(ctx, cam, neon) {
  const nl = cam.project(neonCenter);
  for (const x of [-POST_X, POST_X]) {
    beam(ctx, cam, [x, 0, 0], [x, POST_H, 0], 0.038, nl, warmAt([x, 2.4, 0], neon) * 0.45);
  }
  drawBar(ctx, cam, nl, neon);
}

export function drawBar(ctx, cam, light, power, half = POST_X + 0.04) {
  beam(ctx, cam, [-half, BAR_Y, 0], [half, BAR_Y, 0], 0.017, light, clamp(power * 1.2), 1.4);
}

function ellipseOnFloor(ctx, cam, x, z, rx, rz, color, alpha) {
  const c = cam.project([x, 0, z]);
  if (c.z < 0.1) return;
  const a = cam.project([x + rx, 0, z]);
  const f = cam.project([x, 0, z - rz]);
  const n = cam.project([x, 0, z + rz]);
  const sx = Math.abs(a.x - c.x);
  const sy = Math.max(1, Math.abs(n.y - f.y) / 2);
  const cy = (n.y + f.y) / 2;
  ctx.save();
  ctx.translate(c.x, cy);
  ctx.scale(1, sy / sx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, sx);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, sx, 0, TAU);
  ctx.fill();
  ctx.restore();
}
export { ellipseOnFloor };

function drawNeonCone(g, cam, neon) {
  const pts = [];
  for (const x of [-NEON.half, NEON.half]) {
    for (const z of [NEON.z - 0.05, NEON.z + 0.05]) pts.push(cam.project([x, NEON.y - 0.02, z]));
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    pts.push(cam.project([Math.cos(a) * 1.95, 0, -0.45 + Math.sin(a) * 1.4]));
  }
  const vis = pts.filter((p) => p.z > 0.1);
  if (vis.length < 3) return;
  const top = cam.project([0, NEON.y, NEON.z]);
  const bot = cam.project([0, 0, -0.45]);
  for (const [shrink, a] of [[1, 0.1], [0.82, 0.1], [0.62, 0.1]]) {
    const cx = (top.x + bot.x) / 2;
    const poly = hull(vis.map((p) => ({ x: cx + (p.x - cx) * shrink, y: p.y })));
    const gr = g.createLinearGradient(0, top.y, 0, bot.y);
    gr.addColorStop(0, rgba(P.emberHot, a * 2.2 * neon));
    gr.addColorStop(0.5, rgba(P.ember, a * 0.9 * neon));
    gr.addColorStop(1, rgba(P.ember, a * 0.35 * neon));
    g.beginPath();
    pathPoly(g, poly);
    g.fillStyle = gr;
    g.fill();
  }
}

function drawNeonTube(ctx, g, cam, neon, time) {
  const s = segment(cam, [-NEON.half, NEON.y, NEON.z], [NEON.half, NEON.y, NEON.z]);
  if (!s) return;
  const [A, B] = s;
  const scale = (A.s + B.s) / 2;
  // Wires and housing, visible even when the tube is off.
  for (const x of [-NEON.half * 0.8, NEON.half * 0.8]) {
    const w = segment(cam, [x, NEON.y + 0.05, NEON.z], [x, CEIL, NEON.z]);
    if (!w) continue;
    ctx.strokeStyle = 'rgba(90,100,112,0.35)';
    ctx.lineWidth = Math.max(0.6, 0.006 * scale);
    ctx.beginPath();
    ctx.moveTo(w[0].x, w[0].y);
    ctx.lineTo(w[1].x, w[1].y);
    ctx.stroke();
  }
  const hs = segment(cam, [-NEON.half - 0.04, NEON.y + 0.045, NEON.z], [NEON.half + 0.04, NEON.y + 0.045, NEON.z]);
  if (hs) {
    ctx.strokeStyle = '#15181c';
    ctx.lineWidth = Math.max(1, 0.05 * scale);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(hs[0].x, hs[0].y);
    ctx.lineTo(hs[1].x, hs[1].y);
    ctx.stroke();
  }
  const hum = neon * (1 + 0.025 * Math.sin(time * 37) + 0.015 * Math.sin(time * 11.3));
  ctx.lineCap = 'round';
  ctx.strokeStyle = neon > 0.01 ? rgba(P.ember, clamp(hum)) : '#1c1a19';
  ctx.lineWidth = Math.max(1.5, 0.045 * scale);
  ctx.beginPath();
  ctx.moveTo(A.x, A.y);
  ctx.lineTo(B.x, B.y);
  ctx.stroke();
  if (neon > 0.01) {
    ctx.strokeStyle = rgba(P.emberCore, clamp(hum));
    ctx.lineWidth = Math.max(1, 0.018 * scale);
    ctx.stroke();
    g.lineCap = 'round';
    for (const [w, a] of [[0.5, 0.55], [0.2, 0.9]]) {
      g.strokeStyle = rgba(P.ember, a * hum);
      g.lineWidth = w * scale;
      g.beginPath();
      g.moveTo(A.x, A.y);
      g.lineTo(B.x, B.y);
      g.stroke();
    }
    const c = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    const r = 2.4 * scale;
    const halo = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
    halo.addColorStop(0, rgba(P.emberHot, 0.45 * hum));
    halo.addColorStop(0.3, rgba(P.ember, 0.22 * hum));
    halo.addColorStop(1, rgba(P.ember, 0));
    g.fillStyle = halo;
    g.fillRect(c.x - r, c.y - r, r * 2, r * 2);
    // Its reflection in the rubber floor.
    const m = segment(cam, [-NEON.half, -NEON.y, NEON.z], [NEON.half, -NEON.y, NEON.z]);
    const horizon = cam.project([0, 0, NEON.z]);
    if (m && m[0].y > horizon.y) {
      g.strokeStyle = rgba(P.ember, 0.22 * hum);
      g.lineWidth = 0.35 * scale;
      g.beginPath();
      g.moveTo(m[0].x, m[0].y);
      g.lineTo(m[1].x, m[1].y);
      g.stroke();
    }
  }
}

function drawEquipment(ctx, cam, neon) {
  const items = [
    { z: -1.0, draw: () => {
      box(ctx, cam, [-2.75, 0.38, -1.0, 1.3, 0.1, 0.32], neon);
      box(ctx, cam, [-3.25, 0, -1.0, 0.07, 0.38, 0.26], neon);
      box(ctx, cam, [-2.25, 0, -1.0, 0.07, 0.38, 0.26], neon);
    } },
    { z: -1.9, draw: () => box(ctx, cam, [2.55, 0, -1.9, 0.62, 0.62, 0.5], neon) },
    { z: -4.5, draw: () => {
      box(ctx, cam, [3.5, 0, -4.55, 2.7, 0.72, 0.5], neon);
      for (let i = 0; i < 8; i++) {
        const x = 2.35 + i * 0.33;
        ball(ctx, cam, [x, 0.84, -4.42], 0.1 + i * 0.006, neon);
      }
    } },
    { z: -4.9, draw: () => {
      for (const [x, r] of [[-4.9, 0.23], [-4.55, 0.23], [-4.25, 0.17], [-4.0, 0.13]]) ball(ctx, cam, [x, r, -4.95], r, neon);
    } },
    { z: -2.6, draw: () => {
      for (const [x, r] of [[1.55, 0.12], [1.83, 0.1], [2.1, 0.13]]) ball(ctx, cam, [x, r, -2.6], r, neon);
    } },
    { z: -3.0, draw: () => {
      const a = cam.project([-3.7, 0.85, -3.0]);
      const b = cam.project([-3.7, 2.15, -3.0]);
      if (a.z > 0.2 && b.z > 0.2) {
        ctx.beginPath();
        pathCapsule(ctx, a.x, a.y, 0.2 * a.s, b.x, b.y, 0.2 * b.s);
        ctx.fillStyle = '#0b0c0e';
        ctx.fill();
        const w = warmAt([-3.7, 1.6, -3.0], neon);
        ctx.strokeStyle = rgba(P.ember, w * 0.25);
        ctx.lineWidth = Math.max(1, 0.012 * a.s);
        ctx.stroke();
        const c = segment(cam, [-3.7, 2.15, -3.0], [-3.7, CEIL, -3.0]);
        if (c) {
          ctx.strokeStyle = 'rgba(80,90,100,0.4)';
          ctx.lineWidth = Math.max(1, 0.012 * a.s);
          ctx.beginPath();
          ctx.moveTo(c[0].x, c[0].y);
          ctx.lineTo(c[1].x, c[1].y);
          ctx.stroke();
        }
      }
    } },
  ];
  items.sort((a, b) => a.z - b.z);
  for (const it of items) it.draw();
}

// Dust hanging in a light beam. Positions drift slowly with time; brightness comes from the beam.
export class Dust {
  constructor(count, seed, [x0, x1], [y0, y1], [z0, z1]) {
    const r = rng(seed);
    this.p = [];
    for (let i = 0; i < count; i++) {
      this.p.push({
        x: lerp(x0, x1, r()),
        y: lerp(y0, y1, r()),
        z: lerp(z0, z1, r()),
        a: r() * TAU,
        b: r() * TAU,
        sp: 0.5 + r(),
        size: 0.6 + r() * 0.9,
      });
    }
    this.y0 = y0;
    this.h = y1 - y0;
  }

  draw(ctx, cam, time, beamFn, strength, color = P.emberCore, focus = 3) {
    if (strength < 0.01) return;
    const img = sprite(color, 0.15);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const d of this.p) {
      const y = this.y0 + ((((d.y - this.y0 + time * 0.035 * d.sp) % this.h) + this.h) % this.h);
      const p = [d.x + Math.sin(time * 0.13 * d.sp + d.a) * 0.16, y, d.z + Math.cos(time * 0.1 * d.sp + d.b) * 0.16];
      const b = beamFn(p) * strength;
      if (b < 0.015) continue;
      const q = cam.project(p);
      if (q.z < 0.25) continue;
      let r = Math.max(0.7, 0.0042 * q.s * d.size);
      const blur = Math.abs(q.z - focus) * 0.0025 * q.s;
      r += blur;
      const a = b * Math.min(1, 2.2 / (1 + r * 0.35));
      ctx.globalAlpha = clamp(a);
      ctx.drawImage(img, q.x - r * 1.6, q.y - r * 1.6, r * 3.2, r * 3.2);
    }
    ctx.restore();
  }
}
