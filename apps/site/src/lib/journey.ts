import { between, unit } from './progress.mjs';
import { buildFlight } from './flight-layout';
import { holdingInitialLayout, homeHeight, homeScrollActive, touchPanning } from './home-viewport';
import { mix, pose } from './flight-path';
export type { Pose } from './flight-path';

export const get = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const rect = (s: string) => get(s).getBoundingClientRect();
const center = (b: DOMRect) => pose(b.left + b.width / 2, b.top + b.height / 2, b.width);
const arc = (t: number) => Math.sin(Math.PI * unit(t));
function waypoint(slot: string) {
  return center(rect(slot));
}

const route = get('.port-route');
const story = get('.story');
const endpoint = get<HTMLInputElement>('.route-switch [value=remote]');
const apps = get('.home-plugins');
const prism = apps.querySelector<HTMLElement>('.prism-core');
const examples = [...apps.querySelectorAll<HTMLElement>('.plug-grid > a')];
const showcase = get('.showcase');
const gallery = get('.gallery-frame');
const wires = [...gallery.querySelectorAll<SVGGElement>('.splitter g')];
const nav = [...document.querySelectorAll<HTMLAnchorElement>('.scene-nav a')];
const sections = nav.map((link) => get(link.hash));
const dock = get('.last-stage');
const studio = apps.querySelector<HTMLElement>('.studio-scene');
const root = get('.home-story');
let studioOffset = 0;
let prismTopAtFocus = 0;
let relayOffset = 0;
let aligned: HTMLElement | undefined;

export function measureFlight() {
  const header = rect('.td-header').height;
  const viewport = homeHeight - header;
  const width = document.documentElement.clientWidth;
  const compact = width <= 760;
  const touch = width <= 900;
  const source = rect('.tunnel');
  const origin = pose(
    source.left + source.width / 2,
    source.top + source.height / 2 - source.width * 0.044,
    source.width * 0.53,
  );
  const start = rect('.landing');
  const entry = unit((header - start.top) / start.height);
  const passage = route.getBoundingClientRect();
  const scene = rect('.route-pin');
  const transit = passage.height - scene.height;
  // The browser rounds a fragment scroll to physical pixels. Keep a short
  // stationary beat at the relay before the mark leaves for the other end.
  const across = transit > 1 ? unit((header - passage.top) / transit) : 0.5;
  const hold = (between(across, 0, 0.44) + between(across, 0.56, 1)) / 2;
  const release = unit((header - scene.top) / scene.height);
  const bench = story.getBoundingClientRect();
  const pin = rect('.story-pin');
  // An unpinned rail keeps scrolling: start departing while its icon is
  // still in view, before the studio's moving gap can take over.
  const railEnd = story.classList.contains('flowing')
    ? pin.top
    : mix(pin.top, rect('.story-rail').top, 0.35);
  const out = unit((header - railEnd) / Math.max(1, pin.bottom - railEnd));
  const chapter = sections.findLastIndex(
    (section) => section.getBoundingClientRect().top < header + viewport * 0.45,
  );
  const toStudio = apps.getBoundingClientRect().top + studioOffset - header;
  // Retain a fragment across reflow only while the reader is at its actual
  // destination. The URL alone is stale as soon as they scroll away.
  aligned = undefined;
  if (
    location.hash === '#forwarding' &&
    Math.abs(passage.top + transit / 2 + relayOffset - header) < 1.5
  )
    aligned = route;
  if (location.hash === '#extensions' && Math.abs(toStudio) < 1.5) aligned = apps;
  const junction = waypoint('.junction');
  const grid = rect('.plug-grid');
  const arrival = waypoint('.arrival-core');
  const runway = showcase.getBoundingClientRect();
  const frame = gallery.getBoundingClientRect();
  const distance = runway.height - frame.height;
  const sweep = distance > 1 ? unit((frame.top - runway.top) / distance) : null;
  // Once the sticky frame unpins, sweep stays at one but its viewport
  // rectangle moves again. Measure that displacement independently.
  const released =
    distance > 1 ? Math.max(0, parseFloat(getComputedStyle(gallery).top) - frame.top) : 0;
  // Reserve enough scroll distance for the vertical leg on tall screens.
  const bend =
    sweep === null
      ? header + viewport * (touch ? 0.52 : 0.58)
      : Math.min(header + viewport * 0.58, grid.bottom + released - grid.height * 0.4);
  const dockY = Math.min(header + viewport * 0.44, bend - 20);
  const cards = examples.map((item) => grid.top + item.offsetTop);
  return {
    toStudio,
    sweep,
    sweepDistance: distance,
    released,
    bend,
    dockY,
    cards,
    header,
    viewport,
    width,
    compact,
    touch,
    source,
    origin,
    entry,
    hold,
    release,
    bench,
    pin,
    out,
    chapter,
    junction,
    grid,
    arrival,
  };
}
type Journey = ReturnType<typeof measureFlight>;

let flight: ReturnType<typeof buildFlight> | undefined;
export function flightPath() {
  return (flight ??= buildFlight(studioOffset, relayOffset));
}
export function trace(_view: Journey, position: number, reverse: number) {
  return flightPath().follow(scrollY, reverse, position);
}

let current = -1;
let dockReached = false;
let dockPending = false;

function revealDockLanding() {
  if (!dockPending || root.hasAttribute('data-scroll-active')) return;
  dockPending = false;
  dock.setAttribute('data-arrived', '');
}

window.addEventListener('home-scroll-settled', revealDockLanding);

export function sceneEffects(view: Journey, idle: boolean) {
  const { entry, release, header, viewport, junction, arrival, chapter, width, sweep, cards } = view;
  const section = Math.max(0, chapter);
  if (current !== section) {
    nav[current]?.removeAttribute('aria-current');
    nav[section].setAttribute('aria-current', 'location');
    current = section;
  }
  story.toggleAttribute(
    'data-pointing',
    !idle && view.touch && view.bench.top - header < 16 && view.out === 0,
  );
  if (idle) {
    studio?.style.removeProperty('--refract');
    route.removeAttribute('data-energized');
    dock.removeAttribute('data-arrived');
    return;
  }
  const shown = between(entry, 0.39, 0.98);
  route.style.setProperty('--phase', String(shown * (1 - between(release, 0.07, 0.75))));
  route.style.setProperty(
    '--connect',
    String(between(entry, 0.5, 0.993) * (1 - between(release, 0.1, 0.64))),
  );
  route.toggleAttribute('data-energized', entry > 0.74 && release < 0.22);
  // Keep the original reveal, but finish no later than the chapter landing.
  // Allow for scroll rounding at fractional zoom and a small nudge at rest.
  const refraction = prism
    ? between(
        view.toStudio,
        viewport * 0.94 - prismTopAtFocus,
        Math.max(6, viewport * 0.46 - prismTopAtFocus),
      )
    : 1;
  studio?.style.setProperty('--refract', String(refraction));
  gallery.style.setProperty(
    '--flow',
    String(between(junction.y, header + viewport * 0.87, header + viewport * 0.45)),
  );
  examples.forEach((item, i) => {
    const top = cards[i];
    const delay = width > 900 ? i * 0.05 : 0;
    item.style.setProperty(
      '--enter',
      String(between(top, header + viewport * (1 - delay), header + viewport * (0.6 - delay))),
    );
    const play =
      sweep === null
        ? between(top, header + viewport * (0.82 - delay), header + viewport * (0.36 - delay))
        : between(sweep * examples.length - i, 0.12, 0.98);
    const accent = sweep === null ? 0 : arc(between(sweep * examples.length - i, -0.05, 1.23));
    const packet = sweep === null ? play : between(sweep * examples.length - i, -0.08, 0.76);
    // Angle the surrounding cards toward the active preview. Return the row
    // to a flat, readable overview before releasing the sticky frame.
    if (sweep !== null) {
      const distance = Math.max(-1, Math.min(sweep * examples.length - 0.55 - i, 1));
      const turn = distance * between(sweep, 0, 0.15) * (1 - between(sweep, 0.85, 1));
      item.style.setProperty('--turn', String(turn));
    }
    wires[i].style.setProperty('--pulse', String(packet));
    wires[i].style.setProperty('--active', String(accent));
    item.style.setProperty('--act', String(play));
    item.style.setProperty('--active', String(accent));
  });
  const land = between(arrival.y, header + viewport * 0.96, header + viewport * 0.34);
  dock.style.setProperty('--land', String(land));
  // Re-arm on a new approach from well above the dock. Small reversals and
  // extra wheel ticks near the dock must leave the same landing animation alive.
  if (dockReached && arrival.y > header + viewport * 1.18) {
    dockReached = false;
    dockPending = false;
    dock.removeAttribute('data-arrived');
  } else if (!dockReached && arrival.y <= view.dockY) {
    dockReached = true;
    if (root.hasAttribute('data-scroll-active')) dockPending = true;
    else dock.setAttribute('data-arrived', '');
  }
}

export function pinRoute(lowMotion: boolean) {
  flight = undefined;
  if (holdingInitialLayout() || homeScrollActive()) return;
  const header = get('.td-header').offsetHeight;
  const viewport = homeHeight - header;
  const fit = get('.route-scene').offsetHeight <= viewport - 50;
  route.classList.toggle('pinned', !lowMotion && fit && homeHeight >= 640);
  const core = rect('.relay-core');
  const relayDepth = core.top + core.height / 2 - rect('.route-pin').top;
  relayOffset = route.classList.contains('pinned')
    ? 0
    : Math.max(0, Math.round(relayDepth - viewport * 0.64));
  route.style.setProperty('--relay-offset', relayOffset + 'px');
  const room = viewport - gallery.offsetHeight;
  const sticky = !lowMotion && innerWidth > 900 && room > 48 && examples.length >= 2;
  showcase.classList.toggle('sequenced', sticky);
  if (sticky) showcase.style.setProperty('--dock', Math.round(room * 0.4) + 'px');
  else showcase.style.removeProperty('--dock');
  // A stacked palette can be taller than a landscape phone. Keep the orbit
  // visible while retaining the heading whenever both fit.
  const focus = (prism ?? get('.junction')).getBoundingClientRect();
  const depth = focus.top + focus.height / 2 - apps.getBoundingClientRect().top;
  const shift = Math.max(0, depth - viewport * 0.64);
  studioOffset = Math.round(shift);
  // Palette switches rotate and scale the orbit. Use its untransformed size.
  if (prism) prismTopAtFocus = depth - studioOffset - prism.offsetHeight / 2;
  apps.style.setProperty('--focus-offset', studioOffset + 'px');
  if (!touchPanning && aligned && location.hash === '#' + aligned.id)
    aligned.scrollIntoView({ behavior: 'instant', block: 'start' });
}
export const isRemote = () => Number(endpoint.checked);
