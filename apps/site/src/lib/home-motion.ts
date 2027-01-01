import { unit, between, approach } from './progress.mjs';

const get = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const header = get('.landing');
const intro = get('.intro');
const title = get('#story-title');
const rail = get('.story-rail');
const cue = get('.scroll-cue');
const clips = get('.clip-strip');
const emblem = get('.tunnel-object');
const stage = get('.tunnel');
const port = get('.demo-chrome img');
const navbar = get('.td-header');
const light = get('.tunnel-field');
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
  x = approach(x, targetX, dt, 95);
  y = approach(y, targetY, dt, 95);
  const rect = header.getBoundingClientRect();
  const progress = unit((navbar.offsetHeight - rect.top) / rect.height);
  const p = between(progress, 0.02, 1);
  const source = stage.getBoundingClientRect();
  const dest = port.getBoundingClientRect();
  const mobile = rect.width <= 900;
  const startX = source.left + source.width / 2;
  const startY = source.top + source.height / 2;
  const endX = dest.left + dest.width / 2;
  const endY = dest.top + dest.height / 2;
  const ty = (endY - startY) * between(progress, mobile ? 0.46 : 0.08, 0.99);
  const centerY = startY + ty;
  const foot = clips.getBoundingClientRect();
  const heading = title.getBoundingClientRect();
  const tabs = rail.getBoundingClientRect();
  const copy = intro.getBoundingClientRect();
  const left = cue.getBoundingClientRect().right;
  // Move through the actual gaps between the copy, player links and tabs.
  // Compact screens have full-width rows, so use the outside margin instead.
  const size = mobile
    ? 10
    : Math.max(
        16,
        Math.min(
          125,
          (foot.left - left) * 0.48,
          (foot.top - copy.bottom) * 0.76,
          (heading.top - foot.bottom) * 0.72,
        ),
      );
  const lane = mobile ? 9 : Math.min(foot.left - size * 0.86, Math.max(endX, left + size * 0.8));
  const dockStart = mobile ? tabs.bottom + 5 : heading.bottom + size * 0.58;
  const dock = between(centerY, Math.min(dockStart, endY - 1), endY);
  const transit = size / (source.width * 0.53);
  const finish = dest.width / (source.width * 0.53);
  const aboveClips = foot.top - size * 0.65;
  const shrink = mobile
    ? between(progress, 0.03, 0.64)
    : Math.max(
        between(progress, 0.03, 0.49),
        between(centerY, startY, Math.max(startY + 1, aboveClips)),
      );
  const zoom = 1 - (1 - transit) * shrink + (finish - transit) * dock;
  const leave = mobile
    ? between(progress, 0.14, 0.64)
    : Math.max(
        between(progress, 0.23, 0.54),
        between(centerY, copy.bottom, Math.max(copy.bottom + 1, aboveClips)),
      );
  let centerX = startX + (lane - startX) * leave;
  if (!mobile) {
    const free = between(centerY - copy.bottom, 0, source.height * zoom * 0.5);
    const safe = Math.min(startX, copy.right + source.width * zoom * 0.48);
    centerX += Math.max(0, safe - centerX) * (1 - free);
    const below = foot.bottom + size * 0.55;
    const around = between(centerY, below, Math.max(below + 1, heading.top - size * 0.55));
    const clear = Math.max(heading.right, tabs.right) + size * 0.85;
    centerX += Math.max(0, clear - lane) * around;
  }
  const tx = centerX + (endX - centerX) * dock - startX;
  const turn = Math.sin(Math.PI * p);
  const handoff = between(dock, 0.74, 1);
  emblem.style.transform = `translate3d(${tx + x * 11 * (1 - p)}px,${ty + y * 9 * (1 - p)}px,0)
    perspective(1250px) scale(${zoom}) rotateY(${x * 6 * (1 - p) - turn * 19}deg)
    rotateX(${-y * 5 * (1 - p) + turn * 12}deg) rotateZ(${turn * 8}deg)`;
  emblem.style.opacity = String(1 - handoff);
  const pulse = (1 - between(source.width * zoom, 25, 70)) * (1 - dock);
  if (pulse > 0) emblem.style.setProperty('--signal', String(pulse));
  else emblem.style.removeProperty('--signal');
  port.style.opacity = String(handoff);

  light.style.opacity = String(1 - between(progress, 0.2, 0.87));
  light.style.transform =
    'translate3d(' + -x * 8 + 'px,' + (-y * 9 + p * 30) + 'px,0) scale(' + (1.025 + p * 0.13) + ')';
  if (x !== targetX || y !== targetY) request();
}
function request() {
  if (active && !raf && !reduce.matches) raf = requestAnimationFrame(update);
}
new IntersectionObserver(
  ([entry]) => {
    active = entry.isIntersecting;
    stage.toggleAttribute('data-resting', !active);
    if (!active) {
      // An instant jump can skip the last animation frame.
      port.style.removeProperty('opacity');
      if (!reduce.matches) emblem.style.opacity = '0';
      x = y = targetX = targetY = 0;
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
const magnets = document.querySelectorAll<HTMLElement>(
  '.intro .cta, .latest,.last-stage .cta, .scroll-cue',
);
for (const link of magnets) {
  const reset = () => link.style.removeProperty('translate');
  link.addEventListener('pointermove', (event) => {
    if (!pointer.matches || reduce.matches || event.pointerType === 'touch') return;
    const rect = link.getBoundingClientRect();
    const dx = (event.clientX - rect.left - rect.width / 2) * 0.055;
    const dy = (event.clientY - rect.top - rect.height / 2) * 0.14;
    link.style.translate = dx + 'px ' + dy + 'px';
  });
  link.addEventListener('pointerleave', reset);
  link.addEventListener('blur', reset);
  link.addEventListener('pointercancel', reset);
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
  emblem.style.removeProperty('--signal');
  for (const el of [emblem, light, port, ...magnets]) {
    for (const key of ['translate', 'transform', 'opacity']) el.style.removeProperty(key);
  }
  request();
});
new ResizeObserver(request).observe(header);
window.addEventListener('pageshow', request);
request();
