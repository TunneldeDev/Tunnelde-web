import { ease, unit } from './progress.mjs';

export type Pose = { x: number; y: number; size: number; yaw: number; pitch: number; roll: number };
export const pose = (x: number, y: number, size: number, yaw = 25.5, pitch = 20, roll = 0): Pose => ({
  x,
  y,
  size,
  yaw,
  pitch,
  roll,
});
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function connect(from: Pose, to: Pose, t: number) {
  return pose(
    mix(from.x, to.x, t),
    mix(from.y, to.y, t),
    mix(from.size, to.size, t),
    mix(from.yaw, to.yaw, t),
    mix(from.pitch, to.pitch, t),
    mix(from.roll, to.roll, t),
  );
}

// One independent variable (page scroll), one coordinate system (the screen).
// At a moving slot the vertical tangent is -1, at a sticky one it is 0.
type Key = { scroll: number; at: Pose; dx?: number; dy?: number };
export const key = (scroll: number, at: Pose, dx?: number, dy?: number): Key => ({
  scroll,
  at,
  dx,
  dy,
});

// A shared tangent on both sides of a knot keeps the velocity continuous.
// Harmonic means keep monotone runs in their lanes without overshooting.
export function curve(keys: Key[]) {
  const slope = (index: number, axis: 'x' | 'y') => {
    const here = keys[index];
    const prev = keys[index - 1];
    const next = keys[index + 1];
    if (!prev || !next) return 0;
    const left = (here.at[axis] - prev.at[axis]) / (here.scroll - prev.scroll);
    const right = (next.at[axis] - here.at[axis]) / (next.scroll - here.scroll);
    return left * right > 0 ? (2 * left * right) / (left + right) : 0;
  };
  const knots = keys.map(({ scroll, at, dx, dy }, i) => ({
    scroll,
    at,
    dx: dx ?? slope(i, 'x'),
    dy: dy ?? slope(i, 'y'),
  }));
  // Two adjacent gutters can almost coincide on tall screens. A forced
  // tangent must not introduce a vertical wobble in the intervening lane.
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1],
      b = knots[i];
    if (a.at.x !== b.at.x) continue;
    const delta = (b.at.y - a.at.y) / (b.scroll - a.scroll);
    const bound = (v: number) =>
      delta * v > 0 ? Math.sign(v) * Math.min(Math.abs(v), Math.abs(delta) * 1.8) : 0;
    a.dy = bound(a.dy);
    b.dy = bound(b.dy);
  }
  return (scroll: number) => {
    const upper = knots.findIndex((p) => p.scroll >= scroll);
    if (upper <= 0) return { ...(upper === 0 ? knots[0] : knots[knots.length - 1]).at };
    const a = knots[upper - 1],
      b = knots[upper];
    const span = b.scroll - a.scroll;
    const t = unit((scroll - a.scroll) / span);
    const value = connect(a.at, b.at, ease(t));
    const weight = t * (1 - t) * span;
    value.x += weight * ((1 - t) * a.dx - t * b.dx);
    value.y += weight * ((1 - t) * a.dy - t * b.dy);
    return value;
  };
}
