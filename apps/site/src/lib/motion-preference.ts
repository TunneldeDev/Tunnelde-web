const query = '(prefers-reduced-motion: reduce)';
const preference = matchMedia(query);
// Chromium can update a query's cached match during a frame without delivering
// its change event. Keep the event listener on a query that is never polled.
const changes = matchMedia(query);

export const prefersReducedMotion = () => preference.matches;
export const onMotionPreferenceChange = (listener: () => void) =>
  changes.addEventListener('change', listener);
