// Scene 2 in real 3D. The bowl, the chalk and the two hands with their forearms are one
// small scene described by distance functions and ray-marched on the GPU, with a key
// light from the neon, a cold side light, soft shadows and contact shading. The result
// is a transparent image the film draws like any other layer.
//
// Only one hand is modelled: the scene is symmetric, so space is folded on x = 0.
import { Camera, add, sub, mul, dot, norm, cross, mix, lerp, clamp, smooth, easeInOut, easeOut, range, makeCanvas, fitCanvas } from './math.js';

const CLAP = 0.6;
const PRIMS = 25;
const RIM = 0.25; // bowl radius at the rim, metres
const GPU_MS = 7; // GPU time the scene may take per frame

// Local hand frame: origin at the wrist, x to the thumb, y along the fingers, z out of
// the back of the hand. c: where the metacarpal starts, k: knuckle, len: three phalanges,
// r: radius at each joint and at the tip.
const FINGERS = [
  { c: [0.017, 0.010, 0.001], k: [0.0300, 0.098, 0.002], len: [0.040, 0.024, 0.020], r: [0.0102, 0.0090, 0.0081, 0.0071], fan: 0.11, gain: 0.92 },
  { c: [0.006, 0.008, 0.002], k: [0.0085, 0.104, 0.004], len: [0.044, 0.028, 0.021], r: [0.0105, 0.0093, 0.0084, 0.0073], fan: 0.02, gain: 1 },
  { c: [-0.006, 0.008, 0.001], k: [-0.0125, 0.099, 0.002], len: [0.041, 0.026, 0.020], r: [0.0100, 0.0088, 0.0080, 0.0070], fan: -0.07, gain: 1.06 },
  { c: [-0.018, 0.011, -0.001], k: [-0.0315, 0.088, -0.002], len: [0.032, 0.019, 0.018], r: [0.0088, 0.0077, 0.0070, 0.0062], fan: -0.17, gain: 1.14 },
];

// Fills A (start point, start radius) and B (axis, radius change) for the 25 round cones
// of one arm: 0-2 forearm, 3 upper arm, 4-7 metacarpals, 8-9 palm pads, 10-12 thumb,
// 13-24 fingers.
function buildHand(curl, spread, tuck, elbow, shoulder, A, B) {
  let i = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  const pts = [];
  const put = (a, ra, b, rb) => {
    A.set([a[0], a[1], a[2], ra], i * 4);
    B.set([b[0] - a[0], b[1] - a[1], b[2] - a[2], rb - ra], i * 4);
    if (i >= 4) pts.push([a, ra], [b, rb]);
    i++;
  };
  // Two bones side by side make the flat wrist; a third cone is the muscle below the elbow.
  put([0.0125, 0.006, 0], 0.0185, [elbow[0] + 0.012, elbow[1], elbow[2]], 0.035);
  put([-0.0125, 0.006, 0], 0.0185, [elbow[0] - 0.012, elbow[1], elbow[2]], 0.033);
  put(add(mul(elbow, 0.36), [0.012, 0, 0.007]), 0.024, add(mul(elbow, 0.8), [0.016, 0, 0.012]), 0.036);
  put(elbow, 0.043, shoulder, 0.062);
  for (const f of FINGERS) put(f.c, 0.0135, f.k, f.r[0] * 1.12);

  // The thumb opens away from the palm, closes across it (curl) or lies along the index (tuck).
  const thumb = (open, closed, tucked) => norm(mix(mix(open, closed, curl), tucked, tuck));
  const cmc = [0.021, 0.02, -0.008];
  const mcp = add(cmc, mul(thumb([0.7, 0.66, -0.28], [0.42, 0.8, -0.44], [0.4, 0.9, -0.14]), 0.044));
  put([0.013, 0.024, -0.011], 0.0185, mcp, 0.0142);
  put([-0.022, 0.02, -0.008], 0.0135, [-0.03, 0.072, -0.006], 0.0108);
  put(cmc, 0.015, mcp, 0.0128);
  const ip = add(mcp, mul(thumb([0.48, 0.86, -0.16], [0.1, 0.9, -0.42], [0.16, 0.98, -0.06]), 0.033));
  put(mcp, 0.0122, ip, 0.0104);
  put(ip, 0.0104, add(ip, mul(thumb([0.36, 0.93, -0.08], [-0.15, 0.85, -0.5], [0.08, 0.99, -0.04]), 0.027)), 0.0088);

  for (const f of FINGERS) {
    const c = curl * f.gain;
    const fan = f.fan * spread;
    let th = 0;
    let p = f.k;
    const rest = 1 - tuck;
    const bend = [0.1 * rest + 1.15 * c, 0.18 * rest + 1.5 * c, 0.1 * rest + 0.9 * c];
    for (let j = 0; j < 3; j++) {
      th += bend[j];
      const q = add(p, mul([Math.sin(fan) * Math.cos(th), Math.cos(fan) * Math.cos(th), -Math.sin(th)], f.len[j]));
      put(p, f.r[j], q, f.r[j + 1]);
      p = q;
    }
  }
  for (const [q] of pts) {
    cx += q[0];
    cy += q[1];
    cz += q[2];
  }
  const c = [cx / pts.length, cy / pts.length, cz / pts.length];
  let r = 0;
  for (const [q, rad] of pts) r = Math.max(r, Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) + rad);
  return [c[0], c[1], c[2], r + 0.004];
}

const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 uRes;
uniform vec3 uCamPos;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uFocal;
uniform vec4 uA[${PRIMS}];
uniform vec4 uB[${PRIMS}];
uniform vec3 uO;
uniform vec3 uX;
uniform vec3 uY;
uniform vec3 uZ;
uniform vec4 uBound;
uniform float uHands;
uniform float uCoat;
uniform float uDug;
uniform vec2 uDip;
uniform vec2 uDark;

const vec3 BC = vec3(0.0, 0.1875, 0.0);
const float FLOOR = -0.135;
const vec3 KEYD = vec3(0.3162, 0.9301, 0.1860);
const vec3 FILLD = vec3(-0.8479, 0.1796, 0.4988);
const vec3 KEY = vec3(2.2, 1.55, 0.32);
const vec3 FILL = vec3(0.42, 0.56, 0.76);
const vec3 SKIN = vec3(0.078, 0.038, 0.019);
const vec3 CHALK = vec3(0.70, 0.69, 0.66);

float hash1(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash1(i), hash1(i + vec2(1.0, 0.0)), f.x), mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), f.x), f.y);
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y);
  float b = mix(mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y);
  return mix(a, b, f.z);
}

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

// A limb: a segment whose radius changes from one end to the other.
float cone(vec3 p, vec4 a, vec4 b) {
  vec3 pa = p - a.xyz;
  float h = clamp(dot(pa, b.xyz) / dot(b.xyz, b.xyz), 0.0, 1.0);
  return length(pa - b.xyz * h) - (a.w + b.w * h);
}

// Beyond this distance the hand is replaced by the sphere around it. Fine for marching,
// but shadows and contact shading measure distances: they widen it first.
float gFar = 0.02;

float sdHand(vec3 q) {
  float d = smin(cone(q, uA[0], uB[0]), cone(q, uA[1], uB[1]), 0.012);
  d = smin(d, cone(q, uA[2], uB[2]), 0.022);
  d = smin(d, cone(q, uA[3], uB[3]), 0.03);
  float away = length(q - uBound.xyz) - uBound.w;
  if (away > gFar) return min(d, away);
  for (int i = 4; i < 10; i++) d = smin(d, cone(q, uA[i], uB[i]), 0.012);
  float th = cone(q, uA[10], uB[10]);
  th = smin(th, cone(q, uA[11], uB[11]), 0.004);
  th = smin(th, cone(q, uA[12], uB[12]), 0.004);
  float res = smin(d, th, 0.011);
  for (int f = 0; f < 4; f++) {
    float g = cone(q, uA[13 + f * 3], uB[13 + f * 3]);
    g = smin(g, cone(q, uA[14 + f * 3], uB[14 + f * 3]), 0.003);
    g = smin(g, cone(q, uA[15 + f * 3], uB[15 + f * 3]), 0.003);
    res = min(res, smin(d, g, 0.007));
  }
  return res;
}

float sdBowl(vec3 p) {
  float lr = length(p.xz);
  float s = max(abs(length(p - BC) - 0.3125) - 0.0032, p.y);
  float lip = length(vec2(lr - 0.2505, p.y)) - 0.0072;
  vec2 f = abs(vec2(lr - 0.078, p.y + 0.1262)) - vec2(0.010, 0.0085);
  float foot = length(max(f, 0.0)) + min(max(f.x, f.y), 0.0) - 0.0015;
  return min(min(s, lip), foot);
}

float sdBlock(vec3 p, vec3 c, vec2 yaw, vec3 b) {
  p -= c;
  p.xz = vec2(yaw.x * p.x - yaw.y * p.z, yaw.y * p.x + yaw.x * p.z);
  p.yz = vec2(0.966 * p.y - 0.259 * p.z, 0.259 * p.y + 0.966 * p.z);
  vec3 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0) - 0.005;
}

float chalkTop(vec2 xz) {
  float h = -0.046 + 0.028 * exp(-dot(xz, xz) * 30.0);
  h += 0.0085 * (vnoise(xz * 24.0) - 0.5);
  float r = length(vec2(abs(xz.x), xz.y) - uDip);
  h -= uDug * (0.015 * exp(-r * r * 480.0) - 0.004 * exp(-(r - 0.066) * (r - 0.066) * 1500.0));
  return h;
}

float sdChalk(vec3 p) {
  float inside = length(p - BC) - 0.3090;
  // Well above the powder a cheap bound is enough. It must stay close to the real value:
  // a jump here shows up as rings in the shadows.
  if (p.y > 0.05) return max((p.y - 0.004) * 0.78, inside);
  float heap = (p.y - chalkTop(p.xz)) * 0.78;
  // Two blocks of magnesia half buried at the back of the bowl.
  float blocks = min(sdBlock(p, vec3(-0.050, -0.029, -0.120), vec2(0.86, 0.51), vec3(0.030, 0.015, 0.021)),
                     sdBlock(p, vec3(0.115, -0.034, -0.070), vec2(0.60, -0.80), vec3(0.024, 0.013, 0.019)));
  return max(smin(heap, blocks, 0.008), inside);
}

vec3 toHand(vec3 p) {
  vec3 w = vec3(-abs(p.x), p.y, p.z) - uO;
  return vec3(dot(w, uX), dot(w, uY), dot(w, uZ));
}

float map(vec3 p) {
  float d = sdChalk(p);
  if (uHands > 0.5) d = smin(d, sdHand(toHand(p)), 0.005);
  return min(d, sdBowl(p));
}

// Soft shadow towards the neon. The start is jittered per pixel: what would show as
// bands in the penumbra becomes a fine grain, which suits the powder.
float shadow(vec3 ro, float jitter) {
  float res = 1.0;
  float t = 0.004 + 0.009 * jitter;
  for (int i = 0; i < 15; i++) {
    gFar = 0.02 + 0.17 * t;
    float h = map(ro + KEYD * t);
    res = min(res, 7.0 * h / t);
    t += clamp(h, 0.005 + 0.09 * t, 0.09);
    if (res < 0.02 || t > 0.95) break;
  }
  gFar = 0.02;
  res = clamp(res, 0.0, 1.0);
  return res * res * (3.0 - 2.0 * res);
}

float ambient(vec3 p, vec3 n) {
  float o = 0.0;
  float s = 1.0;
  gFar = 0.04;
  for (int i = 1; i <= 3; i++) {
    float h = 0.009 * float(i);
    o += (h - map(p + n * h)) * s;
    s *= 0.7;
  }
  gFar = 0.02;
  return clamp(1.0 - 18.0 * o, 0.0, 1.0);
}

vec3 sky(vec3 r) {
  vec3 e = vec3(0.012, 0.014, 0.018);
  float k = max(dot(r, KEYD), 0.0);
  e += KEY * (0.07 * k * k * k + 0.7 * pow(k, 26.0));
  e += FILL * 0.5 * pow(max(dot(r, FILLD), 0.0), 4.0);
  e += vec3(0.5, 0.39, 0.12) * smoothstep(0.05, -0.6, r.y);
  return e;
}

vec3 shade(vec3 p, vec3 rd) {
  vec3 n = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 e = vec3((i == 0 || i == 3) ? 1.0 : -1.0, i >= 2 ? 1.0 : -1.0, (i == 1 || i == 3) ? 1.0 : -1.0);
    n += e * map(p + e * 0.0006);
  }
  n = normalize(n);
  vec3 v = -rd;
  float db = sdBowl(p);
  float dc = sdChalk(p);
  // Fine relief of the powder, on the lighting only.
  n = normalize(n + step(dc, 0.002) * 0.22 * vec3(vnoise(p.xz * 63.0) - 0.5, 0.0, vnoise(p.zx * 63.0 + 9.1) - 0.5));
  vec3 q = toHand(p);
  float dh = uHands > 0.5 ? sdHand(q) : 1e5;
  float sh = shadow(p + n * 0.002, hash1(gl_FragCoord.xy + 17.0));
  float occ = ambient(p, n);
  float nk = dot(n, KEYD);
  float nf = max(dot(n, FILLD) * 0.6 + 0.4, 0.0);
  float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  // Light thrown back up by the lit chalk onto whatever hangs over the bowl.
  float lift = exp(-max(p.y + 0.03, 0.0) * 6.5) * smoothstep(0.40, 0.10, length(p.xz));
  vec3 bounce = vec3(1.0, 0.78, 0.26) * 1.3 * lift * max(0.25 - 0.75 * n.y, 0.0);
  // Inside the bowl the white powder lights itself: its shadows never go black.
  vec3 glowIn = vec3(0.34, 0.27, 0.11) * lift * step(p.y, 0.005);
  vec3 soft = FILL * nf * nf * (0.35 + 0.65 * occ) + (bounce + glowIn + vec3(0.016, 0.019, 0.026)) * occ;

  if (db < min(dc, dh)) {
    // Brushed steel: mostly what it reflects, with chalk dust near the rim.
    vec3 r = reflect(rd, n);
    float inner = step(length(p - BC), 0.3125);
    vec3 e = sky(r) + inner * vec3(0.9, 0.74, 0.3) * 0.5 * smoothstep(0.3, -0.5, r.y);
    vec3 col = e * vec3(0.70, 0.74, 0.80) * (0.45 + 0.55 * fr) * (0.3 + 0.7 * occ);
    col += KEY * pow(max(dot(r, KEYD), 0.0), 90.0) * 1.6 * sh;
    float dust = smoothstep(-0.04, 0.0, p.y) * 0.3 * vnoise3(p * 46.0) + inner * (0.5 + 0.35 * vnoise3(p * 30.0));
    return mix(col, CHALK * (KEY * max(nk, 0.0) * sh + soft), clamp(dust, 0.0, 0.85));
  }

  float hand = clamp(0.5 + (dc - dh) / 0.004, 0.0, 1.0);
  // Chalk on the skin: thick on the fingers, patchy on the back of the hand, none on the arm.
  float blot = vnoise3(q * 52.0);
  float coat = smoothstep(0.012, 0.105, q.y + (blot - 0.5) * 0.045 + (vnoise3(q * 170.0) - 0.5) * 0.012);
  coat = clamp(coat * (0.8 + 0.3 * blot) * 1.1 * uCoat, 0.0, 1.0);
  float powder = mix(1.0, coat, hand);
  float grain = mix(hash3(floor(p * 1150.0)), hash3(floor(q * 1150.0)), hand);
  vec3 alb = mix(SKIN, CHALK * (0.9 + 0.18 * grain), powder);
  float kd = mix(max(nk, 0.0), max((nk + 0.3) / 1.3, 0.0), powder);
  // The arms come out of the dark above the pool of light.
  float lit = 1.0 - smoothstep(uDark.x, uDark.y, p.y);
  lit *= lit;
  sh *= lit;
  soft *= lit;
  vec3 col = alb * (KEY * kd * sh + soft);
  vec3 hv = normalize(KEYD + v);
  col += KEY * pow(max(dot(n, hv), 0.0), 38.0) * 0.3 * (1.0 - powder) * sh;
  col += KEY * step(0.98, grain) * powder * 0.16 * max(nk, 0.0) * sh;
  col += fr * occ * lit * mix(1.0, 0.45, powder) * (KEY * 0.12 * max(n.y * 0.6 + 0.4, 0.0) * (0.3 + 0.7 * sh) + FILL * 0.5 * max(dot(n, FILLD) + 0.3, 0.0));
  return col;
}

// The rubber floor under the bowl: a pool of light, the bowl's shadow, spilled chalk.
vec4 ground(vec3 ro, vec3 rd, float t) {
  vec3 p = ro + rd * t;
  float r = length(p.xz);
  vec2 q1 = p.xz + KEYD.xz * (-p.y / KEYD.y);
  vec2 q2 = p.xz + KEYD.xz * ((-0.075 - p.y) / KEYD.y);
  float sh = min(smoothstep(0.215, 0.29, length(q1)), smoothstep(0.165, 0.22, length(q2)));
  float pool = exp(-r * r * 1.6);
  float g = hash1(floor(p.xz * 380.0));
  vec3 alb = vec3(0.016, 0.017, 0.020) * (0.9 + 0.2 * g);
  float spill = smoothstep(0.5, 0.27, r) * smoothstep(0.35, 0.8, vnoise(p.xz * 17.0)) * (0.5 + 0.5 * vnoise(p.xz * 90.0));
  alb = mix(alb, vec3(0.4), spill * 0.4 + 0.25 * step(0.992, g) * smoothstep(0.7, 0.3, r));
  vec3 col = alb * (KEY * KEYD.y * pool * sh + FILL * 0.3 * exp(-r * r * 0.8)) * (0.35 + 0.65 * smoothstep(0.06, 0.22, r));
  vec3 rr = reflect(rd, vec3(0.0, 1.0, 0.0));
  col += KEY * 0.045 * pow(max(dot(rr, KEYD), 0.0), 9.0) * pool * sh;
  return vec4(col, smoothstep(2.4, 0.5, r) * smoothstep(5.0, 2.0, t));
}

void main() {
  vec2 px = gl_FragCoord.xy - 0.5 * uRes;
  vec3 ro = uCamPos;
  vec3 rd = normalize(uCamF * uFocal + uCamR * px.x + uCamU * px.y);
  float pix = 1.0 / uFocal;
  float tF = rd.y < -0.001 ? (FLOOR - ro.y) / rd.y : 1e5;
  float tMax = min(tF, 3.5);
  float t = 0.2;
  float tHit = -1.0;
  float tEdge = t;
  float edge = 1e5;
  float d = 1.0;
  for (int i = 0; i < 90; i++) {
    d = map(ro + rd * t);
    float r = d / t;
    if (r < edge) { edge = r; tEdge = t; }
    if (r < 0.5 * pix) { tHit = t; break; }
    t += d * (d > 0.03 ? 1.0 : 0.93);
    if (t > tMax) break;
  }
  // Out of steps while skimming a surface: close enough to call it a hit.
  if (tHit < 0.0 && t <= tMax && d < 0.006) tHit = t;
  // Land exactly on the surface, or the shading shows the steps of the march as rings.
  if (tHit > 0.0) {
    for (int i = 0; i < 2; i++) tHit += map(ro + rd * tHit);
  }
  vec4 res = vec4(0.0);
  if (tF < 5.0) {
    res = ground(ro, rd, tF);
    res.rgb *= res.a;
  }
  // Rays that graze an edge are blended in: smooth outlines at one sample per pixel.
  float cover = tHit > 0.0 ? 1.0 : clamp(1.5 - edge / pix, 0.0, 1.0);
  if (cover > 0.0) res = mix(res, vec4(shade(ro + rd * (tHit > 0.0 ? tHit : tEdge), rd), 1.0), cover);
  vec3 col = res.a > 0.0 ? res.rgb / res.a : vec3(0.0);
  col = pow(1.0 - exp(-col * 1.15), vec3(0.4545));
  col += (hash1(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col * res.a, res.a);
}
`;

export class Hands3D {
  constructor() {
    this.ok = false;
    this.cam = new Camera();
    this.A = new Float32Array(PRIMS * 4);
    this.B = new Float32Array(PRIMS * 4);
    this.slots = [{ key: '', canvas: makeCanvas() }, { key: '', canvas: makeCanvas() }];
    this.base = null;
    this.budget = 4e5;
    this.tries = 0;
    // Compiling the shader can take a moment on some machines: do it once the page is up.
    setTimeout(() => this.init(), 60);
  }

  init() {
    try {
      const canvas = makeCanvas(2, 2);
      const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
      if (!gl) return;
      const shader = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
        return s;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.disable(gl.BLEND);
      this.u = {};
      for (const name of ['uRes', 'uCamPos', 'uCamR', 'uCamU', 'uCamF', 'uFocal', 'uA', 'uB', 'uO', 'uX', 'uY', 'uZ', 'uBound', 'uHands', 'uCoat', 'uDug', 'uDip', 'uDark']) {
        this.u[name] = gl.getUniformLocation(prog, name);
      }
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.ok = false;
      });
      canvas.addEventListener('webglcontextrestored', () => this.init());
      this.canvas = canvas;
      this.gl = gl;
      for (const s of this.slots) s.key = '';
      this.tries = 0;
      this.tune();
    } catch (err) {
      // No WebGL, or a driver that refuses the shader: the film keeps its flat drawing.
      console.warn('PULL UP: 3D hands unavailable.', err);
      this.ok = false;
    }
  }

  // Switches the 3D picture on if this GPU is fast enough. A page that is still loading
  // can make a fast GPU look slow, so a refusal is checked once more a little later.
  tune() {
    if (this.gl.isContextLost()) return;
    this.ok = this.calibrate();
    if (!this.ok && ++this.tries < 2) setTimeout(() => this.tune(), 1500);
  }

  // Times the scene on this GPU and sets how many pixels it may render per frame, so the
  // film stays smooth on a phone as on a laptop. Returns false when even a small picture
  // would be too slow: the film then keeps its flat drawing.
  calibrate() {
    const gl = this.gl;
    const px = new Uint8Array(4);
    this.layout(1280, 800, 0.45);
    // Reading a pixel back waits for the GPU: the only way to time it from a page. The
    // best of three pictures counts, whatever else the browser was doing meanwhile.
    const time = (w, h) => {
      let best = Infinity;
      for (let i = 0; i < 4; i++) {
        const t0 = performance.now();
        this.paint(w, h, 1280, 0.45, true);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (i > 0) best = Math.min(best, performance.now() - t0); // the first one sets the size up
      }
      return best;
    };
    if (time(240, 150) > 7) return false; // far too slow: do not even try a large picture
    const budget = (720 * 450 * GPU_MS) / Math.max(time(720, 450), 0.5);
    this.budget = clamp(budget, 1.3e5, 9e5);
    return budget > 6.5e4;
  }

  // Frames the scene like the flat version did: bowl low in the picture, clap above it.
  // Returns the screen anchors the 2D layers (beam, puffs, cloud) hang on.
  layout(W, H, t) {
    const portrait = H > W;
    if (!this.base || this.base.W !== W || this.base.H !== H) {
      const U = portrait ? Math.min(H * 0.62, W * 1.25) : Math.min(H, W * 0.8);
      const fov = portrait ? 46 : 30;
      const pitch = ((portrait ? 21 : 17) * Math.PI) / 180;
      const scale = U / (portrait ? 0.575 : 0.42); // pixels per metre at the bowl
      const dist = H / 2 / Math.tan((fov * Math.PI) / 360) / scale;
      const dir = [0, Math.sin(pitch), Math.cos(pitch)];
      const cam = this.cam;
      cam.resize(W, H);
      // Aim so the bowl sits where the layout wants it.
      const want = (portrait ? 0.74 : 0.85) * H;
      let ty = 0.2;
      for (let i = 0; i < 6; i++) {
        cam.look(add([0, ty, 0], mul(dir, dist)), [0, ty, 0], fov);
        ty += (want - cam.project([0, 0, 0]).y) / scale;
      }
      cam.look(add([0, ty, 0], mul(dir, dist)), [0, ty, 0], fov);
      // Height of a screen row, measured on the vertical plane z.
      const heightAt = (sy, z) => {
        const rd = add(mul(cam.f, cam.focal), mul(cam.u, H / 2 - sy));
        return cam.pos[1] + (rd[1] * (z - cam.pos[2])) / rd[2];
      };
      this.base = { W, H, U, fov, dir, dist, ty, clap: heightAt((portrait ? 0.4 : 0.36) * H, 0.02), top: heightAt(0, 0) };
    }
    const b = this.base;
    const cam = this.cam;
    cam.resize(W, H);
    // Slow push-in.
    cam.look(add([0, b.ty, 0], mul(b.dir, b.dist / lerp(1, 1.1, smooth(t)))), [0, b.ty, 0], b.fov);
    const cx = W / 2;
    return {
      U: b.U,
      cx,
      portrait,
      bowlY: cam.project([0, 0, 0]).y,
      rx: cam.project([RIM, 0, 0]).x - cx,
      ry: (cam.project([0, 0, RIM]).y - cam.project([0, 0, -RIM]).y) / 2,
      sY: cam.project([0, -0.03, 0]).y,
      clapY: cam.project([0, b.clap, 0.02]).y,
    };
  }

  // Where the hand on the left of the picture is at scroll position t. The other one mirrors it.
  pose(t) {
    const b = this.base;
    const down = easeInOut(range(t, 0.04, 0.32));
    const up = easeInOut(range(t, 0.38, 0.53));
    const clap = easeOut(range(t, 0.51, CLAP));
    const turn = easeInOut(range(t, 0.47, CLAP));
    const via = (a, c, d, e, last) => mix(mix(mix(a, c, down), d, up), e, last);
    const y = norm(via([0.2, -1, 0.04], [0.13, -1, 0.1], [0.1, -1, 0.24], [0, -0.78, 0.62], clap));
    let z = via([-0.45, 0, 1], [-0.28, 0, 1], [-0.5, 0, 1], [-0.8, 0, 0.6], turn);
    z = norm(sub(z, mul(y, dot(z, y))));
    const x = cross(z, y);
    // At the clap the hands close like a book on the mirror plane, where the cloud bursts.
    const meet = add(add([0, b.clap, 0.02], mul(y, -0.088)), [-0.03, 0, 0]);
    const o = via([-0.235, b.top + 0.21, -0.03], [-0.105, 0.076, 0.004], [-0.13, b.clap + 0.095, 0], meet, clap);
    const e = mul(norm(mix([-0.3, 0.86, -0.36], [-0.52, 0.7, -0.4], up)), 0.265);
    // The upper arm runs on well past the shoulder: its end must never show in the picture.
    const s = add(e, mul(norm(mix([0.06, 0.9, -0.42], [0.2, 0.88, -0.42], up)), 0.85));
    const curl = lerp(lerp(0.1, 0.42, range(t, 0.3, 0.36)) * (1 - up) + up * 0.07, 0.02, turn);
    const spread = lerp(lerp(0.8, 1, down), 0.3, turn);
    return {
      o,
      x,
      y,
      z,
      elbow: [dot(e, x), dot(e, y), dot(e, z)],
      shoulder: [dot(s, x), dot(s, y), dot(s, z)],
      curl,
      spread,
      tuck: 0.6 * turn,
      coat: smooth(range(t, 0.3, 0.4)),
      dug: smooth(range(t, 0.24, 0.4)),
    };
  }

  // Runs the shader for scroll position t into a w by h picture. W: width of the film.
  paint(w, h, W, t, hands) {
    const gl = this.gl;
    const cam = this.cam;
    const p = this.pose(t);
    const bound = buildHand(p.curl, p.spread, p.tuck, p.elbow, p.shoulder, this.A, this.B);
    fitCanvas(this.canvas, w, h);
    gl.viewport(0, 0, w, h);
    const u = this.u;
    gl.uniform2f(u.uRes, w, h);
    gl.uniform3fv(u.uCamPos, cam.pos);
    gl.uniform3fv(u.uCamR, cam.r);
    gl.uniform3fv(u.uCamU, cam.u);
    gl.uniform3fv(u.uCamF, cam.f);
    gl.uniform1f(u.uFocal, cam.focal * (w / W));
    gl.uniform4fv(u.uA, this.A);
    gl.uniform4fv(u.uB, this.B);
    gl.uniform3fv(u.uO, p.o);
    gl.uniform3fv(u.uX, p.x);
    gl.uniform3fv(u.uY, p.y);
    gl.uniform3fv(u.uZ, p.z);
    gl.uniform4fv(u.uBound, bound);
    gl.uniform1f(u.uHands, hands ? 1 : 0);
    gl.uniform1f(u.uCoat, p.coat);
    gl.uniform1f(u.uDug, p.dug);
    gl.uniform2f(u.uDip, 0.085, 0.02);
    // Light stops just above the elbows (the wrist is p.o): the upper arms stay in the dark.
    gl.uniform2f(u.uDark, p.o[1] + 0.2, p.o[1] + 0.46);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // The scene at scroll position t, as an image to stretch over the film. Call layout()
  // first. A frame that has not changed is served from a copy: no GPU work while the
  // page is at rest. share: part of the pixel budget this picture may use.
  render(W, H, t, hands, share = 1) {
    const scale = clamp(Math.sqrt((this.budget * share) / (W * H)), 0.3, 1);
    const w = Math.max(2, Math.round(W * scale));
    const h = Math.max(2, Math.round(H * scale));
    const slot = this.slots[hands ? 0 : 1];
    const key = `${w}x${h}:${hands ? t.toFixed(5) : smooth(t).toFixed(5) + smooth(range(t, 0.24, 0.4)).toFixed(4)}`;
    if (slot.key === key) return slot.canvas;
    this.paint(w, h, W, t, hands);
    fitCanvas(slot.canvas, w, h);
    const c = slot.canvas.getContext('2d');
    c.clearRect(0, 0, w, h);
    c.drawImage(this.canvas, 0, 0);
    slot.key = key;
    return slot.canvas;
  }
}
