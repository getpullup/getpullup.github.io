// Wires the film to the scroll: Lenis smooth scrolling, one pinned stage, one GSAP
// timeline scrubbed by ScrollTrigger (1 timeline second = 1 screen of scroll).
import { Film, TOTAL, ignition } from './film.js';
import { clamp, range } from './math.js';

const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.querySelector('.film');
const film = new Film(canvas);
const state = { u: 0 };
const start = performance.now();
const clock = () => (performance.now() - start) / 1000;

// Rep counter --------------------------------------------------------------
const gauge = document.querySelector('.reps-gauge');
for (let i = 0; i < 20; i++) gauge.appendChild(document.createElement('i'));
const ticks = [...gauge.children];
const tens = document.querySelector('[data-wheel="tens"]');
const ones = document.querySelector('[data-wheel="ones"]');
let lastLit = -1;
function updateReps(u) {
  const v = 20 * range(u, 0.3, 7.6);
  const o = v % 10;
  const t = Math.floor(v / 10) + clamp(o - 9);
  ones.style.transform = `translateY(${-o}em)`;
  tens.style.transform = `translateY(${-Math.min(t, 2)}em)`;
  const lit = Math.floor(v + 0.001);
  if (lit !== lastLit) {
    ticks.forEach((el, i) => el.classList.toggle('on', i < lit));
    lastLit = lit;
  }
}

// Phone screen scale -------------------------------------------------------
const screen = document.querySelector('.phone-screen');
const ui = document.querySelector('.ui');

function resize() {
  const small = innerWidth < 760;
  const dpr = Math.min(window.devicePixelRatio || 1, small ? 2 : 1.5);
  film.resize(canvas.clientWidth, canvas.clientHeight, dpr);
  ui.style.setProperty('--k', String(screen.clientWidth / 393));
}

// Nav highlight ------------------------------------------------------------
const links = [...document.querySelectorAll('.hud nav a')];
function updateNav(u) {
  const at = u >= 7.8 ? 2 : u >= 5.8 ? 1 : u >= 3.4 ? 0 : -1;
  links.forEach((a, i) => a.setAttribute('aria-current', String(i === at)));
}

// Without GSAP (blocked CDN): a still frame and the titles in place.
if (!window.gsap || !window.ScrollTrigger) {
  root.classList.add('no-film');
  resize();
  film.render(0, 0);
  addEventListener('resize', () => {
    resize();
    film.render(0, 0);
  });
} else {
  run();
}

function run() {
  const { gsap, ScrollTrigger } = window;
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
  resize();

  let lenis = null;
  if (!reduce && window.Lenis) {
    lenis = new window.Lenis({ lerp: 0.085, wheelMultiplier: 0.85 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  const tl = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: '.stage',
      start: 'top top',
      end: () => '+=' + Math.round(TOTAL * innerHeight),
      pin: true,
      scrub: true,
      invalidateOnRefresh: true,
    },
  });
  tl.to(state, { u: TOTAL, duration: TOTAL }, 0);

  // Every title line starts below its mask; set here, not in CSS, so GSAP owns the transform.
  const introLines = document.querySelectorAll('.t1 .ln > span > span');
  gsap.set('.t2 .ln > span, .t3 .ln > span, .t4 .ln > span', { yPercent: 135 });
  gsap.set(introLines, { yPercent: reduce ? 0 : 135 });
  root.classList.add('film-ready');

  // Titles: lines rise out of a mask, the block drifts up slower than the film.
  const title = (sel, inAt, outAt, intro = false) => {
    const el = document.querySelector(sel);
    const lines = el.querySelectorAll('.ln > span');
    if (!intro) {
      tl.fromTo(lines, { yPercent: 135 }, { yPercent: 0, duration: 0.32, stagger: 0.07, ease: 'power3.out', immediateRender: false }, inAt);
    }
    tl.fromTo(lines, { yPercent: 0 }, { yPercent: -135, duration: 0.28, stagger: 0.05, ease: 'power2.in', immediateRender: false }, outAt);
    tl.fromTo(el, { y: innerHeight * 0.07 }, { y: -innerHeight * 0.07, duration: outAt + 0.4 - inAt, immediateRender: false }, inAt);
  };
  title('.t1', 0, 1.15, true);
  title('.t2', 2.78, 3.42);
  title('.t3', 4.05, 5.75);
  title('.t4', 6.35, 7.7);

  tl.to('.scroll-cue', { autoAlpha: 0, duration: 0.15 }, 0.12);

  // Showroom: the phone rises into the spotlight, the record counts up, bars grow, then the CTA.
  const maxEl = document.querySelector('.ui-max');
  const count = { v: 0 };
  tl.fromTo('.showroom', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25, immediateRender: false }, 8.0);
  tl.fromTo('.phone-float', { yPercent: 75, rotateX: 22, scale: 0.9 }, { yPercent: 0, rotateX: 0, scale: 1, duration: 1.0, ease: 'power2.out', immediateRender: false }, 8.05);
  tl.fromTo('.phone', { rotateY: -16 }, { rotateY: 10, duration: 2.5, immediateRender: false }, 8.05);
  tl.fromTo(count, { v: 0 }, { v: 20, duration: 0.6, ease: 'power2.out', immediateRender: false, onUpdate: () => (maxEl.textContent = String(Math.round(count.v))) }, 8.7);
  tl.fromTo('.ui-bar i', { scaleY: 0.04 }, { scaleY: 1, duration: 0.25, stagger: 0.05, ease: 'back.out(1.7)', immediateRender: false }, 8.8);
  tl.fromTo('.ui-bar b', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.1, stagger: 0.05, immediateRender: false }, 8.95);
  tl.fromTo('.cta', { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.3, ease: 'power2.out', immediateRender: false }, 9.3);
  tl.set({}, {}, TOTAL);

  // Page load: the neon blinks on, then "ONE BAR." rises.
  if (!reduce) {
    gsap.fromTo(introLines, { yPercent: 135 }, { yPercent: 0, duration: 1.2, stagger: 0.12, ease: 'power4.out', delay: 1.05 });
    gsap.from('.hud, .reps', { autoAlpha: 0, duration: 1, delay: 1.4, ease: 'power1.out' });
    gsap.from('.scroll-cue > *', { autoAlpha: 0, duration: 1, delay: 1.8, ease: 'power1.out' });
  }

  // Nav: jump to a moment of the film.
  const st = tl.scrollTrigger;
  for (const a of document.querySelectorAll('[data-goto]')) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const y = st.start + Number(a.dataset.goto) * innerHeight;
      if (lenis) lenis.scrollTo(y, { duration: 2.2 });
      else window.scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
    });
  }

  if (location.search.includes('debug')) window.__pullup = { film, state, tl };

  // Render while the stage is on screen.
  let visible = true;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(document.querySelector('.stage'));
  gsap.ticker.add(() => {
    const time = clock();
    film.ignite = reduce ? 1 : ignition(time - 0.3);
    if (visible) film.render(state.u, time);
    updateReps(state.u);
    updateNav(state.u);
  });

  let pending = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => {
      resize();
      ScrollTrigger.refresh();
    });
  });
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
}
