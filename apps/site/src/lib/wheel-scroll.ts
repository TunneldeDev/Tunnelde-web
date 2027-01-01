import { wheelLimit } from './flight-pace';
import { flightPath, isRemote } from './journey';
import { wheelStep } from './progress.mjs';
import { onMotionPreferenceChange, prefersReducedMotion } from './motion-preference';

const wheelKeys = new Set([' ', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);
let frame = 0;

export const isWheelScrolling = () => frame !== 0;
export function cancelWheelScroll() {
  cancelAnimationFrame(frame);
  frame = 0;
}

export const homeOverlayOpen = () =>
  Boolean(document.querySelector('dialog[open], .td-picker[open], #td-menu[aria-expanded=true]'));

function notch(event: WheelEvent) {
  const mode = event.deltaMode;
  const delta = event.deltaY;
  if (mode === WheelEvent.DOM_DELTA_LINE && Number.isInteger(delta)) return delta * 40;
  if (mode !== WheelEvent.DOM_DELTA_PIXEL) return 0;
  const legacy = (event as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
  const ticks = Math.abs((legacy ?? 0) / 120);
  // Pixel units alone cannot identify a mouse. Require both the legacy tick
  // and a matching pixel step. Leave ambiguous or high-resolution input native.
  return ticks >= 1 &&
    Number.isInteger(ticks) &&
    (Math.abs(delta) === ticks * 100 || Math.abs(delta) === ticks * 120)
    ? delta
    : 0;
}

function hasLocalScroll(event: WheelEvent) {
  for (const node of event.composedPath()) {
    if (!(node instanceof Element)) continue;
    if (node === document.body || node === document.documentElement) break;
    if (
      node.matches(
        'select, textarea, input[type=number], [contenteditable]:not([contenteditable=false])',
      )
    )
      return true;
    const { overflowY, overscrollBehaviorY } = getComputedStyle(node);
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      (node.scrollHeight > node.clientHeight || overscrollBehaviorY !== 'auto')
    )
      return true;
  }
  return false;
}

export function initWheelScroll() {
  const fine = matchMedia('(any-pointer: fine)');
  let position = 0;
  let expected = 0;
  let goal = 0;
  let previous = 0;
  let velocity = 0;
  const blocked = () => prefersReducedMotion() || document.hidden || homeOverlayOpen();

  function update(time: number) {
    if (scrollY !== expected || blocked()) {
      cancelWheelScroll();
      return;
    }
    const path = flightPath();
    const reverse = isRemote();
    const limit = wheelLimit(position, Math.sign(goal - position), innerWidth, (top) =>
      path.follow(top, reverse),
    );
    ({ position, velocity } = wheelStep(position, goal, velocity, time - previous, innerHeight, limit));
    previous = time;
    if (Math.abs(position - expected) >= 0.5 || (position === goal && expected !== goal)) {
      window.scrollTo({ top: position, behavior: 'instant' });
      expected = scrollY;
    }
    if (position !== goal) frame = requestAnimationFrame(update);
    else {
      frame = 0;
      window.dispatchEvent(new Event('home-wheel-settled'));
    }
  }

  window.addEventListener(
    'wheel',
    (event) => {
      const delta = notch(event);
      if (
        !delta ||
        !event.isTrusted ||
        !fine.matches ||
        blocked() ||
        !event.cancelable ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.deltaX !== 0 ||
        event.deltaZ !== 0 ||
        hasLocalScroll(event)
      ) {
        cancelWheelScroll();
        return;
      }
      if (scrollY !== expected) cancelWheelScroll();
      const max = document.documentElement.scrollHeight - innerHeight;
      const sameDirection = frame && Math.sign(goal - position) === Math.sign(delta);
      const target = Math.round(Math.max(0, Math.min(max, (sameDirection ? goal : scrollY) + delta)));
      if (!frame && target === scrollY) return;
      event.preventDefault();
      if (!sameDirection) {
        position = expected = scrollY;
        velocity = 0;
        previous = performance.now();
      }
      goal = target;
      if (!frame) {
        // Discard an older smooth anchor/key scroll before taking ownership.
        window.scrollTo({ top: scrollY, behavior: 'instant' });
        frame = requestAnimationFrame(update);
      }
    },
    { passive: false },
  );
  window.addEventListener(
    'scroll',
    () => {
      if (frame && scrollY !== expected) cancelWheelScroll();
    },
    { passive: true },
  );
  for (const type of ['pointerdown', 'touchstart', 'focusin', 'click'])
    document.addEventListener(type, cancelWheelScroll, { capture: true, passive: true });
  document.addEventListener(
    'keydown',
    (event) => {
      if (wheelKeys.has(event.key) || event.key === 'Escape') cancelWheelScroll();
    },
    true,
  );
  for (const type of ['hashchange', 'pagehide', 'blur', 'resize'])
    window.addEventListener(type, cancelWheelScroll);
  document.addEventListener('visibilitychange', cancelWheelScroll);
  onMotionPreferenceChange(cancelWheelScroll);
}
