import { onMotionPreferenceChange } from './motion-preference';

// The sticky sections use svh. Mobile toolbar motion can change innerHeight
// mid-fling without changing that layout, even after the last touch event.
const home = document.querySelector<HTMLElement>('.home-story')!;
const readHeight = () => parseFloat(getComputedStyle(home).minHeight) || innerHeight;
let width = innerWidth;
export let homeHeight = readHeight();
export let touchPanning = false;
let fingerDown = false;
let awaitingScrollEnd = false;
let idleTimer = 0;

// A first swipe can outrun the web fonts. A different line count may then add
// an entire sticky section above the reader, even after momentum has stopped.
let heldSections: HTMLElement[] = [];
export const holdingInitialLayout = () => heldSections.length > 0;
function holdInitialLayout() {
  if (
    holdingInitialLayout() ||
    (document.readyState === 'complete' && document.fonts.status === 'loaded')
  )
    return;
  heldSections = [...home.querySelectorAll<HTMLElement>(':scope > section')];
  // Batch the reads. Allow longer text to grow while reserving the space of
  // shorter text until the reader is at the top or the viewport changes.
  const heights = heldSections.map((section) => getComputedStyle(section).height);
  heldSections.forEach((section, i) => (section.style.minHeight = heights[i]));
}
function releaseInitialLayout() {
  for (const section of heldSections) section.style.removeProperty('min-height');
  heldSections = [];
}
onMotionPreferenceChange(releaseInitialLayout);

// Some webviews resize even the layout viewport as their controls slide.
// Keep the scroll distances in CSS and JS together for the whole gesture.
// Do not replay a deferred correction at scrollend.
function applyHeight() {
  home.style.setProperty('--home-height', homeHeight + 'px');
  home.toggleAttribute('data-short', homeHeight <= 650);
}
applyHeight();

function settle() {
  // A busy main thread can miss compositor frames. Wait for native scrollend
  // as well as idle, except for horizontal gestures and older browsers.
  if (fingerDown || awaitingScrollEnd || idleTimer) return;
  touchPanning = false;
  if (!home.hasAttribute('data-scroll-active')) return;
  home.removeAttribute('data-scroll-active');
  window.dispatchEvent(new Event('home-scroll-settled'));
}
function markActive() {
  home.setAttribute('data-scroll-active', '');
  clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => {
    idleTimer = 0;
    settle();
  }, 140);
}
function onTouch(event: TouchEvent) {
  fingerDown = event.touches.length > 0;
  // Another finger landing can interrupt momentum without a final scrollend.
  if (event.type === 'touchstart') awaitingScrollEnd = false;
  if (event.type === 'touchmove' && !touchPanning) {
    holdInitialLayout();
    touchPanning = true;
  }
  // A pause with the finger still down may outlast the idle timer. Allow
  // the first momentum frame to arrive after lift before settling.
  markActive();
}
for (const event of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const)
  window.addEventListener(event, onTouch, { passive: true });
window.addEventListener('wheel', markActive, { passive: true });
window.addEventListener(
  'scroll',
  () => {
    awaitingScrollEnd = touchPanning && 'onscrollend' in document;
    markActive();
  },
  { passive: true },
);
window.addEventListener('scrollend', () => {
  awaitingScrollEnd = false;
  settle();
});
window.addEventListener('pagehide', () => {
  clearTimeout(idleTimer);
  idleTimer = 0;
  fingerDown = awaitingScrollEnd = touchPanning = false;
  releaseInitialLayout();
  home.removeAttribute('data-scroll-active');
});

export function resizeHomeViewport() {
  if (width === innerWidth && touchPanning) return false;
  const height = readHeight();
  const backAtTop = holdingInitialLayout() && scrollY <= 0;
  if (width === innerWidth && height === homeHeight && !backAtTop) return false;
  // Rotation requires the new geometry immediately, but does not end a pan.
  width = innerWidth;
  homeHeight = height;
  releaseInitialLayout();
  applyHeight();
  return true;
}
