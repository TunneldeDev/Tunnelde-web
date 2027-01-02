import { unit, between, magneticTarget, approach, chapterProgress } from './progress.mjs';
import { mountDesktop, showDesktop } from '@tunnelde/ui/desktop-preview';
import { enableSwiping } from './demo-controls';
import { atGuidedPosition } from './guided-scroll';
import { holdingInitialLayout, homeHeight, homeScrollActive, touchPanning } from './home-viewport';
import { isWheelScrolling } from './wheel-scroll';
import { onMotionPreferenceChange, prefersReducedMotion } from './motion-preference';
const stage = document.querySelector<HTMLElement>('.story')!;
const get = <T extends HTMLElement = HTMLElement>(query: string) => stage.querySelector<T>(query)!;
const all = <T extends Element = HTMLElement>(query: string) =>
  Array.from(stage.querySelectorAll<T>(query));
const tabs = all<HTMLButtonElement>('[role=tab]');
const panels = all('[role=tabpanel]');
const pin = get('.story-pin');
const inner = get('.story-shell');
const track = get('.story-rail');
const position = get('.story-position span');
const waves = get('.story-waves');
const desktop = get('[data-desktop]');
mountDesktop(desktop);
const canvas = get('.demo-canvas');
const zoom = get<HTMLDialogElement>('#zoom');
const zoomButton = get<HTMLButtonElement>('.story-zoom');
const shots = all<HTMLImageElement>('#zoom img');
const framed = get('.demo-window');
const narrow = matchMedia('(max-width: 900px)');
const last = tabs.length - 1;
const glow = ['#66dfff', '#52edc5', '#7caaff', '#b099fc'];
const ink = ['#0969da', '#096942', '#2356b5', '#7433b9'];
const replay = get<HTMLButtonElement>('.story-replay');
let replayStart = 0;
let replayFrame = 0;
let playback: number | null = null;
let step = -1;
let enabled = false;
let inView = false;
let frame = 0;
let offset = 0;
let distance = 0;
let progress = 0;
let pose = 0;
let lastFrame = 0;
let scrollDirty = true;
let stopTimer = 0;
let direction = 0;
let previous = window.scrollY;
let touching = false;
// Native touch scrolling belongs to the reader. Keep the touch input source
// across the compositor's momentum frames so scrollend cannot start a second
// programmatic chapter scroll on top of it.
let touchScroll = false;
let navigating = false;
let linkFrom: number | null = null;
let startY = 0;
let selectedGoal: number | null = null;
let anchor: number | null = null;

function change(index: number) {
  if (step === index) return;
  endPlayback();
  stage.dataset.direction = step > index ? 'back' : 'next';
  step = index;
  zoomButton.hidden = !shots[index];
  stage.style.setProperty('--chapter', glow[index]);
  stage.style.setProperty('--chapter-dark', ink[index]);
  track.style.setProperty('--step', String(index));
  canvas.style.setProperty('--shine', glow[index]);
  position.textContent = '0' + (index + 1);
  tabs.forEach((tab, i) => {
    const active = i === index;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    if (!navigating && !active && panels[i].contains(document.activeElement))
      tabs[index].focus({ preventScroll: true });
    panels[i].inert = !active;
  });
}

const scenes = ['terminal', 'files', 'monitor', 'plugins'];
function animateScene(i: number, time: number) {
  const amount = between(time, i === 0 ? -0.7 : -0.49, 0);
  showDesktop(desktop, { scene: scenes[i], amount });
}

function endPlayback() {
  if (replayFrame) cancelAnimationFrame(replayFrame);
  replayFrame = 0;
  playback = null;
  replay.removeAttribute('data-playing');
}

function playScene() {
  endPlayback();
  if (prefersReducedMotion()) return;
  replayStart = performance.now();
  replay.dataset.playing = '';
  const tick = (now: number) => {
    const t = unit((now - replayStart) / 1550);
    playback = (t - 1) * (step === 0 ? 0.7 : 0.49);
    animateScene(step, playback);
    if (t < 1) replayFrame = requestAnimationFrame(tick);
    else endPlayback();
  };
  tick(replayStart);
}

// Chapter changes activate tabs inside the same desktop workspace.
function draw(p: number) {
  if (selectedGoal !== null && Math.abs(p - selectedGoal) < 0.005) selectedGoal = null;
  change(selectedGoal ?? Math.max(0, Math.min(last, Math.floor(p + 0.5))));
  const fraction = String(unit(p / last));
  position.parentElement!.style.setProperty('--scroll', fraction);
  waves.style.setProperty('--scroll', fraction);
  stage.dispatchEvent(new CustomEvent('workbench-move', { detail: enabled ? p : step }));
  const entry = enabled ? between(p, -1.03, -0.04) : 1;
  const exit = enabled ? between(p, last + 0.05, last + 1.08) : 0;
  const scale = 0.88 + entry * 0.12 - exit * 0.08;
  framed.style.transform =
    'translate3d(0,' +
    ((1 - entry) * 24 - exit * 15) +
    'px,0) rotateY(' +
    ((1 - entry) * -10 + exit * 6) +
    'deg) rotateX(' +
    (1 - entry) * 5 +
    'deg) scale(' +
    scale +
    ')';
  const time = step === 0 ? p : (p - step) * 0.72;
  animateScene(step, playback ?? (enabled ? time : 0));
}

function measure() {
  if (holdingInitialLayout() || homeScrollActive()) return;
  const top = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--header-height'),
  );
  // Use the previous dimensions. CSS may have already resized the sticky
  // container before the resize event, especially on device rotation.
  if (enabled) {
    const saved = chapterProgress(previous - startY, distance);
    anchor = saved >= 0 && saved <= last ? (selectedGoal ?? saved) : null;
  } else if (anchor !== null && Math.abs(previous - startY) > Math.max(120, pin.clientHeight / 2)) {
    anchor = null;
  }
  const compact = narrow.matches;
  track.setAttribute('aria-orientation', compact ? 'horizontal' : 'vertical');
  enabled = !prefersReducedMotion() && innerWidth >= 310 && homeHeight >= (compact ? 670 : 640);
  stage.classList.toggle('flowing', enabled);
  if (
    enabled &&
    (inner.offsetHeight > pin.clientHeight - 8 ||
      (compact && inner.clientWidth < Math.min(320, innerWidth - 38)))
  ) {
    enabled = false;
    stage.classList.remove('flowing');
  }
  const oldDistance = distance;
  offset = top;
  distance = (stage.offsetHeight - pin.offsetHeight) / last;
  if (distance < 1) enabled = false;
  const nextStart = scrollY + stage.getBoundingClientRect().top - offset;
  const changed = enabled
    ? distance !== oldDistance || Math.abs(startY - nextStart) > 1
    : oldDistance > 0;
  startY = nextStart;
  if (anchor !== null && changed && !touchPanning && !stage.closest('[data-scene-navigation]')) {
    window.scrollTo({ top: startY + (enabled ? anchor * distance : 0), behavior: 'instant' });
  }
  direction = 0;
  previous = scrollY;
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  lastFrame = 0;
  progress = enabled ? chapterProgress(scrollY - startY, distance) : Math.max(0, step);
  pose = progress;
  draw(pose);
}
function update(now: number) {
  frame = 0;
  if (!enabled || !inView) return;
  if (scrollDirty) {
    progress = chapterProgress(scrollY - startY, distance);
    scrollDirty = false;
  }
  const dt = Math.min(54, now - lastFrame);
  lastFrame = now;
  pose = Math.abs(progress - pose) > 1.5 ? progress : approach(pose, progress, dt, 44);
  draw(pose);
  if (pose !== progress) queue();
  else lastFrame = 0;
}
function queue() {
  if (!frame && inView && enabled) frame = requestAnimationFrame(update);
}
function seek(index: number, select = true) {
  if (!enabled) {
    anchor = index;
    selectedGoal = null;
    draw(index);
    playScene();
    return;
  }
  const y = scrollY + stage.getBoundingClientRect().top - offset + distance * index;
  if (select) {
    selectedGoal = index;
    change(index);
    playScene();
  }
  if (Math.abs(y - scrollY) < 1) {
    selectedGoal = null;
    return;
  }
  navigating = true;
  window.scrollTo({ top: y, behavior: 'smooth' });
}
function settle() {
  // Bringing the link into view can send its own scrollend after the click,
  // before fragment navigation has moved even a pixel.
  if (linkFrom === scrollY) return;
  linkFrom = null;
  if (navigating) {
    navigating = false;
    return;
  }
  if (
    !enabled ||
    !inView ||
    touching ||
    touchScroll ||
    stage.closest('[data-scene-navigation]') ||
    atGuidedPosition() ||
    isWheelScrolling() ||
    document.querySelector('dialog[open]')
  )
    return;
  const target = magneticTarget(
    chapterProgress(offset - stage.getBoundingClientRect().top, distance),
    direction,
    last,
  );
  if (target !== null) seek(target, false);
}
const interrupt = () => {
  linkFrom = null;
  selectedGoal = null;
  navigating = false;
};
// Tabs and charts are interactive before the native chapter scroll has
// finished. A tap or a horizontal drag belongs to the chapter already on
// screen. Only hand it back to scroll position once a vertical pan starts.
let chapterTouch: Touch | undefined;
function stopChapterScroll() {
  if (navigating) window.scrollTo({ top: scrollY, behavior: 'instant' });
  interrupt();
}
for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href="#workbench"]')) {
  link.addEventListener('click', (event) => {
    if (
      enabled &&
      event.button === 0 &&
      !event.defaultPrevented &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !event.shiftKey
    )
      linkFrom = scrollY;
  });
}
window.addEventListener(
  'wheel',
  () => {
    touchScroll = false;
    interrupt();
  },
  { passive: true },
);
window.addEventListener(
  'pointerdown',
  (event) => {
    touchScroll = event.pointerType === 'touch';
    if (touchScroll) return;
    interrupt();
  },
  { passive: true },
);
window.addEventListener('keydown', (event) => {
  if (
    !event.defaultPrevented &&
    ['PageUp', 'PageDown', 'Home', 'End', 'ArrowDown', 'ArrowUp', ' '].includes(event.key)
  ) {
    touchScroll = false;
    interrupt();
  }
});
window.addEventListener(
  'touchstart',
  (event) => {
    touchScroll = true;
    touching = true;
    chapterTouch =
      selectedGoal !== null && event.touches.length === 1 && stage.contains(event.target as Node)
        ? event.touches[0]
        : undefined;
    if (!chapterTouch) stopChapterScroll();
  },
  { passive: true },
);
window.addEventListener(
  'touchmove',
  (event) => {
    if (!chapterTouch) return;
    const touch = event.touches[0];
    const dy = Math.abs(touch.clientY - chapterTouch.clientY);
    if (dy <= 9 || dy <= Math.abs(touch.clientX - chapterTouch.clientX)) return;
    chapterTouch = undefined;
    stopChapterScroll();
  },
  { passive: true },
);
function endTouch(event: TouchEvent) {
  touching = event.touches.length > 0;
  chapterTouch = undefined;
}
window.addEventListener('touchend', endTouch, { passive: true });
window.addEventListener('touchcancel', endTouch, { passive: true });
window.addEventListener(
  'scroll',
  () => {
    // Finish the native fragment scroll before its last compositor frame
    // can overwrite a new scroll. A lingering hash alone never owns input.
    if (linkFrom !== null && enabled && Math.abs(scrollY - startY) < 3) {
      linkFrom = null;
      window.scrollTo({ top: startY, behavior: 'instant' });
    }
    // A tab selection scrolls to its own chapter while the replay runs.
    // Manual scrolling should immediately hand control back to the reader.
    if (enabled && !navigating && playback !== null) endPlayback();
    direction = Math.sign(scrollY - previous);
    previous = scrollY;
    scrollDirty = true;
    queue();
    if (inView && enabled && !('onscrollend' in document)) {
      clearTimeout(stopTimer);
      stopTimer = window.setTimeout(settle, 160);
    }
  },
  { passive: true },
);
document.addEventListener('scrollend', settle);
window.addEventListener('home-wheel-settled', settle);
new IntersectionObserver(
  ([entry]) => {
    inView = entry.isIntersecting;
    if (!inView) endPlayback();
    scrollDirty = true;
    queue();
  },
  { rootMargin: '160px' },
).observe(stage);
onMotionPreferenceChange(() => {
  endPlayback();
  measure();
});
new ResizeObserver(measure).observe(document.querySelector('.port-route')!);
stage.addEventListener('home-layout-change', measure);
void document.fonts.ready.then(measure);
measure();
enableSwiping(canvas, seek, () => step, last);
replay.addEventListener('click', playScene);
stage.addEventListener('guided-workbench-chapter', (event) => {
  if (!enabled && !prefersReducedMotion()) seek((event as CustomEvent<number>).detail);
});

tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => seek(i));
  tab.addEventListener('keydown', (event) => {
    let next = i;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = (i + 1) % tabs.length;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = (i + last) % tabs.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    tabs[next].focus({ preventScroll: true });
    seek(next);
  });
});
const viewer = get('.zoom-view');
const resize = get<HTMLButtonElement>('.zoom-resize');
function enlarge(active: boolean, point?: MouseEvent) {
  const image = viewer.querySelector<HTMLImageElement>('img:not([hidden])')!;
  const box = image.getBoundingClientRect();
  const x = point ? (point.clientX - box.left) / box.width : 0.5;
  const y = point ? (point.clientY - box.top) / box.height : 0.5;
  resize.setAttribute('aria-pressed', String(active));
  viewer.classList.toggle('actual', active);
  if (active) {
    viewer.scrollLeft = x * image.offsetWidth - viewer.clientWidth / 2;
    viewer.scrollTop = y * image.offsetHeight - viewer.clientHeight / 2;
    viewer.focus({ preventScroll: true });
  }
}
zoomButton.addEventListener('click', () => {
  shots.forEach((shot, i) => (shot.hidden = i !== step));
  get('.zoom-title').textContent = shots[step].alt;
  zoom.showModal();
  enlarge(false);
});
// Touch users pan with native scrolling. Support click-and-drag on desktops.
let pan: { x: number; y: number; left: number; top: number } | null = null;
let dragged = false;
viewer.addEventListener('pointerdown', (event) => {
  dragged = false;
  if (
    event.pointerType !== 'mouse' ||
    event.button !== 0 ||
    !viewer.classList.contains('actual') ||
    !(event.target instanceof HTMLImageElement)
  )
    return;
  pan = { x: event.clientX, y: event.clientY, left: viewer.scrollLeft, top: viewer.scrollTop };
  event.target.setPointerCapture(event.pointerId);
});
viewer.addEventListener('pointermove', (event) => {
  if (!pan) return;
  const dx = event.clientX - pan.x,
    dy = event.clientY - pan.y;
  if (Math.hypot(dx, dy) > 4) dragged = true;
  if (dragged) viewer.scrollTo(pan.left - dx, pan.top - dy);
});
viewer.addEventListener('lostpointercapture', () => (pan = null));
viewer.addEventListener('click', (event) => {
  if (!dragged && event.target instanceof HTMLImageElement)
    enlarge(!viewer.classList.contains('actual'), event);
});
resize.addEventListener('click', () => enlarge(!viewer.classList.contains('actual')));
get('.zoom-close').addEventListener('click', () => zoom.close());
zoom.addEventListener('click', (event) => {
  if (event.target === zoom) zoom.close();
});
