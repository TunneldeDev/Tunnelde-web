import { approach, between } from './progress.mjs';
import { createOrbits } from './orbits';
import { createTrail } from './trail';
import { get, isRemote, measureFlight, pinRoute, sceneEffects, trace, type Pose } from './journey';
import { initGuidedScroll } from './guided-scroll';
import {
  holdingInitialLayout,
  homeScrollActive,
  resizeHomeViewport,
  touchPanning,
} from './home-viewport';
import { cancelWheelScroll, initWheelScroll } from './wheel-scroll';
import { onMotionPreferenceChange, prefersReducedMotion } from './motion-preference';

const root = get('.home-story');
const header = get('.landing');
const hero = get('.landing-in');
const ambientControl = get<HTMLButtonElement>('[data-ambient-control]');
const field = get('.tunnel-field');
const stage = get('.tunnel');
const emblem = get('.tunnel-object');
const surface = get<HTMLCanvasElement>('.emblem-surface');
const orbit = get<HTMLCanvasElement>('.orbit-field canvas');
const network = createOrbits(orbit);
const trail = createTrail(document.querySelector<SVGSVGElement>('.flight-trail')!);
const nodes = [...document.querySelectorAll<HTMLElement>('.satellite')];
const clips = nodes.map((el) => el.closest('a')!);
const nav = [...document.querySelectorAll<HTMLAnchorElement>('.scene-nav a')];
const story = get('.story');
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
let clock = 0;
let heroInView = false;
let ambientPaused = false;
let modalOpen = false;
let tracing = false;
let draw: ((yaw: number, pitch: number, roll: number, diameter: number) => void) | null = null;
let loading = false;
let dirty = true;
let layout: ReturnType<typeof measureFlight>;
let fieldBox: DOMRect;
let anchors: DOMRect[];
let lastNetwork = 0;
let lastPaint = 0;
let sceneFrame = 0;
let sceneNavigation = 0;
let deferredResize = false;
const safari =
  /Safari\//.test(navigator.userAgent) && !/Chrome|Chromium|CriOS|Android/.test(navigator.userAgent);
const snap = 1 / Math.min(2, Math.max(1, devicePixelRatio || 1));
const quantize = (value: number) => Math.round(value / snap) * snap;
const canAnimateHero = () =>
  heroInView && !ambientPaused && !prefersReducedMotion() && !modalOpen && !document.hidden;

async function enableDepth() {
  if (loading || prefersReducedMotion() || safari) return;
  loading = true;
  try {
    const { createEmblem } = await import('./emblem');
    if (prefersReducedMotion()) {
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
  emblem.style.transform =
    `translate3d(${quantize(tx)}px,${quantize(ty)}px,0) scale(${scale})` + fallback;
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
  const remote = isRemote();
  const interacting = x !== targetX || y !== targetY || reverse !== remote;
  const ambient = canAnimateHero() && (!layout || layout.entry < 0.55);
  if (ambient && !dirty && !interacting && time - lastPaint < 1000 / 30 - 2) {
    request();
    return;
  }
  lastPaint = time;
  const dt = lastTime ? Math.min(64, time - lastTime) : 0;
  lastTime = time;
  x = approach(x, targetX, dt, 95);
  y = approach(y, targetY, dt, 95);
  reverse = approach(reverse, remote, dt, 100);
  if (dirty) layout = measureFlight();
  const view = layout;
  const { entry, source, origin } = view;
  const showing = heroInView && entry < 0.55;
  const resting = prefersReducedMotion();
  if (showing && ambient) clock += dt / 1000;
  const phase = (clock * 2 * Math.PI) / 9;
  const at = resting ? { ...origin } : trace(view, position, reverse);
  const floating = resting ? 0 : 1 - between(entry, 0, 0.29);
  at.x += floating * (x * 11 + Math.sin(phase) * 6);
  at.y += floating * (y * 9 - Math.sin(phase + 0.35) * 8);
  at.yaw += floating * (x * 17 + Math.sin(phase - 0.32) * 7);
  at.pitch += floating * (-y * 12 + Math.sin(phase + 1) * 3.5);
  at.roll += floating * Math.sin(phase + 0.6) * 2.4;
  if (showing && dirty) {
    fieldBox = orbit.getBoundingClientRect();
    anchors = clips.map((a) => {
      const { left, top, width } = a.getBoundingClientRect();
      const size = a.querySelector('img')!.offsetWidth;
      return new DOMRect(left + (width - size) / 2, top, size, size);
    });
  }
  stage.toggleAttribute('data-resting', !showing || !ambient);
  if (!showing && !resting && dirty) field.style.opacity = orbit.style.opacity = '0';
  if (showing && (dirty || ((ambient || interacting) && time - lastNetwork >= 31))) {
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
      resting ? 0 : clock * 0.64,
      focus,
      entry,
    );
    if (!resting) {
      nodes.forEach((el, i) => {
        const dx =
          x * ((i % 2 ? 1 : -1) * 12) +
          (i < 2 ? -1 : 1) * between(entry, 0, 0.75) * (view.compact ? 1 : 14);
        const drift = Math.sin(phase + i * 1.55) * (view.compact ? 1.8 : 3.5);
        const dy =
          y * (i % 2 ? -9 : 8) + drift * floating + between(entry, 0, 0.8) * (view.compact ? 0 : -8);
        const rotation = i % 2 ? -4 : 4;
        el.style.transform = `translate3d(${dx}px,${dy}px,0) rotate(${rotation * (x + entry)}deg)`;
      });
      field.style.opacity = String(1 - between(entry, 0.01, 0.49));
      field.style.transform = `translate3d(${-x * 10}px,${-y * 10}px,0) scale(${1.04 + entry * 0.35})`;
      orbit.style.opacity = String(1 - between(entry, 0.04, 0.54));
    }
  }
  if (!resting) {
    place(at, source);
    root.classList.add('in-flight');
    if (showing) emblem.style.setProperty('--aura', String(0.83 + 0.17 * Math.sin(phase - 0.8)));
    if (entry > 0.075) tracing = trail.update(at, time, view.width) || dirty;
    else if (tracing) {
      trail.reset();
      tracing = false;
    }
    if (tracing || (showing && ambient) || x !== targetX || y !== targetY || reverse !== remote)
      request();
  }
  if (dirty) {
    sceneEffects(view, resting);
    dirty = false;
  }
}
function request() {
  if (!raf && !document.hidden) raf = requestAnimationFrame(update);
}

function stopSceneNavigation() {
  if (sceneFrame) cancelAnimationFrame(sceneFrame);
  sceneFrame = 0;
  sceneNavigation = 0;
  root.removeAttribute('data-scene-navigation');
}

function sceneScrollTarget(target: HTMLElement) {
  const rootStyle = getComputedStyle(document.documentElement);
  const padding = parseFloat(rootStyle.scrollPaddingTop) || 0;
  const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
  return Math.max(0, Math.min(max, target.getBoundingClientRect().top + scrollY - padding - margin));
}

function followsLink(event: MouseEvent) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

function navigateScene(link: HTMLAnchorElement, event: MouseEvent) {
  if (!followsLink(event)) return;
  const target = document.querySelector<HTMLElement>(link.hash);
  if (!target) return;
  event.preventDefault();
  stopSceneNavigation();
  cancelWheelScroll();
  if (location.hash !== link.hash) {
    history.pushState(null, '', link.hash);
    window.dispatchEvent(new Event('hashchange'));
  }
  resize();
  const from = scrollY;
  const to = sceneScrollTarget(target);
  const distance = Math.abs(to - from);
  if (distance < 1) {
    window.scrollTo({ top: to, behavior: 'instant' });
    refresh();
    return;
  }
  sceneNavigation = performance.now();
  root.dataset.sceneNavigation = target.id;
  const duration = Math.min(980, Math.max(420, distance * 0.14));
  const started = sceneNavigation;
  const step = (time: number) => {
    if (started !== sceneNavigation) return;
    const progress = Math.min(1, (time - started) / duration);
    const eased = progress < 0.5 ? 2 * progress * progress : 1 - (-2 * progress + 2) ** 2 / 2;
    window.scrollTo({ top: from + (to - from) * eased, behavior: 'instant' });
    refresh();
    if (progress < 1) sceneFrame = requestAnimationFrame(step);
    else {
      sceneFrame = 0;
      resize();
      // A font swap or a resize may have moved the destination during the jump.
      window.scrollTo({ top: sceneScrollTarget(target), behavior: 'instant' });
      refresh();
      root.removeAttribute('data-scene-navigation');
      sceneNavigation = 0;
    }
  };
  sceneFrame = requestAnimationFrame(step);
}
function refresh() {
  dirty = true;
  request();
}

function resize() {
  if (holdingInitialLayout() || homeScrollActive()) {
    deferredResize = true;
    return;
  }
  deferredResize = false;
  trail.reset();
  pinRoute(prefersReducedMotion());
  refresh();
}

new IntersectionObserver(
  ([entry]) => {
    heroInView = entry.isIntersecting;
    lastTime = 0;
    refresh();
  },
  { rootMargin: `-${get('.td-header').offsetHeight}px 0px 0px`, threshold: 0.01 },
).observe(hero);

function showAmbientControl() {
  ambientControl.hidden = prefersReducedMotion();
  header.toggleAttribute('data-ambient-paused', ambientPaused);
  const action = (ambientPaused ? ambientControl.dataset.resume : ambientControl.dataset.pause)!;
  ambientControl.title = action;
  ambientControl.setAttribute('aria-label', action);
}
ambientControl.addEventListener('click', () => {
  ambientPaused = !ambientPaused;
  targetX = targetY = 0;
  lastTime = 0;
  showAmbientControl();
  refresh();
});
const modals = new MutationObserver(() => {
  modalOpen = Boolean(document.querySelector('dialog[open]'));
  targetX = targetY = 0;
  lastTime = 0;
  refresh();
});
for (const dialog of document.querySelectorAll('dialog'))
  modals.observe(dialog, { attributes: true, attributeFilter: ['open'] });

story.addEventListener('workbench-move', (event) => {
  position = (event as CustomEvent<number>).detail;
  request();
});
const resizeTargets = new ResizeObserver(resize);
for (const el of [
  header,
  get('.route-scene'),
  story,
  get('.home-plugins'),
  get('.gallery-frame'),
  get('.last-stage'),
])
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
    if (applied && !prefersReducedMotion()) {
      flourish = [
        prism.animate(
          [
            { rotate: '-75deg', scale: '.77', offset: 0 },
            { scale: '1.09', offset: 0.52 },
            { rotate: '0deg', scale: '1', offset: 0.78 },
            { rotate: '0deg', scale: '1', offset: 1 },
          ],
          { duration: 1100, easing: 'cubic-bezier(.18,.78,.27,1)' },
        ),
        panel.animate(
          [
            { scale: '.975', offset: 0 },
            { scale: '1', offset: 0.74 },
            { scale: '1', offset: 1 },
          ],
          { duration: 760, easing: 'ease-out' },
        ),
      ];
    }
    applied = palette;
  };
  onMotionPreferenceChange(stop);
  new MutationObserver(tint).observe(preview, { attributes: true, attributeFilter: ['style'] });
  tint();
}
new MutationObserver(refresh).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-theme'],
});
get('.route-switch').addEventListener('change', () => {
  if (prefersReducedMotion()) return;
  for (const motion of get('.conduit').getAnimations({ subtree: true })) {
    motion.currentTime = 0;
    motion.play();
  }
  refresh();
});
window.addEventListener('scroll', refresh, { passive: true });
function resizeScenes() {
  if (holdingInitialLayout() || homeScrollActive()) {
    deferredResize = true;
    return;
  }
  // The route precedes the workbench. Finish pinning it before restoring a
  // chapter, otherwise browser scroll anchoring can apply the offset twice.
  resize();
  story.dispatchEvent(new Event('home-layout-change'));
}
function syncViewport() {
  const changed = resizeHomeViewport();
  if (!changed && !deferredResize) return;
  resizeScenes();
  // Rotation can leave a smooth fragment scroll heading for the old layout.
  // Only a pending link activation can retarget it, never a lingering hash.
  const id = root.dataset.sceneNavigation;
  if (id && !touchPanning && location.hash === '#' + id) {
    stopSceneNavigation();
    window.scrollTo({ top: sceneScrollTarget(get('#' + id)), behavior: 'instant' });
    refresh();
  }
}
window.addEventListener('resize', syncViewport);
window.addEventListener('home-scroll-settled', () => {
  if (!sceneNavigation) root.removeAttribute('data-scene-navigation');
  // A webview may have kept its new size. Reconcile it at the top, where
  // changing the scroll distance of later sections cannot move the reader.
  if (scrollY <= 0) syncViewport();
});
window.addEventListener('pageshow', () => {
  // The initial load can finish after a swipe. A toolbar resize held during
  // that gesture must not be applied here while the reader is below the fold.
  if (holdingInitialLayout()) return;
  stopSceneNavigation();
  reverse = isRemote();
  resizeHomeViewport();
  resizeScenes();
});
for (const event of ['wheel', 'touchstart', 'pointerdown'])
  window.addEventListener(event, stopSceneNavigation, { capture: true, passive: true });
window.addEventListener('keydown', stopSceneNavigation);
window.addEventListener('blur', stopSceneNavigation);
for (const link of nav) link.addEventListener('click', (event) => navigateScene(link, event));
// Keep native link behavior, focus and history for the inline chapter links.
for (const link of root.querySelectorAll<HTMLAnchorElement>(
  '.scroll-cue, .skip-story, .gallery-skip',
)) {
  link.addEventListener('click', (event) => {
    if (followsLink(event)) root.dataset.sceneNavigation = link.hash.slice(1);
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopSceneNavigation();
  lastTime = 0;
  targetX = targetY = 0;
  if (document.hidden) {
    cancelAnimationFrame(raf);
    raf = 0;
    stage.setAttribute('data-resting', '');
  } else refresh();
});
header.addEventListener('pointermove', (event) => {
  if (!pointer.matches || !canAnimateHero() || event.pointerType === 'touch') return;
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
    if (!pointer.matches || prefersReducedMotion() || event.pointerType === 'touch') return;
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
    if (ev.pointerType !== 'mouse' || prefersReducedMotion()) return;
    const bounds = el.getBoundingClientRect();
    el.style.setProperty('--mx', ev.clientX - bounds.left + 'px');
    el.style.setProperty('--my', ev.clientY - bounds.top + 'px');
    el.dataset.glow = '';
  });
  const clear = () => el.removeAttribute('data-glow');
  el.addEventListener('pointerleave', clear);
  el.addEventListener('pointercancel', clear);
  onMotionPreferenceChange(clear);
}

onMotionPreferenceChange(() => {
  const focused = document.activeElement === ambientControl;
  showAmbientControl();
  if (prefersReducedMotion() && focused) get('.scroll-cue').focus({ preventScroll: true });
  x = y = targetX = targetY = 0;
  lastTime = clock = 0;
  root.classList.remove('in-flight');
  emblem.removeAttribute('data-depth');
  emblem.style.removeProperty('--signal');
  emblem.style.removeProperty('--aura');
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
// A native fragment scroll can finish at the offset measured before web fonts
// loaded. Correct only that first landing, never later scrolls with a stale hash.
if (location.hash === '#extensions') {
  const target = get('.home-plugins');
  const original = sceneScrollTarget(target);
  document.addEventListener(
    'scrollend',
    () => {
      if (
        touchPanning ||
        sceneNavigation ||
        location.hash !== '#extensions' ||
        Math.abs(scrollY - original) >= 1.5
      )
        return;
      const top = sceneScrollTarget(target);
      if (Math.abs(top - scrollY) >= 1.5) window.scrollTo({ top, behavior: 'instant' });
    },
    { once: true },
  );
}
void document.fonts.ready.then(resize);
void enableDepth();
showAmbientControl();
initGuidedScroll();
initWheelScroll();
