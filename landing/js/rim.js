// Backlight for any silhouette: draw the shape into the mask, then apply() cuts the
// edge facing the light out of it, colours it and adds a soft halation around it.
import { makeCanvas, fitCanvas, clamp, TAU } from './math.js';

export class Rim {
  constructor() {
    this.M = makeCanvas();
    this.E = makeCanvas();
    this.R = makeCanvas();
    this.G = makeCanvas();
  }

  // Returns the cleared mask context; fill the silhouette in white on it.
  begin(W, H) {
    for (const c of [this.M, this.E, this.R]) fitCanvas(c, W, H);
    fitCanvas(this.G, W / 4, H / 4);
    this.W = W;
    this.H = H;
    const m = this.M.getContext('2d');
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.globalCompositeOperation = 'source-over';
    m.clearRect(0, 0, W, H);
    m.fillStyle = '#fff';
    return m;
  }

  // Paints the masked silhouette (e.g. a warm sheen) onto ctx. Call before apply().
  fill(ctx, paint, alpha = 1) {
    const { W, H } = this;
    const r = this.R.getContext('2d');
    r.setTransform(1, 0, 0, 1, 0, 0);
    r.globalCompositeOperation = 'source-over';
    r.clearRect(0, 0, W, H);
    r.drawImage(this.M, 0, 0);
    r.globalCompositeOperation = 'source-in';
    paint(r);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.drawImage(this.R, 0, 0);
    ctx.restore();
  }

  // light: unit screen direction towards the light. wrap: rim width all around (px).
  // reach: extra width on the side facing the light (px). paint(ctx): fills the rim colour.
  apply(ctx, { lx, ly, wrap, reach, paint, power = 1, halo = 0.85 }) {
    const { W, H } = this;
    const e = this.E.getContext('2d');
    e.setTransform(1, 0, 0, 1, 0, 0);
    e.globalCompositeOperation = 'source-over';
    e.clearRect(0, 0, W, H);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const k = wrap + reach * Math.pow(Math.max(0, dx * lx + dy * ly), 2);
      e.globalCompositeOperation = i === 0 ? 'source-over' : 'destination-in';
      e.drawImage(this.M, -k * dx, -k * dy);
    }
    const r = this.R.getContext('2d');
    r.setTransform(1, 0, 0, 1, 0, 0);
    r.globalCompositeOperation = 'source-over';
    r.clearRect(0, 0, W, H);
    r.drawImage(this.M, 0, 0);
    r.globalCompositeOperation = 'destination-out';
    r.drawImage(this.E, 0, 0);
    r.globalCompositeOperation = 'source-in';
    paint(r);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(power);
    ctx.drawImage(this.R, 0, 0);
    const g = this.G.getContext('2d');
    g.clearRect(0, 0, this.G.width, this.G.height);
    g.drawImage(this.R, 0, 0, this.G.width, this.G.height);
    ctx.globalAlpha = clamp(power * halo);
    ctx.drawImage(this.G, 0, 0, W, H);
    ctx.restore();
  }
}
