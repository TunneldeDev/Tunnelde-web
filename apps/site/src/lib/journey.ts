import { between, ease, unit } from './progress.mjs';

export const get = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const rect = (s: string) => get(s).getBoundingClientRect();
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export type Pose = { x: number; y: number; size: number; yaw: number; pitch: number; roll: number };
const pose = (x: number, y: number, size: number, yaw = 25.5, pitch = 20, roll = 0): Pose => ({
  x,
  y,
  size,
  yaw,
  pitch,
  roll,
});
const center = (b: DOMRect) => pose(b.left + b.width / 2, b.top + b.height / 2, b.width);
const arc = (t: number) => Math.sin(Math.PI * unit(t));
const limit = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

// All stops are physical slots in the layout. They move with translations,
// text zoom and sticky elements. The mark never needs to jump between parents.
function connect(from: Pose, to: Pose, t: number) {
  return pose(
    mix(from.x, to.x, t),
    mix(from.y, to.y, t),
    mix(from.size, to.size, t),
    mix(from.yaw, to.yaw, t),
    mix(from.pitch, to.pitch, t),
    mix(from.roll, to.roll, t),
  );
}
function waypoint(slot: string) {
  return center(rect(slot));
}

const route = get('.port-route');
const story = get('.story');
const buttons = [...story.querySelectorAll<HTMLButtonElement>('.story-rail button')];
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
let studioOffset = 0;
let aligned: HTMLElement | undefined;

export function measureFlight() {
  const header = rect('.td-header').height;
  const viewport = innerHeight - header;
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
  const palette = prism?.getBoundingClientRect();
  const plugins = apps.getBoundingClientRect();
  // Retain a fragment across reflow only while the reader is at its actual
  // destination. The URL alone is stale as soon as they scroll away.
  aligned = undefined;
  if (location.hash === '#forwarding' && Math.abs(passage.top + transit / 2 - header) < 1.5)
    aligned = route;
  if (location.hash === '#extensions' && Math.abs(plugins.top + studioOffset - header) < 1.5)
    aligned = apps;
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
    plugins,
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
    palette,
    junction,
    grid,
    arrival,
  };
}
type Journey = ReturnType<typeof measureFlight>;

function departure(view: Journey, hub: Pose) {
  const { origin, entry: p, width: w, compact, header, viewport } = view;
  const foot = rect('.landing-foot');
  const cue = rect('.scroll-cue');
  const platforms = rect('.platforms');
  const first = rect('.clip-strip a:nth-child(3)');
  const title = rect('#route-title');
  const narrow = w <= 1199;
  const room = first.left - Math.max(rect('.tagline').right, rect('.promise').right);
  const size = compact
    ? 10
    : Math.min(narrow ? 27 : limit(w * 0.044, 29, 110), Math.max(10, room * 0.65));
  const edge = compact ? w - 7 : Math.min(w * 0.797, first.left - size * 0.75);
  const takeoff = between(p, 0, compact && viewport < 440 ? 0.135 : 0.225);
  const s = mix(origin.size, size, takeoff);
  const outside = narrow || edge - platforms.left + size > w * 0.09;
  const shoulder = compact
    ? edge
    : outside
      ? w - Math.max(8, (w - platforms.right) * 0.46)
      : Math.min(edge, platforms.left - size * 0.72);
  const turn = between(p, 0.42, 0.58);
  const approach = between(p, 0.83, 1);
  const gap = title.top - foot.bottom;
  const corridor = foot.bottom + gap * 0.5;
  const pass = between(p, 0.22, 0.5);
  const devices = rect('.machine');
  const controls = rect('.route-switch');
  const opening = (controls.bottom + devices.top) / 2;
  const exit = between(p, 0.54, 0.675);
  const base = Math.min(
    rect('.intro h1').top - s * 0.66 - 5,
    Math.max(origin.y, header + s * 0.54 + 6),
  );
  const clear = between(p, 0.215, 0.25);
  const lift = mix(base, Math.max(origin.y, header + s * 0.56 + 10), clear);
  const begin = mix(origin.y, lift, between(p, 0, 0.062));
  const yBase = mix(begin, corridor, pass);
  const avoid = outside && !compact ? Math.min(yBase, foot.top - size * 0.4) : yBase;
  const y = mix(mix(avoid, yBase, between(p, 0.44, 0.5)), opening, exit);
  let x = mix(origin.x, edge, takeoff);
  const steer = outside ? between(p, 0.339, 0.436) : between(p, 0.31, 0.402);
  x = mix(x, shoulder, steer);
  x = mix(x, narrow ? w - 8 : w * 0.905, turn);
  x = mix(x, hub.x, between(p, 0.625, 0.91));
  const tight = outside
    ? Math.min(size, Math.max(10, (w - platforms.right) * 0.55))
    : Math.max(9, Math.min(size, gap * 0.7, platforms.left - cue.right - 8));
  const diameter = mix(
    s,
    Math.min(tight, (devices.top - controls.bottom) * 0.62),
    between(p, 0.29, 0.45),
  );
  const travel = pose(
    x,
    y,
    diameter,
    25.5 + arc(takeoff) * 34 - takeoff * 55,
    20 - arc(takeoff) * 28,
    arc(takeoff) * -16,
  );
  const next = connect(travel, hub, approach);
  next.roll -= arc(approach) * 13;
  return next;
}

function checkpoint(view: Journey, position: number) {
  const t = limit(position, 0, buttons.length - 1);
  const a = Math.floor(t);
  const b = Math.min(buttons.length - 1, a + 1);
  const stop = (index: number) => {
    const button = buttons[index];
    const box = button.querySelector(view.touch ? 'svg' : '.chapter-point')!.getBoundingClientRect();
    const part = center(box);
    part.yaw = 20 - 14 * (index % 2);
    if (view.touch) part.size = Math.min(24, box.width * 1.22);
    return part;
  };
  const f = between(t - a, 0.05, 0.95);
  const position3d = connect(stop(a), stop(b), f);
  const motion = arc(f);
  if (view.touch) position3d.y -= motion * 13;
  else position3d.x -= motion * position3d.size * 0.71;
  position3d.size *= 1 + motion * 0.32;
  position3d.yaw -= motion * 58;
  position3d.roll -= motion * 11;
  return position3d;
}

function toWorkbench(view: Journey, hub: Pose, port: Pose) {
  const { release: p, viewport, header, touch, width: w } = view;
  const size = touch ? 11 : limit(w * 0.044, 35, 90);
  // Slip between the channel label and the laptop before crossing the
  // free strip below the devices. Keep the complete caption readable.
  const machine = rect('.machine');
  const label = rect('.secure-channel');
  const copy = rect('.route-explanation');
  const opening = (machine.bottom + copy.top) / 2;
  const clear = rect('#story-title').left;
  const lane = touch ? 7 : Math.max(size * 0.61, clear * 0.47);
  const small = Math.min(
    size,
    (copy.top - machine.bottom) * 0.65,
    Math.max(6, (label.left - machine.right) * 0.62),
  );
  const start = connect(
    hub,
    pose((label.left + machine.right) / 2, opening, small, -42, 12, -10),
    between(p, 0, 0.17),
  );
  start.y = mix(hub.y, opening, between(p, 0.085, 0.26));
  start.x = mix(start.x, lane, between(p, 0.24, 0.5));
  start.size = mix(start.size, size, between(p, 0.5, 0.64));
  const height = header + viewport * 0.48;
  start.y = mix(start.y, height, between(p, 0.47, 0.65));
  start.y = mix(start.y, port.y, between(p, 0.63, 0.9));
  const arrive = between(p, touch ? 0.84 : 0.7, 1);
  const current = connect(start, port, arrive);
  current.yaw -= arc(arrive) * 23;
  return current;
}

// Turn in the open band between the heading and preview. On stacked
// layouts, enter and leave in the gap between swatches and the editor.
function toStudio(view: Journey, port: Pose, dest: Pose) {
  const { header, viewport, width: w, touch, out: p } = view;
  const { left, top } = view.plugins;
  const edge = touch ? w - 7 : left * 0.46;
  const lane = pose(edge, port.y, touch ? 10 : Math.min(82, left * 0.62), -40, 19, -9);
  const start = connect(port, lane, between(p, 0, touch ? 0.19 : 0.21));
  const panel = rect('.studio-scene, .splitter');
  const bottom = rect('.home-plugins .section-row').bottom;
  const gap = mix(bottom, panel.top, 0.53);
  const axis = header + viewport * 0.44;
  // Finish entering the orbit by the time the section reaches the header.
  // Its depth depends on both the translated heading and the studio layout.
  const untilSection = top + studioOffset - header - 8;
  start.y = mix(start.y, axis, between(p, touch ? 0.14 : 0.16, 0.44));
  if (touch) {
    // In a single column the only free horizontal lanes are the two openings
    // between the controls, the terminal and the first plug-in.
    const spacing = view.palette ? Math.max(1, view.junction.y - dest.y) : viewport;
    const span = Math.min(Math.max(viewport * 0.21, w * 0.18), spacing * 0.31);
    const arrival = Math.max(axis, dest.y - untilSection);
    const across = between(dest.y, arrival + span, arrival + span * 0.08);
    const leave = between(Math.max(dest.y - axis, top + studioOffset - header), -span * 0.08, -span);
    start.y = mix(start.y, dest.y, between(dest.y, arrival + span * 1.8, arrival + span));
    const part = connect(start, dest, across);
    return view.palette ? connect(part, pose(edge, dest.y, 10, -38, 15, -5), leave) : part;
  }
  // A tall viewport can contain both the palette and the splitter at once.
  // Finish crossing above the swatches before the next descent starts.
  const land = Math.max(axis - Math.min(viewport * 0.32, dest.y - gap), gap - untilSection);
  const align = between(gap, land + viewport * 0.79, land + viewport * 0.49) * between(p, 0.08, 0.36);
  const crossing = between(gap, land + viewport * 0.49, land + viewport * 0.18);
  const descend = between(gap, land + viewport * 0.18, land);
  const space = Math.max(13, Math.min((panel.top - bottom) * 0.6, lane.size));
  const via = pose(dest.x, gap, space, 24, 17, 6);
  start.size = mix(start.size, space, align);
  start.y = mix(start.y, gap, align);
  const turn = connect(start, via, crossing);
  turn.yaw += arc(crossing) * 15;
  return connect(turn, dest, descend);
}

function toDock(view: Journey, origin: Pose) {
  const { grid, junction, arrival, width: w, viewport, header, touch, palette } = view;
  const gap = w - grid.right;
  const laneX = w - (touch ? 7 : Math.min(gap * 0.65, w * 0.065));
  const size = touch ? 10 : Math.max(14, Math.min(gap * 0.46, 75));
  const above = header + viewport * 0.44;
  const { bend, dockY } = view;
  const span = palette
    ? Math.min(
        touch ? Math.max(viewport * 0.21, w * 0.18) : viewport * 0.29,
        Math.max(1, junction.y - (palette.top + palette.height / 2)) * (touch ? 0.31 : 0.8),
      )
    : viewport * 0.29;
  const gather = between(junction.y, above + span * (touch ? 1 : 0.54), above + span * 0.08);
  if (palette) {
    if (touch) {
      const mixY = between(junction.y, above + span * 2, above + span);
      origin.y = mix(origin.y, junction.y, mixY);
    } else {
      const lower = between(junction.y, above + span * 1.02, above + span * 0.56);
      origin.y = mix(origin.y, junction.y, lower);
      origin.size = mix(origin.size, junction.size, lower);
    }
  }
  const start = palette ? connect(origin, junction, gather) : origin;
  const stop = pose(laneX, junction.y, size, 58, 16, 14);
  let around: Pose;
  if (view.sweep !== null) {
    const progress = view.sweep * examples.length;
    // Deliver the light from the studio to each live demonstration in turn.
    const top = grid.top + view.released - junction.size * 0.72;
    stop.y = top;
    const visit = (i: number) =>
      pose(
        grid.left + (grid.width * (i + 0.5)) / examples.length,
        top,
        junction.size * 0.86,
        (i - 1) * -25,
        15,
      );
    const index = Math.min(Math.floor(progress), examples.length - 1);
    const incoming = index ? visit(index - 1) : start;
    const slide = between(progress - index, 0, 0.67);
    const moving = connect(incoming, visit(index), slide);
    moving.y += arc(slide) * junction.size * (index ? -0.36 : 0.32);
    moving.roll -= arc(slide) * 9;
    moving.yaw += arc(slide) * 23;
    // Finish the outward glide just past release so the corner is round.
    const finish = between(
      progress + (examples.length * view.released) / view.sweepDistance,
      examples.length - 0.3,
      examples.length + 0.04,
    );
    around = connect(moving, stop, finish);
    // Leave the last preview horizontally, then round the outside of the
    // grid. Both ends have zero vertical velocity in viewport coordinates.
    const descent = grid.bottom + view.released - bend;
    around.y = mix(around.y, bend, between(view.released, 0, descent));
  } else {
    const leave = between(junction.y, above - span * 0.1, above - span);
    around = connect(start, stop, leave);
    around.y = mix(around.y, above, between(junction.y, above - span, above - span * 1.9));
    around.y = mix(around.y, bend, between(grid.bottom, bend + viewport * 0.32, bend));
  }
  if (touch) {
    // Follow the channels between stacked previews. The preview remains
    // clickable across its entire surface, even mid-transition.
    const slots = view.cards.slice(1).map((top) => top - 35);
    const center = slots.sort((a, b) => Math.abs(a - above) - Math.abs(b - above))[0];
    if (center !== undefined) {
      const travel = slots.length > 1 ? Math.abs(center - slots[1]) * 0.5 : 210;
      const span = Math.min(158, Math.max(viewport * 0.23, w * 0.18), travel * 0.62);
      const visit = between(Math.abs(center - above), span, span * 0.055);
      const pause = pose(w * 0.5, center, 48, (center - above) * 0.34, 15);
      around = connect(around, pause, visit);
      around.y = mix(
        around.y,
        center,
        between(Math.abs(center - above), Math.min(span * 1.8, travel), span * 0.9),
      );
    }
  }
  // Cross below the cards. For y = bend - rise * t^n, choosing n as
  // distance / rise matches both the still lane and the moving dock's
  // -1 px/px slope without reversing, even on tall portrait displays.
  if (grid.bottom >= bend) return around;
  if (arrival.y <= dockY) return arrival;
  const rise = bend - dockY;
  const distance = rise + arrival.y - grid.bottom;
  const t = (bend - grid.bottom) / distance;
  const end = connect(around, arrival, ease(t));
  end.y = bend - rise * Math.pow(t, distance / rise);
  return end;
}

export function trace(view: Journey, position: number, reverse: number) {
  const { entry, release, hold, palette, header, bench, pin, junction } = view;
  if (entry === 0) return { ...view.origin };
  const hub = waypoint('.relay-core');
  const axis = 1 - 2 * reverse;
  const arcLength = Math.min(hub.size * 0.74, view.width * 0.072);
  hub.x += axis * arcLength * Math.sin((hold - 0.5) * Math.PI);
  hub.y -= Math.sin(hold * 2 * Math.PI) * hub.size * 0.07;
  hub.yaw = axis * (hold * 64 - 32);
  hub.pitch = 10 + arc(hold) * 13;
  hub.roll = axis * (hold - 0.5) * -9;
  if (entry < 1) return departure(view, hub);
  if (release === 0) return hub;
  const port = checkpoint(view, position);
  if (bench.top > header + 0.5) return toWorkbench(view, hub, port);
  if (pin.top >= header - 0.5 || view.out === 0) return port;
  const dest = palette ? center(palette) : junction;
  const studio = toStudio(view, port, dest);
  // On a portrait display the next preview can already be visible above
  // mid-screen. Let the orbit own its stop before the preview takes over.
  const exit = between(
    header - view.plugins.top - studioOffset,
    8,
    Math.min(180, view.viewport * 0.16),
  );
  if (!exit) return studio;
  return connect(studio, toDock(view, { ...studio }), exit);
}

let current = -1;
let dockReached = false;
export function sceneEffects(view: Journey, idle: boolean) {
  const { entry, release, header, viewport, palette, junction, arrival, chapter, width, sweep, cards } =
    view;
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
  const refraction = palette
    ? between(palette.top, header + viewport * 0.94, header + viewport * 0.46)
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
      const distance = limit(sweep * examples.length - 0.55 - i, -1, 1);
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
    dock.removeAttribute('data-arrived');
  } else if (!dockReached && arrival.y <= view.dockY) {
    dockReached = true;
    dock.setAttribute('data-arrived', '');
  }
}

export function pinRoute(lowMotion: boolean) {
  const header = get('.td-header').offsetHeight;
  const fit = get('.route-scene').offsetHeight <= innerHeight - header - 50;
  route.classList.toggle('pinned', !lowMotion && fit && innerHeight >= 640);
  const room = innerHeight - header - gallery.offsetHeight;
  const sticky = !lowMotion && innerWidth > 900 && room > 48 && examples.length >= 2;
  showcase.classList.toggle('sequenced', sticky);
  if (sticky) showcase.style.setProperty('--dock', Math.round(room * 0.4) + 'px');
  else showcase.style.removeProperty('--dock');
  // A stacked palette can be taller than a landscape phone. Keep the orbit
  // visible while retaining the heading whenever both fit.
  const focus = (prism ?? get('.junction')).getBoundingClientRect();
  const depth = focus.top + focus.height / 2 - apps.getBoundingClientRect().top;
  const shift = Math.max(0, depth - (innerHeight - header) * 0.64);
  studioOffset = Math.round(shift);
  apps.style.setProperty('--focus-offset', studioOffset + 'px');
  if (aligned && location.hash === '#' + aligned.id)
    aligned.scrollIntoView({ behavior: 'instant', block: 'start' });
}
export const isRemote = () => Number(endpoint.checked);
