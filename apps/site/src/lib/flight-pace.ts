import type { Pose } from './flight-path';

type Sample = (scroll: number) => Pose;

function travel(a: Pose, b: Pose) {
  return Math.hypot(b.x - a.x, b.y - a.y, (b.size - a.size) * 0.55);
}

// Measure the projected path once per leg. Scene changes deliberately get
// more screen time so the mark can complete its arc before the next scene.
export function guidedLeg(from: number, to: number, width: number, height: number, sample: Sample) {
  const distance = Math.max(0, to - from);
  const pageSpeed = Math.max(540, Math.min(920, height * 1.12));
  const markSpeed = Math.max(430, Math.min(1100, width * 0.54));
  const count = Math.max(1, Math.ceil(distance / 9));
  const step = distance / count;
  const times = [0];
  let previous = sample(from);
  const costs: number[] = [];
  for (let i = 1; i <= count; i++) {
    const point = sample(from + step * i);
    costs.push(Math.hypot(step / pageSpeed, travel(previous, point) / markSpeed) * 1000);
    previous = point;
  }
  // Smooth the rate, not the points: an anchor stays exact, and the camera
  // starts slowing before a tight bend instead of braking halfway through.
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let j = -3; j <= 3; j++)
      sum += (4 - Math.abs(j)) * costs[Math.max(0, Math.min(count - 1, i + j))];
    times.push(times[i] + sum / 16);
  }
  const budget = times[count];
  const ramp = Math.min(300, budget * 0.47);
  const duration = distance > 0.5 ? Math.max(680, budget + ramp) : 0;
  const rampArea = (t: number) => (t - (ramp / Math.PI) * Math.sin((Math.PI * t) / ramp)) * 0.5;
  function at(elapsed: number) {
    if (elapsed >= duration) return to;
    if (elapsed <= 0) return from;
    const t = (elapsed / duration) * (budget + ramp);
    const cost =
      t < ramp ? rampArea(t) : t > budget ? budget - rampArea(budget + ramp - t) : t - ramp * 0.5;
    let lo = 0,
      hi = count;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] < cost) lo = mid;
      else hi = mid;
    }
    return from + step * (lo + (cost - times[lo]) / (times[hi] - times[lo]));
  }
  return { at, duration };
}

// A discrete wheel still advances by exactly the requested number of pixels.
// Bound its speed only where a short page motion would sweep the mark far.
export function wheelLimit(scroll: number, direction: number, width: number, sample: Sample) {
  const here = sample(scroll);
  const before = sample(scroll - direction * 16);
  const after = sample(scroll + direction * 24);
  const slope = travel(before, here) / 40 + travel(here, after) / 40;
  return Math.max(0.22, Math.min(1.84, width * 0.001)) / Math.max(0.1, slope);
}
