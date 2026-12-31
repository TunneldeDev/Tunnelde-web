import { unit, between } from './progress.mjs';
import '../styles/motion.css';

const get = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const header = get('.landing');
const intro = get('.intro');
const emblem = get('.sky-mark');
const sky = get('.sky');
const port = get('.demo-chrome img');
const navbar = get('.td-header');
const cue = get('.scroll-cue');
const [near, far] = document.querySelectorAll<SVGGElement>('.orbit');
const light = get('.sky-background');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const pointer = matchMedia('(pointer: fine)');
let active = true;
let raf = 0;
let lastTime = 0;
let x = 0,
  y = 0,
  targetX = 0,
  targetY = 0;

function update(time: number) {
  raf = 0;
  if (!active || reduce.matches) return;
  const dt = Math.min(70, time - lastTime);
  lastTime = time;
  const f = 1 - Math.exp(-dt / 95);
  x += (targetX - x) * f;
  y += (targetY - y) * f;
  const rect = header.getBoundingClientRect();
  const progress = unit((navbar.offsetHeight - rect.top) / rect.height);
  const compact = rect.width <= 900;
  const p = between(progress, 0.02, 1);
  const source = sky.getBoundingClientRect();
  const dest = port.getBoundingClientRect();
  const dx = dest.left + dest.width / 2 - (source.left + source.width / 2);
  const dy = dest.top + dest.height / 2 - (source.top + source.height / 2);
  // On narrow layouts travel around the chapter labels, along the left gutter.
  const leave = between(progress, 0.03, 0.74);
  const dock = between(progress, 0.82, 1);
  const side = 10 - source.left - source.width / 2;
  const tx = compact ? leave * side + dock * (dx - side) : dx * between(progress, 0.35, 1);
  const ty = dy * between(progress, compact ? 0.32 : 0.08, 1);
  const finish = dest.width / (source.width * 0.73);
  const zoom = compact
    ? 1 - 0.965 * leave + dock * (finish - 0.035)
    : 1 - (1 - finish) * between(progress, 0.025, 0.96);
  const turn = Math.sin(Math.PI * p);
  const handoff = between(progress, 0.92, 0.995);
  intro.style.transform = 'translate3d(0,' + p * 38 + 'px,0)';
  intro.style.opacity = String(1 - 0.65 * between(progress, 0.39, 0.87));
  emblem.style.transform = `translate3d(${tx + x * 14 * (1 - p)}px,${ty + y * 12 * (1 - p)}px,0)
    perspective(1250px) scale(${zoom}) rotateY(${x * 10 * (1 - p) - turn * 31}deg)
    rotateX(${-y * 8 * (1 - p) + turn * 12}deg) rotateZ(${turn * 11}deg)`;
  emblem.style.opacity = String(1 - handoff);
  port.style.opacity = String(handoff);
  cue.style.opacity = String(1 - between(progress, 0.32, 0.63));
  cue.style.pointerEvents = progress > 0.6 ? 'none' : '';
  near.style.transform = `rotate(${46 + 242 * p + 14 * x}deg)`;
  far.style.transform = `rotate(${158 - 193 * p - 11 * y}deg)`;
  light.style.opacity = String(1 - between(progress, 0.2, 0.87));
  light.style.transform =
    'translate3d(' + -x * 8 + 'px,' + (-y * 9 + p * 30) + 'px,0) scale(' + (1.025 + p * 0.13) + ')';
  if (Math.abs(x - targetX) + Math.abs(y - targetY) > 0.001) request();
}
function request() {
  if (active && !raf && !reduce.matches) raf = requestAnimationFrame(update);
}
new IntersectionObserver(
  ([entry]) => {
    active = entry.isIntersecting;
    if (!active) {
      // An instant jump can skip the last animation frame.
      port.style.removeProperty('opacity');
      emblem.style.removeProperty('transform');
      emblem.style.removeProperty('opacity');
    } else request();
  },
  { rootMargin: '120px' },
).observe(header);
window.addEventListener('scroll', request, { passive: true });
window.addEventListener('resize', request);
header.addEventListener('pointermove', (event) => {
  if (!pointer.matches || reduce.matches || event.pointerType === 'touch') return;
  const bounds = header.getBoundingClientRect();
  targetX = (2 * event.clientX) / bounds.width - 1;
  targetY = (2 * (event.clientY - bounds.top)) / bounds.height - 1;
  request();
});
header.addEventListener('pointerleave', () => {
  targetX = 0;
  targetY = 0;
  request();
});
const magnets = document.querySelectorAll<HTMLElement>('.intro .cta, .latest,.last-stage .cta');
for (const link of magnets) {
  const reset = () => link.style.removeProperty('translate');
  link.addEventListener('pointermove', (event) => {
    if (!pointer.matches || reduce.matches || event.pointerType === 'touch') return;
    const rect = link.getBoundingClientRect();
    const dx = (event.clientX - rect.left - rect.width / 2) * 0.075;
    const dy = (event.clientY - rect.top - rect.height / 2) * 0.14;
    link.style.translate = dx + 'px ' + dy + 'px';
  });
  link.addEventListener('pointerleave', reset);
  link.addEventListener('blur', reset);
}
for (const el of document.querySelectorAll<HTMLElement>('.plug-grid a,.intro .cta')) {
  el.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse' || reduce.matches) return;
    const bounds = el.getBoundingClientRect();
    el.style.setProperty('--mx', ev.clientX - bounds.left + 'px');
    el.style.setProperty('--my', ev.clientY - bounds.top + 'px');
    el.dataset.glow = '';
  });
  const clear = () => el.removeAttribute('data-glow');
  el.addEventListener('pointerleave', clear);
  el.addEventListener('pointercancel', clear);
  reduce.addEventListener('change', clear);
}
const reveal = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const node = entry.target as HTMLElement;
      if (!reduce.matches && entry.boundingClientRect.top >= 0) node.classList.add('in-view');
      reveal.unobserve(node);
    }
  },
  { threshold: 0.08 },
);
for (const el of document.querySelectorAll('.plug-grid,.home-plugins .section-row,.last-stage'))
  reveal.observe(el);
reduce.addEventListener('change', () => {
  x = y = targetX = targetY = 0;
  for (const el of [intro, emblem, light, port, near, far, cue, ...magnets]) {
    for (const key of ['translate', 'transform', 'opacity', 'pointer-events'])
      el.style.removeProperty(key);
  }
  request();
});
new ResizeObserver(request).observe(header);
window.addEventListener('pageshow', request);
request();
