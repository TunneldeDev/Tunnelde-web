import type { Pose } from './journey';

type Sample = Pick<Pose, 'x' | 'y'> & { time: number };
const duration = 190;

// Use the path actually taken, including during reverse scroll and keyboard
// navigation. A resize or a discontinuous jump must not draw across the page.
export function createTrail(svg: SVGSVGElement) {
  const paths = [...svg.querySelectorAll('path')];
  const points: Sample[] = [];
  const distance = (a: Sample, b: Sample) => Math.hypot(a.x - b.x, a.y - b.y);
  function reset() {
    points.length = 0;
    svg.style.opacity = '0';
  }
  function update(at: Pose, time: number, width: number) {
    const prev = points.at(-1);
    const raw = { x: at.x, y: at.y, time };
    const step = prev ? distance(prev, raw) : 0;
    if (prev && (time - prev.time > duration || step > Math.max(width * 0.085, 118))) reset();
    while (points.length && points[0].time < time - duration) points.shift();
    // Keep the head attached at any refresh rate. Only decimate the stored
    // path by distance, and start at the turning point on a reversal.
    const before = points.at(-2);
    if (!points.length) points.push(raw);
    else if (prev && step > 1.5) {
      if (before && (prev.x - before.x) * (raw.x - prev.x) + (prev.y - before.y) * (raw.y - prev.y) < 0)
        points.splice(0, points.length - 1);
      points.push(raw);
    }
    const current = points.at(-1)!;
    const span = distance(current, points[0]);
    if (points.length < 2 || span < 3) {
      if (svg.style.opacity !== '0') svg.style.opacity = '0';
      return false;
    }
    let d = 'M' + points[0].x.toFixed(1) + ' ' + points[0].y.toFixed(1);
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i],
        b = points[i + 1];
      d +=
        'Q' +
        a.x.toFixed(1) +
        ' ' +
        a.y.toFixed(1) +
        ' ' +
        ((a.x + b.x) * 0.5).toFixed(1) +
        ' ' +
        ((a.y + b.y) * 0.5).toFixed(1);
    }
    d += 'L' + current.x.toFixed(1) + ' ' + current.y.toFixed(1);
    for (const path of paths) path.setAttribute('d', d);
    const opacity =
      Math.min(1, span / Math.min(168, width * 0.19)) * (1 - (time - current.time) / duration);
    svg.style.opacity = opacity.toFixed(2);
    return true;
  }
  return { reset, update };
}
