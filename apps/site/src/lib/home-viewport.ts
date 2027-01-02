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
  if (event.type === 'touchmove') touchPanning = true;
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
  home.removeAttribute('data-scroll-active');
});

export function resizeHomeViewport() {
  if (width === innerWidth && touchPanning) return false;
  const height = readHeight();
  if (width === innerWidth && height === homeHeight) return false;
  // Rotation requires the new geometry immediately, but does not end a pan.
  width = innerWidth;
  homeHeight = height;
  applyHeight();
  return true;
}
