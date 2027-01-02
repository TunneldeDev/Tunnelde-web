import { between, unit } from './progress.mjs';
import { homeHeight } from './home-viewport';
import { connect, curve, key, mix, pose, type Pose } from './flight-path';

const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
const middle = (b: DOMRect) => pose(b.left + b.width / 2, b.top + b.height / 2, b.width);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const wave = (t: number) => Math.sin(Math.PI * t);

type Screen = { w: number; h: number; header: number; touch: boolean };
type Section = { start: number; end: number; top: number };
function section(selector: string, pin: string, offset: number, shift = 0) {
  const rect = box(selector);
  const frame = box(pin);
  const start = scrollY + rect.top - offset + shift;
  return { start, end: start + Math.max(0, rect.height - frame.height), top: frame.top + shift };
}

function launch(screen: Screen, route: Section, hub: Pose) {
  const { w, h, header } = screen;
  const frame = box('.tunnel');
  const source = middle(frame);
  source.size *= 0.53;
  source.y += scrollY - frame.width * 0.044;
  const platform = box('.platforms');
  const compact = w <= 760;
  const first = box('.clip-strip a:nth-child(3)');
  const clip = box('.clip-strip a:nth-child(4)');
  const intro = Math.max(box('.tagline').right, box('.promise').right);
  const diameter = compact ? 10 : clamp((first.left - intro) * 0.58, 10, Math.min(92, w * 0.041));
  const inside = !compact && first.left - intro >= 15;
  const wall = w - Math.max(7, (w - platform.right) * 0.45);
  const edge = compact ? w - 7 : Math.min(w * 0.81, first.left - diameter * 0.69);
  const corner = Math.min(50, (edge - source.x) * 0.19);
  const shoulder = compact
    ? w - 7
    : !inside || edge > platform.left + w * 0.075
      ? wall
      : Math.min(edge, platform.left - diameter * 1.26);

  const distance = route.start;
  const device = box('.machine');
  const controls = box('.route-switch');
  const opening = (controls.bottom + device.top) / 2 - route.top + header;
  const free = Math.max(8, Math.min(diameter, (device.top - controls.bottom) * 0.56));
  const summit = Math.max(header + 21, source.y - h * 0.105);
  const turn = compact ? 0.195 : 0.22;
  const title = box('#route-title');
  const outside = compact
    ? w - 7
    : Math.min(w - free * 0.7, Math.max(w * 0.916, shoulder, title.right + free * 1.4));
  const y = (progress: number) => opening + distance * (1 - progress);
  const passage = header + distance + title.top - route.top;
  const glide = (platform.bottom + scrollY + passage) / 2;
  const bypass = compact || shoulder >= platform.right;
  const shoulderHeight = bypass
    ? Math.min(platform.top + scrollY - distance * 0.42 - 26, header + distance * 0.51)
    : platform.top + scrollY - distance * 0.374 - 31;
  const belowClip = Math.max(
    header + distance * 0.37,
    clip.bottom + scrollY + diameter * 0.53 - distance * 0.315,
  );
  const turnIn = bypass ? 0.701 : 0.635;
  const room = Math.max(0, outside - controls.right - free * 0.6);
  const sweep = Math.min(23, room * 0.86);
  const outsideY = (t: number) => Math.min(header + h - 24, y(t));
  const high = Math.min(header + h - 50, y(0.59) - (bypass ? 110 : Math.min(64, h * 0.089)));
  const handoff = route.start === route.end ? -1 : relaySlope(screen, hub, route);
  return curve([
    key(0, source, 0, -0.6),
    key(distance * turn * 0.68, pose(edge - corner, summit, Math.max(22, diameter * 1.35), 16, 2, -12)),
    key(distance * turn, pose(edge, summit + h * 0.084, diameter, -12, 11, -9)),
    key(
      distance * 0.315,
      pose(
        !compact && !inside ? intro + 24 : edge,
        compact ? header + distance * 0.37 : belowClip,
        Math.min(diameter, 26),
        -27,
        15,
      ),
    ),
    key(
      distance * (bypass ? 0.444 : 0.374),
      pose(shoulder, shoulderHeight, Math.min(diameter, 24), -32, 18),
    ),
    ...(bypass
      ? []
      : [
          key(
            distance * 0.446,
            pose(
              mix(shoulder, outside, 0.22),
              platform.bottom + scrollY - distance * 0.446 + 40,
              free,
              -26,
              15,
              4,
            ),
            undefined,
            -0.71,
          ),
          key(
            distance * 0.527,
            pose(mix(shoulder, outside, 0.83), glide - distance * 0.527, free, -22, 14, 5),
          ),
        ]),
    key(distance * 0.59, pose(outside, high, free, -20, 18, 4), 0, 0.84),
    ...(bypass
      ? [
          key(
            distance * 0.654,
            pose(outside - sweep * 0.47, outsideY(0.654) - (sweep > 8 ? 30 : 13), free, -18, 15, -4),
            -0.51,
            0.14,
          ),
        ]
      : []),
    key(
      distance * turnIn,
      pose(mix(outside, hub.x, bypass ? 0.18 : 0.053), outsideY(turnIn) - 2, free, -24, 10, -8),
      undefined,
      -0.35,
    ),
    key(
      distance * 0.738,
      pose(mix(outside, hub.x, 0.422), outsideY(0.738), free, -24, 10, -10),
      undefined,
      -1,
    ),
    key(distance * 0.81, pose(mix(outside, hub.x, 0.734), y(0.81), free, -32, 12, -8), undefined, -1),
    key(
      distance * 0.91,
      pose(
        mix(outside, hub.x, 0.934),
        handoff > 0 ? hub.y - Math.min(hub.size * 0.295, h * 0.054) : mix(hub.y, y(0.805), 0.44),
        hub.size * 0.56,
        -24,
        9,
        -6,
      ),
    ),
    key(distance, hub, 0, handoff),
  ]);
}

function relaySlope(screen: Screen, hub: Pose, route: Section) {
  return (
    ((screen.w <= 760 ? -1 : 1) * 2 * Math.PI * 0.19 * hub.size) / (0.44 * (route.end - route.start))
  );
}

function relay(screen: Screen, route: Section, direction: number) {
  const art = middle(box('.relay-core'));
  art.y += screen.header - route.top;
  const reach = Math.min(art.size * 0.74, screen.w * 0.072);
  return (scroll: number) => {
    if (route.end === route.start) return { ...art, yaw: 0, pitch: 23 };
    const t = unit((scroll - route.start) / (route.end - route.start));
    const hold = 0.5 * (1 - unit(1 - t / 0.44) ** 2 + unit((t - 0.56) / 0.44) ** 2);
    const lobe = Math.cos(hold * Math.PI);
    const lift = screen.w <= 760 ? -lobe * lobe : lobe;
    return pose(
      art.x + direction * reach * Math.sin((hold - 0.5) * Math.PI),
      art.y + Math.sin(hold * Math.PI * 2) * lift * art.size * 0.19,
      art.size,
      direction * (hold * 64 - 32),
      10 + wave(hold) * 13,
      direction * (hold - 0.5) * -9,
    );
  };
}

function enterBench(screen: Screen, route: Section, bench: Section, hub: Pose, port: Pose) {
  const { touch, w, h, header } = screen;
  const d = bench.start - route.end;
  const at = (t: number) => route.end + t * d;
  const machine = box('.machine');
  const label = box('.secure-channel');
  const copy = box('.route-explanation');
  const channel = (machine.right + label.left) / 2;
  const under = (machine.bottom + copy.top) / 2 - route.top + header;
  const margin = box('#story-title').left;
  const lane = touch ? 7 : margin * 0.46;
  const size = touch ? 10 : Math.min(w * 0.04, 75, margin * 0.62);
  const small = Math.min(
    size,
    (copy.top - machine.bottom) * 0.58,
    Math.max(6, (label.left - machine.right) * 0.61),
  );
  const gap = (p: number) => under - d * p;
  const title = box('#story-title').bottom - bench.top + header;
  const headroom = Math.max(port.y + 22, title + d * 0.115 + size * 0.76);
  const bend = touch
    ? clamp((under - headroom - 46) / d, 0.305, 0.5)
    : clamp((under - port.y + h * 0.094) / d, 0.475, 0.61);
  const turn = gap(bend);
  const channelX = Math.max(channel, machine.right + small * 0.88);
  const exit = touch ? 0.123 : 0.145;
  const bypass = touch ? Math.min(hub.y - 11, gap(0.26) + 19) : Math.min(hub.y - 43, gap(0.274) - 25);
  const steer = touch ? 0.26 : 0.274;
  const rim = lane + (channelX - lane) * 0.163;
  const mid = mix(steer, bend, 0.5);
  const gate = Math.min(headroom + 14, turn - 16);
  const low = Math.min(port.y - 72, turn - 14);
  const span = Math.min(52, (port.y - low) * 0.54);
  return curve([
    key(route.end, hub, 0, route.start === route.end ? -1 : -Math.abs(relaySlope(screen, hub, route))),
    ...(touch
      ? []
      : [key(at(0.033), pose(hub.x - 9, hub.y - 19, hub.size * 0.92, -2, 10, -3), -0.83, -0.68)]),
    key(
      at(exit),
      pose(channelX + small * 0.23, bypass, small, -35, 9, -7),
      touch ? -0.16 : -0.49,
      touch ? -0.32 : 0.25,
    ),
    key(
      at(steer),
      pose(channelX - (channelX - lane) * 0.065, gap(steer) - 9, small, -42, 13, -12),
      touch ? -0.32 : -0.78,
      -0.3,
    ),
    key(at(mid), pose(mix(channelX, rim, 0.52), gap(mid), small, -29, 15, -8), undefined, -1),
    key(at(bend), pose(rim, turn, small, -22, 17, -4), undefined, -1),
    ...(touch
      ? [
          key(at(bend + 0.085), pose(lane, gate, size, 6, 17), 0),
          key(at(0.877), pose(lane, headroom, size, 12, 15, 4), 0),
          key(
            at(0.943),
            pose(
              mix(lane, port.x, 0.45),
              mix(headroom, port.y, 0.32),
              mix(size, port.size, 0.5),
              8,
              18,
              6,
            ),
          ),
        ]
      : [
          key(at(bend + 0.066), pose(mix(lane, rim, 0.36), low, size, -7, 17), -0.77, 0),
          key(at(bend + 0.15), pose(lane, low + span * 0.48, size, 6, 17), 0),
          key(
            at(0.895),
            pose(mix(lane, margin, 0.245), port.y - span * 0.56, size * 0.74, 12, 15, 4),
            undefined,
            0.49,
          ),
          key(at(0.95), pose(mix(lane, port.x, 0.47), port.y - span * 0.13, size * 0.8, 8, 18, 6)),
        ]),
    key(bench.start, port, 0, bench.start === bench.end ? -1 : 0),
  ]);
}

function checkpoints(screen: Screen, bench: Section) {
  const stops = [...document.querySelectorAll('.story-rail button')].map((button, i) => {
    const slot = middle(
      button.querySelector(screen.touch ? 'svg' : '.chapter-point')!.getBoundingClientRect(),
    );
    // The highlighted row shifts by 5px. Compute every point in its selected position.
    if (!screen.touch) {
      const matrix = getComputedStyle(button).transform;
      slot.x += 5 - (matrix === 'none' ? 0 : new DOMMatrixReadOnly(matrix).m41);
    } else slot.size = Math.min(24, slot.size * 1.22);
    slot.y += screen.header - bench.top;
    slot.yaw = 20 - 14 * (i % 2);
    return slot;
  });
  const last = stops.length - 1;
  return (position: number) => {
    const t = clamp(position, 0, last);
    const i = Math.min(Math.floor(t), last - 1);
    const f = between(t - i, 0.05, 0.95);
    const current = connect(stops[i], stops[i + 1], f);
    const motion = wave(f);
    // A shallow S has the same tangent on both sides of each chapter.
    const sway = 0.14 * Math.sin(2 * Math.PI * f);
    if (screen.touch) current.y -= sway * 26;
    else current.x += sway * current.size * 0.65;
    current.size *= 1 + motion * 0.28;
    current.yaw -= motion * 43;
    current.roll -= motion * 10;
    return current;
  };
}

function enterStudio(screen: Screen, bench: Section, port: Pose, focus: number, dest: Pose) {
  const { w, h, touch } = screen;
  const d = focus - bench.end;
  const at = (t: number) => bench.end + d * t;
  const left = box('.home-plugins').left;
  const lane = touch ? w - 7 : left * 0.43;
  const size = touch ? 10 : Math.min(64, left * 0.62);
  const start = key(bench.end, port, 0, bench.start === bench.end ? -1 : 0);
  if (touch) {
    const span = Math.min(d * 0.255, Math.max(w * 0.205, h * 0.187), h * 0.33, 193);
    const pinned = bench.start !== bench.end;
    const keep = pinned ? port.y + 32 : Math.max(screen.header + 30, port.y - d * 0.09);
    return curve([
      start,
      key(at(0.145), pose(lane - 5, keep, size, -19, 14, -6)),
      key(at(0.36), pose(lane, mix(keep, dest.y + span, 0.39), size, -37, 16, -9)),
      key(focus - span, pose(lane, dest.y + span - 28, size, -29, 17, -8), 0, 0.86),
      key(focus - span + 38, pose(lane - 42, dest.y + span - 30, size + 10, -15, 14, -4), -1.38, -1),
      key(focus, dest, -0.81, -1),
    ]);
  }
  const bottom = box('.home-plugins .section-row').bottom;
  const panel = box('.studio-scene, .splitter');
  const gap = scrollY + (bottom + panel.top) / 2;
  const narrow = Math.min(size, (panel.top - bottom) * 0.54);
  const across = clamp((gap - focus + d - dest.y) / d - 0.063, 0.492, 0.755);
  const leave = Math.max(0.3, across - 0.36);
  const clearance = gap - at(leave);
  return curve([
    start,
    key(at(leave * 0.59), pose(lane, mix(port.y, clearance, 0.36), size, -37, 18, -9), 0, 0.55),
    key(at(leave), pose(left * 0.83, clearance - 12, narrow, -27, 19, -5), 0.92, 0.08),
    key(
      at(leave + 0.075),
      pose(mix(left, dest.x, 0.235), clearance - d * 0.075, narrow, -8, 16),
      undefined,
      -1,
    ),
    key(at(across), pose(dest.x - narrow * 1.13, gap - at(across), narrow, 12, 17, 5), 0.29, -0.54),
    key(focus, dest, 0.05, -0.27),
  ]);
}

function galleryPath(screen: Screen, focus: number, dest: Pose, hasPalette: boolean) {
  const { w, h, header, touch } = screen;
  const grid = box('.plug-grid');
  const runway = box('.showcase');
  const frame = box('.gallery-frame');
  const count = document.querySelectorAll('.plug-grid > a').length;
  const span = Math.max(0, runway.height - frame.height);
  const inset = span ? parseFloat(getComputedStyle(document.querySelector('.gallery-frame')!).top) : 0;
  const sweep = scrollY + runway.top - inset;
  const release = sweep + span;
  const top = grid.top - frame.top + inset;
  const bottom = top + grid.height;
  const above = header + h * 0.44;
  const junction = middle(box('.junction'));
  junction.y += inset - frame.top;
  const margin = w - grid.right;
  const laneX = w - (touch ? 7 : Math.min(margin * 0.38, w * 0.05));
  const size = touch ? 10 : Math.max(12, Math.min(margin * 0.36, 65));
  const bend = span
    ? Math.min(header + h * 0.58, bottom - grid.height * 0.4)
    : header + h * (touch ? 0.52 : 0.58);
  const dockY = Math.min(above, bend - 20);
  const arrival = middle(box('.arrival-core'));
  const dock = scrollY + arrival.y - dockY;
  arrival.y = dockY;
  const nodes = [key(focus, dest, touch ? -0.81 : 0.05, touch ? -1 : -0.27)];
  let side = 1;
  if (span > 0) {
    const step = span / count;
    const lane = top - junction.size * 0.61;
    const linkBottom = box('.gallery-link').bottom - frame.top + inset;
    const radius = Math.max(
      18,
      Math.min(junction.size * 0.63, (lane - linkBottom - junction.size * 0.74) / 1.95),
    );
    const width = grid.width / count;
    const column = (i: number) => grid.left + (i + 0.5) * width;
    if (hasPalette) {
      const d = sweep - focus;
      nodes.push(
        key(
          focus + d * 0.435,
          pose(dest.x + dest.size * 0.11, dest.y - d * 0.142, junction.size * 0.88, 31, 16, 4),
          0.08,
          -0.51,
        ),
      );
      nodes.push(
        key(
          focus + d * 0.801,
          pose(mix(dest.x, junction.x, 0.84), junction.y + d * 0.16, junction.size * 0.88, 39, 18, 7),
        ),
      );
    }
    nodes.push(key(sweep, junction, -0.35, -0.25));
    // Round the end of the first wire above the row, leaving enough room
    // to move right without retracing the incoming line.
    nodes.push(
      key(
        sweep + step * 0.39,
        pose(column(0) + radius * 1.55, lane - radius * 1.78, junction.size * 0.87, 22, 15, -7),
      ),
    );
    nodes.push(
      key(
        sweep + step * 0.64,
        pose(column(0), lane - radius * 0.72, junction.size * 0.86, 25, 15),
        0,
        0.81,
      ),
    );
    nodes.push(
      key(sweep + step * 0.91, pose(column(0) + radius * 1.48, lane, junction.size * 0.83, 36, 15, 8)),
    );
    for (let i = 1; i < count; i++) {
      const when = sweep + (i + 0.68) * step;
      if (i > 1)
        nodes.push(
          key(
            when - step * 0.5,
            pose(column(i) - width / 2, lane - radius * 0.7, junction.size * 0.8, 9, 16, -7),
          ),
        );
      nodes.push(
        key(
          when,
          pose(column(i), lane, junction.size * 0.86, (1 - i) * 25, 15),
          i === count - 1 ? 0.6 : 0.44,
          0,
        ),
      );
    }
    nodes.push(key(release, pose(laneX - size * 0.95, lane, size, 45, 17, 10), 1.12, 0));
    const drop = bottom - bend;
    nodes.push(
      key(release + drop * 0.35, pose(laneX, mix(lane, bend, 0.27), size, 58, 16, 14), 0, undefined),
    );
  } else if (!touch) {
    // A wide, short viewport has one unpinned row. Cross the splitter
    // below the editor and leave the whole row on the outside.
    const line = sweep + top - junction.size * 0.82;
    const when = Math.max(focus + 192, line - above);
    const pass = focus + (when - focus) * 0.52;
    nodes.push(key(focus + (pass - focus) * 0.5, pose(dest.x + 22, dest.y - 9, size, 32, 11)));
    nodes.push(key(pass, pose(junction.x, line - pass - 17, junction.size, 4, 14), 1.52, -0.21));
    nodes.push(key(when - 52, pose(laneX - 85, line - when + 52, size, 8, 15, -5), undefined, -1));
    nodes.push(key(when, pose(laneX, line - when + 12, size, 46, 18, 7), 0, 0.56));
  } else {
    // In a stacked layout cross each open gutter only once, alternating
    // sides. The turn enters and exits on the same moving gutter tangent.
    const slots = [...document.querySelectorAll<HTMLElement>('.plug-grid > a')]
      .slice(1)
      .map((el) => sweep + top + el.offsetTop - 35);
    const gaps = [sweep + junction.y, ...slots];
    if (hasPalette) {
      const span = Math.min((gaps[0] - focus - dest.y) * 0.47, Math.max(w * 0.205, h * 0.187), 193);
      nodes.push(key(focus + span - 38, pose(49, dest.y - span + 30, 20, -22, 17, -4), -1.38, -1));
      nodes.push(key(focus + span, pose(7, dest.y - span + 28, 10, -43, 18), 0, 0.63));
      side = -1;
    }
    for (let i = hasPalette ? 0 : 1; i < gaps.length; i++) {
      const y = gaps[i];
      const last = nodes[nodes.length - 1].scroll;
      const when = Math.max(y - (i === 0 ? Math.max(above, dest.y - 34) : above), last + 150);
      const range = Math.min(121, (when - last) * 0.62, w * 0.31);
      const x = side > 0 ? laneX : w - laneX;
      const center = y - when;
      nodes.push(key(when - range, pose(x, center + range - 29, size, -side * 28, 17), 0, 0.81));
      nodes.push(
        key(
          when - range + 38,
          pose(x - side * 45, center + range - 30, 26, -side * 15, 17),
          -side * 1.47,
          -1,
        ),
      );
      nodes.push(key(when, pose(junction.x, center, 47, 0, 14, -side * 8), undefined, -1));
      nodes.push(
        key(
          when + range - 38,
          pose(w - x + side * 45, center - range + 30, 26, side * 15, 17),
          -side * 1.47,
          -1,
        ),
      );
      nodes.push(key(when + range, pose(w - x, center - range + 29, size, side * 30, 15), 0, 0.81));
      side = -side;
    }
  }
  const clear = release + bottom - bend;
  const run = dock - clear;
  const edge = side > 0 ? laneX : w - laneX;
  const insetX = span ? Math.min(margin * 0.25, 48) : 0;
  nodes.push(
    key(
      clear,
      pose(edge - side * insetX, bend + size * 0.53, size, 42, 15, 11),
      -side * (span ? 0.74 : 0.15),
      0.65,
    ),
  );
  nodes.push(
    key(
      clear + run * 0.33,
      pose(
        mix(edge, arrival.x, 0.27),
        bend + Math.max(33, size),
        mix(size, arrival.size, 0.29),
        8,
        10,
        -5,
      ),
    ),
  );
  nodes.push(key(dock, arrival, 0, -1));
  const path = curve(nodes);
  return { dockY, follow: (s: number) => (s < dock ? path(s) : { ...arrival, y: dockY - (s - dock) }) };
}

export function buildFlight(shift: number, relayOffset = 0) {
  const header = box('.td-header').height;
  const w = document.documentElement.clientWidth;
  const screen = { w, header, h: homeHeight - header, touch: w <= 900 };
  const route = section('.port-route', '.route-pin', header, relayOffset);
  const bench = section('.story', '.story-pin', header);
  const focus = scrollY + box('.home-plugins').top + shift - header;
  const center = document.querySelector<HTMLElement>('.prism-core');
  const dest = middle(center?.getBoundingClientRect() ?? box('.junction'));
  // The orbit can be mid-rotation when a jump or resize rebuilds the path.
  if (center) dest.size = center.offsetWidth;
  dest.y += scrollY - focus;
  const checkpoint = checkpoints(screen, bench);
  const bridges = [1, -1].map((direction) => {
    const cross = relay(screen, route, direction);
    const start = launch(screen, route, cross(route.start));
    const end = enterBench(screen, route, bench, cross(route.end), checkpoint(0));
    return (scroll: number) => {
      if (scroll < route.start) return start(scroll);
      if (scroll <= route.end) return cross(scroll);
      return end(scroll);
    };
  });
  const exits = Array.from({ length: 4 }, (_, index) =>
    enterStudio(screen, bench, checkpoint(index), focus, dest),
  );
  const gallery = galleryPath(screen, focus, dest, !!center);
  function follow(scroll: number, reverse: number, position?: number) {
    if (scroll < bench.start) {
      if (reverse === 0 || reverse === 1) return bridges[reverse](scroll);
      return connect(bridges[0](scroll), bridges[1](scroll), reverse);
    }
    const pinned = bench.start !== bench.end;
    if (scroll <= bench.end)
      return checkpoint(
        position ?? (pinned ? (3 * (scroll - bench.start)) / (bench.end - bench.start) : 0),
      );
    if (scroll < focus) return exits[pinned ? 3 : Math.round(position ?? 0)](scroll);
    return gallery.follow(scroll);
  }
  return { follow, dockY: gallery.dockY };
}
