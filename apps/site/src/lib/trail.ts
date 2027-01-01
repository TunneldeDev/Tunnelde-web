import type { Pose } from './journey';

type Sample = Pick<Pose, 'x' | 'y'> & { time: number };
const duration = 215;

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
    const next = { x: at.x, y: at.y, time };
    if (prev && (time - prev.time > duration || distance(prev, next) > Math.max(width * 0.33, 210)))
      reset();
    while (points.length && points[0].time < time - duration) points.shift();
    if (!points.length || !prev || (time - prev.time > 10 && distance(prev, next) > 1.5))
      points.push(next);
    const head = points.at(-1)!;
    const span = distance(head, points[0]);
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
    d += 'L' + head.x.toFixed(1) + ' ' + head.y.toFixed(1);
    for (const path of paths) path.setAttribute('d', d);
    const opacity =
      Math.min(1, span / Math.min(168, width * 0.19)) * (1 - (time - head.time) / duration);
    svg.style.opacity = opacity.toFixed(2);
    return true;
  }
  return { reset, update };
}
