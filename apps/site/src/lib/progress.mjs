/** @param {number} x */
export const unit = (x) => Math.max(0, Math.min(1, x));
/** @param {number} x */
export const ease = (x) => unit(x) * unit(x) * (3 - 2 * unit(x));
/** @param {number} x @param {number} start @param {number} end */
export const between = (x, start, end) => ease((x - start) / (end - start));

/**
 * Layout and native scroll positions can differ by one CSS pixel. Quantize
 * that residual at both chapter boundaries and the end of each animation.
 * @param {number} pixels @param {number} distance
 */
export function chapterProgress(pixels, distance) {
  const p = pixels / distance;
  const target = Math.round(p * 2) / 2;
  return Math.abs(pixels - target * distance) < 1.5 ? target : p;
}

/**
 * Damping in real time, so a trackpad on a high refresh display and a
 * coarse wheel produce the same easing. Stop requesting frames once at rest.
 * @param {number} from @param {number} to @param {number} dt @param {number} tau
 */
export function approach(from, to, dt, tau) {
  const gap = (to - from) * Math.exp(-dt / tau);
  return Math.abs(gap) < 0.0005 ? to : to - gap;
}

/**
 * Critically damped wheel motion in CSS pixels and milliseconds. Integrate
 * the spring over the elapsed time, bounding long frames and queued ticks.
 * @param {number} position
 * @param {number} goal
 * @param {number} velocity
 * @param {number} elapsed
 * @param {number} height
 * @param {number} [speedLimit]
 */
export function wheelStep(position, goal, velocity, elapsed, height, speedLimit = Infinity) {
  const time = Math.max(0, Math.min(36, elapsed));
  const limit = Math.min(speedLimit, 1.32, Math.max(0.62, height * 0.0014));
  const tau = 46;
  // A clamp once per display frame gives queued ticks a different speed
  // at 60 and 144 Hz. Bound the integration step even on a busy frame.
  const steps = Math.max(1, Math.ceil(time / 4));
  const dt = time / steps;
  const decay = Math.exp(-dt / tau);
  for (let i = 0; i < steps; i++) {
    const gap = goal - position;
    if (Math.abs(gap) < 0.5) return { position: goal, velocity: 0 };
    const rate = gap / tau - velocity;
    const travel = gap - (gap + rate * dt) * decay;
    const speed = (velocity + (rate * dt) / tau) * decay;
    position += Math.sign(gap) * Math.min(Math.abs(gap), limit * dt, Math.abs(travel));
    velocity = Math.sign(gap) * Math.min(limit, Math.abs(speed));
  }
  return { position, velocity };
}

/**
 * Align only in the final part of a move, in the same direction as the reader.
 * A small nudge must still let them leave the chapter.
 * @param {number} progress
 * @param {number} direction
 * @param {number} max
 */
export function magneticTarget(progress, direction, max) {
  if (direction === 0 || progress <= 0 || progress >= max) return null;
  const nearest = Math.round(progress);
  const gap = nearest - progress;
  if (gap * direction <= 0 || Math.abs(gap) < 0.005 || Math.abs(gap) > 0.27) return null;
  return nearest;
}

/** Ignore small taps and vertical gestures. Keep both ends bounded.
 * @param {number} dx @param {number} dy @param {number} width
 * @param {number} index @param {number} last
 */
export function swipeTarget(dx, dy, width, index, last) {
  if (Math.abs(dx) < Math.max(34, Math.min(70, width * 0.125)) || Math.abs(dx) < Math.abs(dy) * 1.5)
    return index;
  return Math.min(last, Math.max(0, index - Math.sign(dx)));
}

/** @param {{x:number,y:number}[]} samples @param {number} x */
export function valueAt(samples, x) {
  const next = samples.findIndex((point) => point.x >= x);
  if (next < 0) return samples.at(-1).y;
  if (!next) return samples[0].y;
  const a = samples[next - 1];
  const b = samples[next];
  return a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y);
}
