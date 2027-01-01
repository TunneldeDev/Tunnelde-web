import { swipeTarget, unit, valueAt } from './progress.mjs';
import { onMotionPreferenceChange, prefersReducedMotion } from './motion-preference';

export function enableSwiping(
  area: HTMLElement,
  select: (index: number) => void,
  current: () => number,
  last: number,
) {
  let start: { x: number; y: number; id: number; index: number } | undefined;
  const reset = () => {
    start = undefined;
    area.removeAttribute('data-swipe');
    area.style.removeProperty('translate');
  };
  area.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) return reset();
    if (e.button !== 0 || (e.target instanceof Element && e.target.closest('.demo-chart svg'))) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId, index: current() };
    area.setPointerCapture(e.pointerId);
  });
  area.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id) return;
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

export function bindCharts(root: HTMLElement) {
  const readings = [...root.querySelectorAll<HTMLElement>('.demo-chart')].map((chart) => {
    const graph = chart.querySelector('svg')!;
    const line = graph.querySelector('polyline')!.points;
    return {
      graph,
      marker: chart.querySelector<HTMLElement>('.chart-marker')!,
      value: chart.querySelector('strong')!,
      points: Array.from({ length: line.numberOfItems }, (_, i) => line.getItem(i)),
    };
  });
  const stamp = root.querySelector<HTMLElement>('.chart-marker span')!;
  const format = [
    (y: number) => Math.round(92 - y) + '%',
    (y: number) => ((100 - y) / 15).toFixed(1) + ' GB',
    (y: number) => ((100 - y) / 13.2).toFixed(1) + ' MB/s',
    (y: number) => Math.round((100 - y) * 31.75) + ' KB/s',
  ];
  function inspect(x: number) {
    readings.forEach(({ marker, points, value }, i) => {
      const y = valueAt(points, x);
      marker.style.left = 4 + (92 * x) / 300 + '%';
      marker.style.setProperty('--reading', y + '%');
      value.textContent = format[i](y);
    });
    const seconds = 14 * 3600 + 32 * 60 + 6 + Math.round((x - 204) / 5);
    stamp.textContent = new Date(seconds * 1000).toISOString().slice(11, 19);
    stamp.style.translate = (x < 75 ? 50 : x > 225 ? -50 : 0) + '% 0';
  }
  for (const { graph } of readings) {
    const move = (e: PointerEvent) => {
      const rect = graph.getBoundingClientRect();
      inspect(300 * unit((e.clientX - rect.left) / rect.width));
    };
    graph.addEventListener('pointerdown', move);
    graph.addEventListener('pointermove', move);
    graph.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') inspect(204);
    });
  }
  inspect(204);
  return readings;
}
