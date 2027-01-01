import { unit, between, magneticTarget, approach, chapterProgress } from './progress.mjs';
import { bindCharts, enableSwiping } from './demo-controls';
import { atGuidedPosition } from './guided-scroll';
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
const screens = all('.demo-scene');
const canvas = get('.demo-canvas');
const icons = all<SVGElement>('.demo-icons svg');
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
let layer = 0;
let lastFrame = 0;
let scrollDirty = true;
let stopTimer = 0;
let direction = 0;
let previous = window.scrollY;
let touching = false;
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
    icons[i].classList.toggle('current', active);
    if (!navigating && !active && panels[i].contains(document.activeElement))
      tabs[index].focus({ preventScroll: true });
    panels[i].inert = !active;
  });
}

const input = get('.typed-command');
const result = get('.terminal-results');
const transfer = get('.transfer');
const bar = get('.transfer div span');
const done = stage.querySelector<SVGElement>('.transfer svg:last-child')!;
const file = get('.drag-file');
const received = get('.file-panel:nth-child(2) .file-3');
const curves = bindCharts(stage);
const query = get('.demo-query span');
const hit = get('.demo-hit');
const commands = get('.demo-commands');
const output = get('.demo-output');

function animateScene(i: number, time: number) {
  if (i === 0) {
    const count = Math.floor(between(time, -0.7, -0.25) * 7);
    input.style.clipPath = 'inset(0 ' + (100 - (count * 100) / 7) + '% 0 0)';
    const show = between(time, -0.26, -0.035);
    result.style.opacity = String(show);
    result.style.transform = 'translateY(' + (1 - show) * 10 + 'px)';
  } else if (i === 1) {
    const move = between(time, -0.45, -0.17);
    file.style.transform =
      'translate3d(' +
      move * 44 +
      'cqw,' +
      -Math.sin(Math.PI * move) * 11 +
      'cqw,0) rotate(' +
      -6 * Math.sin(Math.PI * move) +
      'deg)';
    file.style.opacity = String(between(time, -0.5, -0.44) * (1 - between(time, -0.2, -0.13)));
    received.style.opacity = String(between(time, -0.17, -0.08));
    transfer.style.opacity = String(between(time, -0.24, -0.14));
    bar.style.transform = 'scaleX(' + between(time, -0.18, 0) + ')';
    done.style.opacity = String(between(time, -0.04, 0));
  } else if (i === 2) {
    curves.forEach(({ graph, marker }, j) => {
      const amount = between(time, -0.49 + 0.03 * j, -0.08 + 0.025 * j);
      graph.style.clipPath = 'inset(0 ' + (100 - amount * 100) + '% 0 0)';
      marker.style.opacity = String(between(time, -0.13, 0));
      marker.style.transform = 'translateX(' + -80 * (1 - between(time, -0.16, 0)) + 'px)';
    });
  } else {
    query.style.clipPath =
      'inset(0 ' + (100 - Math.floor(between(time, -0.47, -0.25) * 5) * 20) + '% 0 0)';
    const found = between(time, -0.31, -0.19);
    hit.style.opacity = String(found);
    hit.style.transform = 'translateY(' + (1 - found) * 10 + 'px)';
    commands.style.opacity = String(between(time, -0.27, -0.11));
    commands.style.transform = 'translateX(' + (1 - between(time, -0.27, -0.11)) * 32 + 'px)';
    output.style.opacity = String(between(time, -0.14, 0));
  }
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

// Scroll controls the contents of a scene. The incoming page slides over an
// opaque page, and always finishes its short travel if the reader stops.
function draw(p: number, dt: number, immediate = false) {
  if (selectedGoal !== null && Math.abs(p - selectedGoal) < 0.005) selectedGoal = null;
  change(selectedGoal ?? Math.max(0, Math.min(last, Math.floor(p + 0.5))));
  if (immediate || Math.abs(layer - step) > 1.5) layer = step;
  else layer = approach(layer, step, dt, 70);
  if (Math.abs(layer - step) < 0.01) layer = step;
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
  screens.forEach((screen, i) => {
    const delta = i - layer;
    if (Math.abs(delta) >= 1) {
      screen.style.visibility = 'hidden';
      return;
    }
    screen.style.visibility = 'visible';
    // Preserve the full moving edge at fractional device pixel ratios.
    const y = delta < 0 ? delta * 12 : delta * 100;
    screen.style.transform = 'translate3d(0,' + y + '%,0)';
    // A stop at the chapter boundary must show an action already in progress.
    const time = i === 0 ? p : (p - i) * 0.72;
    animateScene(i, i === step && playback !== null ? playback : enabled ? time : 0);
  });
}

function measure() {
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
  enabled = !prefersReducedMotion() && innerWidth >= 310 && innerHeight >= (compact ? 670 : 640);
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
  if (anchor !== null && changed) {
    window.scrollTo({ top: startY + (enabled ? anchor * distance : 0), behavior: 'instant' });
  }
  direction = 0;
  previous = scrollY;
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  lastFrame = 0;
  progress = enabled ? chapterProgress(scrollY - startY, distance) : Math.max(0, step);
  pose = progress;
  draw(pose, 0, true);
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
  draw(pose, dt);
  if (pose !== progress || layer !== step) queue();
  else lastFrame = 0;
}
function queue() {
  if (!frame && inView && enabled) frame = requestAnimationFrame(update);
}
function seek(index: number, select = true) {
  if (!enabled) {
    anchor = index;
    selectedGoal = null;
    draw(index, 0, true);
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
window.addEventListener('wheel', interrupt, { passive: true });
window.addEventListener('pointerdown', interrupt, { passive: true });
window.addEventListener('keydown', (event) => {
  if (
    !event.defaultPrevented &&
    ['PageUp', 'PageDown', 'Home', 'End', 'ArrowDown', 'ArrowUp', ' '].includes(event.key)
  )
    interrupt();
});
window.addEventListener(
  'touchstart',
  () => {
    touching = true;
    interrupt();
  },
  { passive: true },
);
window.addEventListener('touchend', () => (touching = false), { passive: true });
window.addEventListener('touchcancel', () => (touching = false), { passive: true });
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
window.addEventListener('resize', measure);
window.addEventListener('pageshow', measure);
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
