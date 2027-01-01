import { approach, between } from './progress.mjs';
import { createOrbits } from './orbits';
import { createTrail } from './trail';
import { get, isRemote, measureFlight, pinRoute, sceneEffects, trace, type Pose } from './journey';

const root = get('.home-story');
const header = get('.landing');
const field = get('.tunnel-field');
const stage = get('.tunnel');
const emblem = get('.tunnel-object');
const surface = get<HTMLCanvasElement>('.emblem-surface');
const orbit = get<HTMLCanvasElement>('.orbit-field canvas');
const network = createOrbits(orbit);
const trail = createTrail(document.querySelector<SVGSVGElement>('.flight-trail')!);
const nodes = [...document.querySelectorAll<HTMLElement>('.satellite')];
const clips = nodes.map((el) => el.closest('a')!);
const story = get('.story');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const pointer = matchMedia('(pointer: fine)');
const preview = document.querySelector<HTMLElement>('[data-palette-preview]');
let lastTime = 0;
let raf = 0;
let x = 0,
  y = 0,
  targetX = 0,
  targetY = 0;
let focus = -1;
let position = 0;
let reverse = isRemote();
let awakeUntil = performance.now() + 4050;
let draw: ((yaw: number, pitch: number, roll: number, diameter: number) => void) | null = null;
let loading = false;
let dirty = true;
let layout: ReturnType<typeof measureFlight>;
let fieldBox: DOMRect;
let anchors: DOMRect[];
let lastNetwork = 0;
let introVisible = true;

async function enableDepth() {
  if (loading || reduce.matches) return;
  loading = true;
  try {
    const { createEmblem } = await import('./emblem');
    if (reduce.matches) {
      loading = false;
      return;
    }
    draw = await createEmblem(surface);
    request();
  } catch {
    // The responsive Blender rendering remains usable without a GPU or a chunk.
    draw = null;
  }
}
surface.addEventListener('webglcontextlost', () => {
  draw = null;
  emblem.removeAttribute('data-depth');
  request();
});

function place(at: Pose, source: DOMRect) {
  const scale = at.size / (source.width * 0.53);
  const tx = at.x - source.left - source.width / 2;
  const ty = at.y - source.top - source.height / 2 + at.size * 0.083;
  const fallback = draw
    ? ''
    : ` perspective(1300px) rotateY(${(at.yaw - 25.5) * 0.65}deg) rotateX(${at.pitch - 20}deg) rotateZ(${at.roll}deg)`;
  emblem.style.transform = `translate3d(${tx}px,${ty}px,0) scale(${scale})` + fallback;
  const signal = 1 - between(at.size, 12, 23);
  emblem.style.setProperty('--signal', String(signal));
  if (draw) {
    if (signal < 1) draw(at.yaw, at.pitch, at.roll, at.size);
    emblem.toggleAttribute('data-depth', true);
  }
}

function update(time: number) {
  raf = 0;
  if (document.hidden) return;
  const dt = Math.min(64, time - lastTime);
  lastTime = time;
  x = approach(x, targetX, dt, 95);
  y = approach(y, targetY, dt, 95);
  reverse = approach(reverse, isRemote(), dt, 100);
  if (dirty) layout = measureFlight();
  const view = layout;
  const { entry, source, origin } = view;
  const showing = entry < 0.55;
  const idle = reduce.matches;
  const at = idle ? { ...origin } : trace(view, position, reverse);
  const floating = idle ? 0 : 1 - between(entry, 0, 0.24);
  at.x += floating * x * 11;
  at.y += floating * y * 9;
  at.yaw += floating * x * 17;
  at.pitch -= floating * y * 12;
  if (showing && dirty) {
    fieldBox = orbit.getBoundingClientRect();
    anchors = clips.map((a) => {
      const { left, top, width } = a.getBoundingClientRect();
      const size = a.querySelector('img')!.offsetWidth;
      return new DOMRect(left + (width - size) / 2, top, size, size);
    });
  }
  if (showing !== introVisible) {
    introVisible = showing;
    stage.toggleAttribute('data-resting', !showing);
    if (!showing && !idle) field.style.opacity = orbit.style.opacity = '0';
  }
  if (showing && (dirty || (!idle && time - lastNetwork >= 14))) {
    const now = idle ? 0 : time * 0.001;
    lastNetwork = time;
    // The filaments release the moving mark as it leaves the first scene.
    const retention = 1 - between(entry, 0, 0.24);
    network(
      fieldBox,
      anchors,
      {
        x: origin.x + (at.x - origin.x) * retention,
        y: origin.y + (at.y - origin.y) * retention,
      },
      now,
      focus,
      entry,
    );
    if (!idle) {
      nodes.forEach((el, i) => {
        const dx =
          x * ((i % 2 ? 1 : -1) * 12) +
          (i < 2 ? -1 : 1) * between(entry, 0, 0.75) * (view.compact ? 1 : 14);
        const dy = y * (i % 2 ? -9 : 8) + between(entry, 0, 0.8) * (view.compact ? 0 : -8);
        const rotation = i % 2 ? -4 : 4;
        el.style.transform = `translate3d(${dx}px,${dy}px,0) rotate(${rotation * (x + entry)}deg)`;
      });
      field.style.opacity = String(1 - between(entry, 0.01, 0.49));
      field.style.transform = `translate3d(${-x * 10}px,${-y * 10}px,0) scale(${1.04 + entry * 0.35})`;
      orbit.style.opacity = String(1 - between(entry, 0.04, 0.54));
    }
  }
  if (!idle) {
    place(at, source);
    if (!root.classList.contains('in-flight')) root.classList.add('in-flight');
    if (
      trail.update(at, time, view.width) ||
      (showing && time < awakeUntil) ||
      x !== targetX ||
      y !== targetY ||
      reverse !== isRemote()
    )
      request();
  }
  if (dirty) {
    sceneEffects(view, idle);
    dirty = false;
  }
}
function request() {
  if (!raf && !document.hidden) raf = requestAnimationFrame(update);
}
function refresh() {
  dirty = true;
  request();
}
function resize() {
  trail.reset();
  pinRoute(reduce.matches);
  refresh();
}

story.addEventListener('workbench-move', (event) => {
  position = (event as CustomEvent<number>).detail;
  request();
});
const resizeTargets = new ResizeObserver(resize);
for (const el of [header, get('.route-scene'), get('.gallery-frame'), get('.last-stage')])
  resizeTargets.observe(el);
if (preview) {
  const prism = get('.prism');
  const panel = get('.studio-window');
  const extensions = get('.home-plugins');
  let applied = '';
  let flourish: Animation[] = [];
  const stop = () => {
    for (const animation of flourish) animation.cancel();
    flourish = [];
  };
  const tint = () => {
    const color = preview.style.getPropertyValue('--studio-accent');
    const background = preview.style.getPropertyValue('--studio-canvas');
    const palette = color + background;
    if (palette === applied) return;
    extensions.style.setProperty('--beam-color', color);
    stop();
    if (applied && !reduce.matches) {
      flourish = [
        prism.animate(
          [
            { rotate: '-75deg', scale: '.77' },
            { scale: '1.09', offset: 0.6 },
            { rotate: '0deg', scale: '1' },
          ],
          { duration: 700, easing: 'cubic-bezier(.18,.78,.27,1)' },
        ),
        panel.animate([{ scale: '.975' }, { scale: '1' }], { duration: 400, easing: 'ease-out' }),
      ];
    }
    applied = palette;
  };
  reduce.addEventListener('change', stop);
  new MutationObserver(tint).observe(preview, { attributes: true, attributeFilter: ['style'] });
  tint();
}
new MutationObserver(refresh).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-theme'],
});
get('.route-switch').addEventListener('change', () => {
  if (reduce.matches) return;
  for (const motion of get('.conduit').getAnimations({ subtree: true })) {
    motion.currentTime = 0;
    motion.play();
  }
  refresh();
});
window.addEventListener('scroll', refresh, { passive: true });
window.addEventListener('resize', resize);
window.addEventListener('pageshow', () => {
  reverse = isRemote();
  resize();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && raf) {
    cancelAnimationFrame(raf);
    raf = 0;
  } else refresh();
});
header.addEventListener('pointermove', (event) => {
  if (!pointer.matches || reduce.matches || event.pointerType === 'touch') return;
  const bounds = header.getBoundingClientRect();
  targetX = (2 * event.clientX) / bounds.width - 1;
  targetY = (2 * (event.clientY - bounds.top)) / bounds.height - 1;
  request();
});
header.addEventListener('pointerleave', () => {
  targetX = targetY = 0;
  request();
});
clips.forEach((link, i) => {
  const highlight = () => {
    focus = i;
    awakeUntil = performance.now() + 2100;
    refresh();
  };
  const reset = () => {
    focus = -1;
    refresh();
  };
  link.addEventListener('pointerenter', highlight);
  link.addEventListener('focus', highlight);
  link.addEventListener('pointerleave', reset);
  link.addEventListener('blur', reset);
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

reduce.addEventListener('change', () => {
  x = y = targetX = targetY = 0;
  root.classList.remove('in-flight');
  emblem.removeAttribute('data-depth');
  emblem.style.removeProperty('--signal');
  for (const el of [emblem, field, orbit, ...magnets, ...nodes]) {
    for (const key of ['translate', 'transform', 'opacity']) el.style.removeProperty(key);
  }
  for (const el of [
    get('.home-plugins'),
    get('.gallery-frame'),
    get('.last-stage'),
    get('.port-route'),
    ...document.querySelectorAll<HTMLElement | SVGGElement>('.plug-grid a, .splitter g'),
  ]) {
    for (const prop of [
      '--phase',
      '--connect',
      '--refract',
      '--flow',
      '--act',
      '--enter',
      '--land',
      '--active',
      '--pulse',
      '--turn',
    ])
      el.style.removeProperty(prop);
  }
  resize();
  void enableDepth();
});
resize();
void document.fonts.ready.then(resize);
void enableDepth();
