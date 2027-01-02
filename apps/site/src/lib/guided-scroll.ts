import { guidedLeg } from './flight-pace';
import { homeHeight } from './home-viewport';
import { flightPath, isRemote } from './journey';
import { cancelWheelScroll, homeOverlayOpen } from './wheel-scroll';
import { onMotionPreferenceChange, prefersReducedMotion } from './motion-preference';

type Stop = { top: number; dwell: number; chapter?: number };
type State = 'idle' | 'running' | 'paused' | 'complete';
let guidedY: number | undefined;

// A guided stop owns the current scroll position until native scrolling moves it.
export const atGuidedPosition = () => scrollY === guidedY;

export function initGuidedScroll() {
  const get = <T extends HTMLElement = HTMLElement>(query: string) => document.querySelector<T>(query)!;
  const header = get('.td-header');
  const start = get<HTMLButtonElement>('[data-tour-start]');
  const control = get<HTMLButtonElement>('[data-tour-control]');
  const label = get('[data-tour-label]');
  const status = get('[data-complete]');
  const route = get('.port-route');
  const track = get('.story');
  const pin = get('.story-pin');
  const chapters = track.querySelectorAll('[role=tab]');
  const studio = document.querySelector<HTMLElement>('.studio-scene');
  const extensions = get('.home-plugins');
  const showcase = get('.showcase');
  const gallery = get('.gallery-frame');
  const grid = get('.plug-grid');
  const plugins = [...gallery.querySelectorAll<HTMLElement>('.plug-grid > a')];
  const closing = get('.closing-copy');
  const blocked = () => document.hidden || prefersReducedMotion() || homeOverlayOpen();
  let state: State = 'idle';
  let stops: Stop[] = [];
  let next = 0;
  let from = scrollY;
  let expected = scrollY;
  let elapsed = 0;
  let previous = 0;
  let frame = 0;
  let timer = 0;
  let holdUntil = 0;
  let remaining = 0;
  let remeasure = true;
  let leg: ReturnType<typeof guidedLeg> | undefined;

  function measure() {
    const inset = header.offsetHeight;
    const room = homeHeight - inset;
    const max = document.documentElement.scrollHeight - innerHeight;
    const y = (el: HTMLElement) => el.getBoundingClientRect().top + scrollY;
    const center = (el: HTMLElement, fraction: number) =>
      y(el) + el.offsetHeight / 2 - inset - room * fraction;
    // Reuse the fragment offsets, including the sticky relay midpoint and
    // the studio's layout-dependent focus shift.
    const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
    const anchor = (el: HTMLElement) =>
      y(el) - padding - parseFloat(getComputedStyle(el).scrollMarginTop);
    const pinSpan = track.offsetHeight - pin.offsetHeight;
    const workbench = pinSpan > 1 ? y(track) - inset : y(get('.story-shell')) - inset - 12;
    const dock = get('.arrival-core');
    const pinOffset = Number.parseFloat(getComputedStyle(gallery).top);
    const last = Math.max(center(dock, 0.3), y(closing) + closing.offsetHeight + 24 - innerHeight);
    const points: Stop[] = [
      {
        top: anchor(route),
        dwell: 760,
      },
      ...Array.from(chapters, (_, chapter) => ({
        top: workbench + (pinSpan * chapter) / (chapters.length - 1),
        dwell: 860,
        chapter,
      })),
    ];
    if (studio) points.push({ top: anchor(extensions), dwell: 760 });
    points.push(
      ...plugins.map((plugin, i) => ({
        top: showcase.classList.contains('sequenced')
          ? y(showcase) -
            pinOffset +
            ((showcase.offsetHeight - gallery.offsetHeight) * (i + 0.69)) / plugins.length
          : y(grid) + plugin.offsetTop - inset - Math.max(12, (room - plugin.offsetHeight) / 2),
        dwell: 760,
      })),
      { top: last, dwell: 1350 },
    );
    for (const [i, point] of points.entries())
      point.top = Math.round(Math.max(points[i - 1]?.top ?? 0, Math.min(max, point.top)));
    stops = points;
    remeasure = false;
  }

  function show(nextState: State) {
    state = nextState;
    const action = {
      idle: start.dataset.start!,
      running: control.dataset.pause!,
      paused: control.dataset.resume!,
      complete: control.dataset.replay!,
    }[state];
    start.dataset.state = control.dataset.state = state;
    label.textContent = action;
    control.title = action;
    control.setAttribute('aria-label', action);
    start.hidden = prefersReducedMotion();
    control.hidden = start.hidden || state === 'idle';
    status.textContent = state === 'complete' ? status.dataset.complete! : '';
  }

  function stop(nextState: 'paused' | 'complete' = 'paused') {
    if (state !== 'running') return;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    remaining = Math.max(0, holdUntil - performance.now());
    holdUntil = 0;
    elapsed = previous = 0;
    show(nextState);
  }

  function move(top: number) {
    if (Math.abs(top - expected) < 0.5) return;
    window.scrollTo({ top, behavior: 'instant' });
    guidedY = expected = scrollY;
  }
  function hold(duration: number) {
    holdUntil = performance.now() + duration;
    timer = window.setTimeout(() => {
      if (blocked()) {
        stop();
        return;
      }
      holdUntil = remaining = 0;
      next++;
      if (next === stops.length) stop('complete');
      else {
        from = scrollY;
        elapsed = previous = 0;
        frame = requestAnimationFrame(tick);
      }
    }, duration);
  }

  function tick(time: number) {
    if (scrollY !== expected || document.hidden || prefersReducedMotion()) {
      stop();
      return;
    }
    if (remeasure) {
      measure();
      from = scrollY;
      elapsed = previous = 0;
    }
    const point = stops[next];
    if (!previous || !leg) {
      const path = flightPath();
      const reverse = isRemote();
      leg = guidedLeg(from, point.top, innerWidth, homeHeight - header.offsetHeight, (top) =>
        path.follow(top, reverse),
      );
    } else elapsed += Math.min(36, time - previous);
    previous = time;
    if (elapsed >= leg.duration) {
      if (point.top >= scrollY) move(point.top);
      if (point.chapter !== undefined)
        track.dispatchEvent(new CustomEvent('guided-workbench-chapter', { detail: point.chapter }));
      control.style.setProperty('--tour-progress', ((next + 1) / stops.length) * 100 + '%');
      hold(point.dwell);
      return;
    }
    move(leg.at(elapsed));
    frame = requestAnimationFrame(tick);
  }

  function toggle() {
    if (state === 'running') {
      stop();
      return;
    }
    if (blocked()) return;
    cancelWheelScroll();
    const continuing = state === 'paused' && scrollY === expected;
    // Cancel any smooth anchor scroll that was still settling when play was pressed.
    window.scrollTo({ top: scrollY, behavior: 'instant' });
    expected = scrollY;
    measure();
    if (!continuing) {
      next = stops.findIndex((point) => point.top >= scrollY - 1);
      remaining = 0;
    }
    if (state === 'complete') {
      move(0);
      next = 0;
    } else if (next === -1) {
      show('complete');
      return;
    }
    from = guidedY = expected = scrollY;
    const completed = next + Number(remaining > 0);
    control.style.setProperty('--tour-progress', (completed / stops.length) * 100 + '%');
    show('running');
    control.focus({ preventScroll: true });
    if (remaining) hold(remaining);
    else frame = requestAnimationFrame(tick);
  }

  const takeOver = (event: Event) => {
    if (
      event.target instanceof Node &&
      !start.contains(event.target) &&
      !control.contains(event.target)
    )
      stop();
  };
  start.addEventListener('click', toggle);
  control.addEventListener('click', toggle);
  for (const event of ['pointerdown', 'click', 'focusin'])
    document.addEventListener(event, takeOver, { capture: true, passive: true });
  window.addEventListener('wheel', () => stop(), { passive: true, capture: true });
  window.addEventListener(
    'scroll',
    () => {
      if (scrollY !== guidedY) guidedY = undefined;
      if (scrollY !== expected) stop();
    },
    { passive: true },
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (
        [
          'Tab',
          'Escape',
          'Home',
          'End',
          'PageUp',
          'PageDown',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
        ].includes(event.key)
      )
        stop();
      else if (event.key === ' ' || event.key === 'Enter') takeOver(event);
    },
    true,
  );
  for (const event of ['hashchange', 'pagehide', 'blur']) window.addEventListener(event, () => stop());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  });
  const overlays = new MutationObserver(() => {
    if (state === 'running' && blocked()) stop();
  });
  for (const overlay of document.querySelectorAll('dialog, .td-picker, #td-menu'))
    overlays.observe(overlay, { attributes: true, attributeFilter: ['open', 'aria-expanded'] });
  const layout = new ResizeObserver(() => {
    remeasure = true;
  });
  for (const section of [header, route, track, extensions, showcase, closing]) layout.observe(section);
  track.addEventListener('home-layout-change', () => {
    remeasure = true;
  });
  onMotionPreferenceChange(() => {
    const focused = document.activeElement;
    stop();
    show(state);
    if (prefersReducedMotion()) {
      if (focused === control)
        header.querySelector<HTMLElement>('.td-brand')?.focus({ preventScroll: true });
      if (focused === start) get('.scroll-cue').focus({ preventScroll: true });
    }
  });
  show('idle');
}
