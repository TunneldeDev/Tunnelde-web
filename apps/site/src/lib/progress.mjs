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
