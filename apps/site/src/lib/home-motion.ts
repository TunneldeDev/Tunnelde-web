import { unit, between } from './progress.mjs';
import '../styles/motion.css';

const get = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const header = get('.landing');
const intro = get('.intro');
const emblem = get('.sky-mark');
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
  const progress = unit((header.offsetTop - rect.top) / rect.height);
  const mobile = rect.width < 761;
  const p = between(progress, 0.03, 1);
  const zoom = 1 - 0.17 * p;
  intro.style.transform = 'translate3d(0,' + p * 38 + 'px,0)';
  intro.style.opacity = String(1 - 0.65 * between(progress, 0.39, 0.87));
  emblem.style.transform =
    'translate3d(' +
    (x * 14 - p * (mobile ? 0 : 64)) +
    'px,' +
    (y * 11 + p * 74) +
    'px,0) rotateY(' +
    (x * 9 - p * 18) +
    'deg) rotateX(' +
    (-y * 7 + p * 9) +
    'deg) rotateZ(' +
    p * 5 +
    'deg) scale(' +
    zoom +
    ')';
  light.style.transform =
    'translate3d(' + -x * 8 + 'px,' + (-y * 9 + p * 30) + 'px,0) scale(' + (1.025 + p * 0.13) + ')';
  if (Math.abs(x - targetX) + Math.abs(y - targetY) > 0.001) request();
}
function request() {
  if (active && !raf && !reduce.matches) raf = requestAnimationFrame(update);
}
new IntersectionObserver(([entry]) => {
  active = entry.isIntersecting;
  request();
}).observe(header);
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
  for (const el of [intro, emblem, light, ...magnets]) {
    for (const key of ['translate', 'transform', 'opacity']) el.style.removeProperty(key);
  }
  request();
});
request();
