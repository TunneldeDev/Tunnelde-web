import { inspectDesktop, resetDesktop } from '@tunnelde/ui/desktop-preview';
import { swipeTarget } from './progress.mjs';
import { onMotionPreferenceChange, prefersReducedMotion } from './motion-preference';

export function enableSwiping(
  area: HTMLElement,
  select: (index: number) => void,
  current: () => number,
  last: number,
) {
  const desktop = area.querySelector<HTMLElement>('[data-desktop]')!;
  let chart: ReturnType<typeof inspectDesktop>;
  let start: { x: number; y: number; id: number; index: number } | undefined;
  const reset = () => {
    chart = undefined;
    start = undefined;
    area.removeAttribute('data-swipe');
    area.style.removeProperty('translate');
  };
  area.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) return reset();
    if (e.button !== 0) return;
    chart = inspectDesktop(desktop, e.clientX, e.clientY);
    if (chart) {
      area.setPointerCapture(e.pointerId);
      return;
    }
    start = { x: e.clientX, y: e.clientY, id: e.pointerId, index: current() };
    area.setPointerCapture(e.pointerId);
  });
  area.addEventListener('pointerleave', (e) => {
    if (!chart && e.pointerType === 'mouse') resetDesktop(desktop);
  });
  area.addEventListener('pointermove', (e) => {
    if (!start) {
      if (!inspectDesktop(desktop, e.clientX, e.clientY, chart) && e.pointerType === 'mouse')
        resetDesktop(desktop);
      return;
    }
    if (e.pointerId !== start.id) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx)) return reset();
    if (Math.abs(dx) < 5 && !area.hasAttribute('data-swipe')) return;
    const target = swipeTarget(dx, dy, area.offsetWidth, start.index, last);
    area.dataset.swipe = target === start.index ? 'drag' : target > start.index ? 'next' : 'back';
    if (!prefersReducedMotion()) area.style.translate = Math.tanh(dx / 110) * 22 + 'px 0';
  });
  area.addEventListener('pointerup', (e) => {
    if (!start || e.pointerId !== start.id) return;
    const next = swipeTarget(
      e.clientX - start.x,
      e.clientY - start.y,
      area.offsetWidth,
      start.index,
      last,
    );
    const index = start.index;
    reset();
    if (next !== index && current() === index) select(next);
  });
  for (const type of ['lostpointercapture', 'pointercancel']) area.addEventListener(type, reset);
  onMotionPreferenceChange(reset);
}
