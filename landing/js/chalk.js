// Scene 2, close-up in slow motion: hands plunge into a bowl of chalk, rise white,
// clap, and a cloud of magnesia bursts in the light. Drawn in screen space.
import { lerp, clamp, smooth, easeInOut, easeOut, range, rng, sprite, rgba, pathCapsule, makeCanvas, fitCanvas, TAU } from './math.js';
import { P } from './palette.js';
import { Rim } from './rim.js';
import { Hands3D } from './hands3d.js';

const CLAP = 0.6;

// Hand pointing down (+y), wrist at the origin, unit = hand length ~0.2.
const FINGERS = [
  { x: -0.034, len: 0.072, r: 0.0105, spread: -0.12 },
  { x: -0.012, len: 0.086, r: 0.0112, spread: -0.04 },
  { x: 0.011, len: 0.083, r: 0.011, spread: 0.03 },
  { x: 0.032, len: 0.066, r: 0.0098, spread: 0.11 },
];

function handPaths(curl) {
  const arm = new Path2D();
  pathCapsule(arm, 0, -0.62, 0.068, 0, 0, 0.038);
  const palm = new Path2D();
  palm.moveTo(-0.036, 0);
  palm.bezierCurveTo(-0.05, 0.03, -0.05, 0.08, -0.044, 0.104);
  palm.lineTo(0.042, 0.104);
  palm.bezierCurveTo(0.05, 0.08, 0.05, 0.03, 0.036, 0);
  palm.closePath();
  const fingers = new Path2D();
  for (const f of FINGERS) {
    const l = f.len * (1 - 0.35 * curl);
    pathCapsule(fingers, f.x, 0.098, f.r * 1.08, f.x + Math.sin(f.spread) * l, 0.098 + Math.cos(f.spread) * l, f.r * 0.85);
  }
  const thumb = new Path2D();
  pathCapsule(thumb, 0.036, 0.03, 0.016, 0.062 - 0.012 * curl, 0.094, 0.011);
  return { arm, palm, fingers, thumb };
}

export class ChalkScene {
  constructor() {
    const r = rng(42);
    this.puffs = [];
    for (let i = 0; i < 110; i++) {
      const a = r() * TAU;
      this.puffs.push({ a, v: 0.12 + 1.35 * Math.pow(r(), 1.5), size: 0.05 + 0.13 * r(), rise: r(), spin: r() * TAU, alpha: 0.5 + 0.5 * r() });
    }
    this.mids = [];
    for (let i = 0; i < 260; i++) {
      this.mids.push({ a: r() * TAU, v: 0.1 + 1.6 * Math.pow(r(), 1.3), size: 0.012 + 0.03 * r(), rise: r(), spin: r() * TAU });
    }
    this.grains = [];
    for (let i = 0; i < 420; i++) {
      this.grains.push({ a: r() * TAU, v: 0.3 + 2.4 * Math.pow(r(), 0.9), size: 0.6 + 1.6 * r(), fall: 0.1 + 0.5 * r() });
    }
    this.dip = [];
    for (let i = 0; i < 90; i++) this.dip.push({ a: -Math.PI * r(), v: 0.05 + 0.3 * r(), size: 0.01 + 0.03 * r(), side: r() < 0.5 ? -1 : 1 });
    this.lumps = [];
    for (let i = 0; i < 70; i++) this.lumps.push({ x: r() * 2 - 1, y: r() * 2 - 1, s: 0.02 + 0.05 * r(), g: 0.75 + 0.25 * r() });
    this.C = makeCanvas();
    this.Rz = makeCanvas();
    this.rim = new Rim();
    this.hands3d = new Hands3D();
  }

  layout(W, H) {
    const portrait = H > W;
    const U = portrait ? Math.min(H * 0.62, W * 1.25) : Math.min(H, W * 0.8);
    const cx = W / 2;
    const bowlY = portrait ? H * 0.74 : H * 0.85;
    const rx = U * (portrait ? 0.5 : 0.6);
    const ry = rx * 0.3;
    return { U, cx, bowlY, rx, ry, clapY: portrait ? H * 0.4 : H * 0.36, portrait };
  }

  // flush() puts what was painted on the glow layer onto the picture and hands back a clean
  // glow layer. With it, and a GPU, the bowl and the hands are drawn in 3D.
  draw(ctx, glow, W, H, t, time, flush) {
    fitCanvas(this.C, W / 3, H / 3);
    fitCanvas(this.Rz, W / 4, H / 4);
    if (flush && this.hands3d.ok) return this.draw3D(ctx, glow, W, H, t, flush);
    const L = this.layout(W, H);
    const { U, cx, bowlY, rx, ry } = L;

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    // Slow push-in.
    const zoom = lerp(1, 1.1, smooth(t));
    ctx.save();
    ctx.translate(cx, bowlY * 0.7);
    ctx.scale(zoom, zoom);
    ctx.translate(-cx, -bowlY * 0.7);

    this.drawBeam(glow, L, W, H, 1);

    // Bowl: inner wall, chalk heap.
    ctx.beginPath();
    ctx.ellipse(cx, bowlY, rx, ry, 0, 0, TAU);
    const inner = ctx.createLinearGradient(0, bowlY - ry, 0, bowlY + ry);
    inner.addColorStop(0, '#1d2228');
    inner.addColorStop(1, '#07090b');
    ctx.fillStyle = inner;
    ctx.fill();
    const sY = bowlY + ry * 0.12;
    const srx = rx * 0.93;
    const sry = ry * 0.84;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, sY, srx, sry, 0, 0, TAU);
    ctx.clip();
    const heap = ctx.createRadialGradient(cx + rx * 0.1, sY - sry * 0.5, 0, cx, sY, srx);
    heap.addColorStop(0, '#f4f1ea');
    heap.addColorStop(0.45, '#cfcbc3');
    heap.addColorStop(1, '#55534f');
    ctx.fillStyle = heap;
    ctx.fillRect(cx - srx, sY - sry, srx * 2, sry * 2);
    for (const l of this.lumps) {
      const x = cx + l.x * srx * 0.9;
      const y = sY + l.y * sry * 0.8;
      const s = l.s * U * 0.5;
      ctx.beginPath();
      ctx.ellipse(x, y, s, s * 0.45, 0, 0, TAU);
      const lg = ctx.createLinearGradient(0, y - s * 0.45, 0, y + s * 0.45);
      lg.addColorStop(0, `rgba(255,252,245,${0.28 * l.g})`);
      lg.addColorStop(1, 'rgba(60,58,55,0.12)');
      ctx.fillStyle = lg;
      ctx.fill();
    }
    ctx.restore();

    // Hands.
    this.drawHands(ctx, L, t, sY, sry);

    // Front of the bowl, over the sunk fingers: cold steel with a warm highlight.
    ctx.beginPath();
    ctx.ellipse(cx, bowlY, rx, ry, 0, 0, Math.PI);
    ctx.ellipse(cx, bowlY + U * 0.17, rx * 0.8, ry * 0.7, 0, Math.PI, 0, true);
    ctx.closePath();
    const body = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
    body.addColorStop(0, '#050607');
    body.addColorStop(0.22, '#1a1f25');
    body.addColorStop(0.34, '#6b7682');
    body.addColorStop(0.4, '#232a31');
    body.addColorStop(0.7, '#101317');
    body.addColorStop(0.86, rgba(P.ember, 0.45));
    body.addColorStop(1, '#050607');
    ctx.fillStyle = body;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, bowlY, rx, ry, 0, 0, TAU);
    ctx.lineWidth = Math.max(2, U * 0.012);
    const rim = ctx.createLinearGradient(cx - rx, bowlY - ry, cx + rx, bowlY + ry);
    rim.addColorStop(0, '#39424c');
    rim.addColorStop(0.5, P.emberHot);
    rim.addColorStop(0.62, '#8a97a5');
    rim.addColorStop(1, '#20262c');
    ctx.strokeStyle = rim;
    ctx.stroke();

    this.drawDipPuff(ctx, L, t, sY);
    ctx.restore();

    // Explosion on top of everything, not zoomed (it already grows).
    this.drawCloud(ctx, glow, W, H, L, t);
  }

  // Light from above: a soft beam falling on the bowl.
  drawBeam(glow, L, W, H, power) {
    const { U, cx, bowlY, rx, ry } = L;
    const src = { x: cx + U * 0.18, y: -U * 0.5 };
    const beamG = glow.createLinearGradient(0, 0, 0, bowlY);
    beamG.addColorStop(0, rgba(P.emberHot, 0.26 * power));
    beamG.addColorStop(1, rgba(P.ember, 0.1 * power));
    glow.fillStyle = beamG;
    glow.beginPath();
    glow.moveTo(src.x - U * 0.05, src.y);
    glow.lineTo(src.x + U * 0.05, src.y);
    glow.lineTo(cx + rx * 1.15, bowlY);
    glow.lineTo(cx - rx * 1.15, bowlY);
    glow.closePath();
    glow.fill();
    const pool = glow.createRadialGradient(cx, bowlY + ry * 0.6, 0, cx, bowlY + ry * 0.6, rx * 1.8);
    pool.addColorStop(0, rgba(P.ember, 0.35 * power));
    pool.addColorStop(1, rgba(P.ember, 0));
    glow.fillStyle = pool;
    glow.fillRect(0, 0, W, H);
  }

  // The same scene with the bowl, the chalk and the hands rendered in 3D. The beam goes
  // behind them so it does not wash out their shading; the puffs and the cloud stay on top.
  draw3D(ctx, glow, W, H, t, flush) {
    const h3 = this.hands3d;
    const L = h3.layout(W, H, t);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    this.drawBeam(glow, L, W, H, 1);
    glow = flush();
    const fade = 1 - range(t, CLAP + 0.02, CLAP + 0.12);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // While the hands dissolve in the cloud two pictures are needed: each gets half the pixels.
    const share = fade > 0 && fade < 1 ? 0.5 : 1;
    if (fade < 1) ctx.drawImage(h3.render(W, H, t, false, share), 0, 0, W, H);
    if (fade > 0) {
      ctx.globalAlpha = fade;
      ctx.drawImage(h3.render(W, H, t, true, share), 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    // Bright chalk blooms a little, and a thin veil of the beam hangs in front.
    glow.globalAlpha = 0.07;
    glow.drawImage(h3.render(W, H, t, fade > 0.5, share), 0, 0, W, H);
    glow.globalAlpha = 1;
    this.drawBeam(glow, L, W, H, 0.1);
    this.drawDipPuff(ctx, L, t, L.sY);
    this.drawCloud(ctx, glow, W, H, L, t);
  }

  handState(L, t, side) {
    const { U, cx, clapY } = L;
    const dipX = cx + side * U * (L.portrait ? 0.2 : 0.25);
    const surface = L.bowlY + L.ry * 0.12;
    const down = easeInOut(range(t, 0.04, 0.32));
    const up = easeInOut(range(t, 0.38, 0.53));
    const clap = easeOut(range(t, 0.51, CLAP));
    const k = U * (L.portrait ? 1.65 : 2.2);
    let x = lerp(dipX + side * U * 0.3, dipX, down);
    let y = lerp(-U * 0.45, surface - 0.13 * k, down);
    let ang = side * lerp(0.5, 0.3, down);
    x = lerp(x, cx + side * U * 0.26, up);
    y = lerp(y, clapY - 0.1 * k, up);
    ang = lerp(ang, side * 0.35, up);
    // The clap: each hand turns its palm inward (seen edge-on, it narrows) and they meet.
    x = lerp(x, cx + side * 0.016 * k, clap);
    ang = lerp(ang, side * 0.1, clap);
    y = lerp(y, clapY - 0.09 * k, clap);
    const sx = lerp(1, 0.3, easeInOut(range(t, 0.47, CLAP)));
    const curl = lerp(0.1, 0.45, range(t, 0.3, 0.36)) * (1 - up) + up * 0.05;
    const coat = smooth(range(t, 0.3, 0.4));
    return { x, y, ang, k, sx, curl, coat, sunk: t > 0.25 && t < 0.45, surface };
  }

  drawHands(ctx, L, t, sY, sry) {
    if (t > CLAP + 0.12) return;
    const fade = 1 - range(t, CLAP + 0.02, CLAP + 0.12);
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const base = ctx.getTransform();
    const m = this.rim.begin(W, H);
    const states = [];
    for (const side of [-1, 1]) {
      const h = this.handState(L, t, side);
      states.push(h);
      const paths = handPaths(h.curl);
      {
        const hh = h;
        for (const c of [ctx, m]) {
          c.save();
          c.setTransform(base);
          if (hh.sunk) {
            c.beginPath();
            c.rect(-W, -1e4, W * 4, hh.surface + 1e4);
            c.clip();
          }
          c.translate(hh.x, hh.y);
          c.rotate(hh.ang);
          if (side > 0) c.scale(-1, 1);
          c.scale(hh.k * hh.sx, hh.k);
          c.globalAlpha = fade;
          if (c === ctx) this.paintHand(c, paths, hh);
          else for (const part of [paths.arm, paths.palm, paths.fingers, paths.thumb]) c.fill(part);
          c.restore();
        }
      }
    }
    // Warm light from above on the skin, then the rim on the upper edges.
    this.rim.fill(ctx, (r) => {
      const g = r.createLinearGradient(0, 0, 0, L.bowlY);
      g.addColorStop(0, 'rgba(60,28,14,0.05)');
      g.addColorStop(0.45, 'rgba(140,66,30,0.38)');
      g.addColorStop(0.8, 'rgba(110,52,26,0.32)');
      g.addColorStop(1, 'rgba(40,20,12,0.2)');
      r.fillStyle = g;
      r.fillRect(0, 0, W, H);
    }, fade);
    this.rim.apply(ctx, {
      lx: 0.25,
      ly: -0.97,
      wrap: 0.001 * L.U,
      reach: 0.009 * L.U,
      power: fade,
      halo: 0.7,
      paint: (r) => {
        const g = r.createLinearGradient(0, 0, 0, L.bowlY);
        g.addColorStop(0, P.emberDeep);
        g.addColorStop(0.4, P.ember);
        g.addColorStop(0.75, P.emberHot);
        g.addColorStop(1, P.emberCore);
        r.fillStyle = g;
        r.fillRect(0, 0, W, H);
      },
    });
  }

  // Dark hand; after the dip, chalk on the fingertips fading towards the knuckles.
  paintHand(ctx, p, h) {
    ctx.fillStyle = P.skin;
    for (const part of [p.arm, p.palm, p.fingers, p.thumb]) ctx.fill(part);
    if (h.coat > 0.01) {
      const g = ctx.createLinearGradient(0, 0.08, 0, 0.19);
      g.addColorStop(0, rgba(P.chalk, 0.04 * h.coat));
      g.addColorStop(1, rgba(P.chalk, 0.5 * h.coat));
      ctx.fillStyle = g;
      ctx.fill(p.fingers);
      ctx.fill(p.thumb);
      const pg = ctx.createLinearGradient(0, 0, 0, 0.11);
      pg.addColorStop(0, rgba(P.chalk, 0.02 * h.coat));
      pg.addColorStop(1, rgba(P.chalk, 0.22 * h.coat));
      ctx.fillStyle = pg;
      ctx.fill(p.palm);
    }
  }

  drawDipPuff(ctx, L, t, sY) {
    const tau = range(t, 0.27, 0.62);
    if (tau <= 0 || tau >= 1) return;
    const img = sprite(P.chalk, 0.1);
    for (const d of this.dip) {
      const x0 = L.cx + d.side * L.U * 0.13;
      const sp = (1 - Math.exp(-3 * tau)) / 3;
      const x = x0 + Math.cos(d.a) * d.v * L.U * sp * 1.6;
      const y = sY + Math.sin(d.a) * d.v * L.U * sp * 0.9 - tau * L.U * 0.05;
      const r = d.size * L.U * (1 + 2.5 * tau);
      ctx.globalAlpha = 0.28 * (1 - tau) * range(tau, 0, 0.05);
      ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }

  drawCloud(ctx, glow, W, H, L, t) {
    const tau = range(t, CLAP - 0.005, 1);
    if (tau <= 0) return;
    const { U, cx, clapY } = L;
    const T = Math.pow(tau, 0.85);
    const c = this.C.getContext('2d');
    const sx = this.C.width / W;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, this.C.width, this.C.height);
    c.setTransform(sx, 0, 0, sx, 0, 0);
    const puff = sprite('#ffffff', 0.05);
    const ox = cx;
    const oy = clapY;
    const spread = (v, k) => (v * (1 - Math.exp(-k * T))) / k;
    const fadeIn = range(tau, 0, 0.03);
    for (const p of this.puffs) {
      const d = spread(p.v, 2.1) * U;
      const x = ox + Math.cos(p.a) * d * 1.45 + Math.sin(p.spin + T * 2) * 0.05 * U * T;
      const y = oy + Math.sin(p.a) * d * 0.8 - T * U * 0.12 * p.rise;
      const r = p.size * U * (0.6 + 3.2 * T);
      c.globalAlpha = 0.34 * p.alpha * (1 - 0.45 * T) * fadeIn;
      c.drawImage(puff, x - r, y - r, r * 2, r * 2);
    }
    for (const p of this.mids) {
      const d = spread(p.v, 2.6) * U;
      const x = ox + Math.cos(p.a) * d * 1.5 + Math.cos(p.spin + T * 3) * 0.04 * U * T;
      const y = oy + Math.sin(p.a) * d * 0.85 - T * U * 0.08 * p.rise;
      const r = p.size * U * (1 + 2.4 * T);
      c.globalAlpha = 0.4 * (1 - 0.5 * T) * fadeIn;
      c.drawImage(puff, x - r, y - r, r * 2, r * 2);
    }
    // Light it: warm where the beam comes from, cool steel-grey underneath.
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-atop';
    const tint = c.createLinearGradient(0, 0, 0, this.C.height);
    tint.addColorStop(0, P.emberCore);
    tint.addColorStop(0.45, '#f1eee8');
    tint.addColorStop(1, '#8d949b');
    c.fillStyle = tint;
    c.fillRect(0, 0, this.C.width, this.C.height);
    ctx.drawImage(this.C, 0, 0, W, H);

    // Light rays visible only inside the chalk.
    const z = this.Rz.getContext('2d');
    const zs = this.Rz.width / W;
    z.setTransform(1, 0, 0, 1, 0, 0);
    z.globalCompositeOperation = 'source-over';
    z.clearRect(0, 0, this.Rz.width, this.Rz.height);
    z.setTransform(zs, 0, 0, zs, 0, 0);
    const src = { x: cx + U * 0.25, y: -U * 0.6 };
    for (let i = 0; i < 7; i++) {
      const a = lerp(-0.55, 0.45, i / 6) + Math.sin(i * 7.1) * 0.04;
      const w = 0.02 + 0.03 * ((i * 37) % 5) / 5;
      const len = U * 3;
      const ex = src.x + Math.sin(a) * len;
      const ey = src.y + Math.cos(a) * len;
      const g = z.createLinearGradient(src.x, src.y, ex, ey);
      g.addColorStop(0, rgba(P.emberHot, 0.9));
      g.addColorStop(0.5, rgba(P.ember, 0.5));
      g.addColorStop(1, rgba(P.ember, 0));
      z.fillStyle = g;
      z.beginPath();
      z.moveTo(src.x, src.y);
      z.lineTo(ex + Math.cos(a) * w * len, ey - Math.sin(a) * w * len);
      z.lineTo(ex - Math.cos(a) * w * len, ey + Math.sin(a) * w * len);
      z.closePath();
      z.fill();
    }
    z.setTransform(1, 0, 0, 1, 0, 0);
    z.globalCompositeOperation = 'destination-in';
    z.drawImage(this.C, 0, 0, this.Rz.width, this.Rz.height);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.55 * (1 - 0.3 * T);
    ctx.drawImage(this.Rz, 0, 0, W, H);

    // Fine grains with short slow-motion streaks.
    ctx.globalAlpha = 1;
    ctx.lineCap = 'round';
    for (const g of this.grains) {
      const d = spread(g.v, 1.6) * U;
      const x = ox + Math.cos(g.a) * d * 1.5;
      const y = oy + Math.sin(g.a) * d * 0.9 + g.fall * U * T * T * 0.6;
      const vx = Math.cos(g.a) * g.v * Math.exp(-1.6 * T) * 1.5;
      const vy = Math.sin(g.a) * g.v * Math.exp(-1.6 * T) * 0.9 + g.fall * T * 1.2;
      const st = 0.012 * U;
      ctx.strokeStyle = rgba(y < oy ? P.emberCore : P.chalk, 0.75 * (1 - T) * fadeIn);
      ctx.lineWidth = g.size * (W / 1400 + 0.5);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - vx * st, y - vy * st);
      ctx.stroke();
    }

    // The clap: one flash.
    const flash = (1 - range(tau, 0, 0.1)) * fadeIn;
    if (flash > 0.01) {
      const r = U * 0.9;
      const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, r);
      g.addColorStop(0, rgba('#ffffff', 0.85 * flash));
      g.addColorStop(0.25, rgba(P.emberHot, 0.4 * flash));
      g.addColorStop(1, rgba(P.ember, 0));
      ctx.fillStyle = g;
      ctx.fillRect(ox - r, oy - r, r * 2, r * 2);
    }
    ctx.restore();
  }
}
