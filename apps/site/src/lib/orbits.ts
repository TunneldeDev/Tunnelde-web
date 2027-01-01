// Each pair of splines passes through a device and converges on the moving mark.
// Work in CSS pixels. Bound the backing store on dense and ultrawide screens.
type Point = { x: number; y: number };
type Curve = [Point, Point, Point, Point];
const point = (x: number, y: number) => ({ x, y });
function at([a, b, c, d]: Curve, t: number) {
  const u = 1 - t;
  const blend = (a: number, b: number, c: number, d: number) =>
    u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  return point(blend(a.x, b.x, c.x, d.x), blend(a.y, b.y, c.y, d.y));
}

export function createOrbits(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const colors = ['57b8ff', '2ff1d7', 'a18aff', '559dff'];
  const paper = ['0969da', '008889', '8052d6', '116ce1'];
  function packet(curve: Curve, t: number, tint: string, amount: number) {
    const current = at(curve, t),
      last = at(curve, Math.max(0, t - 0.13));
    const gradient = ctx!.createLinearGradient(last.x, last.y, current.x, current.y);
    gradient.addColorStop(0, '#' + tint + '00');
    gradient.addColorStop(1, '#' + tint);
    ctx!.beginPath();
    ctx!.moveTo(last.x, last.y);
    for (let j = 1; j <= 10; j++) {
      const p = at(curve, Math.max(0, t - 0.13 + j * 0.013));
      ctx!.lineTo(p.x, p.y);
    }
    ctx!.globalAlpha = amount;
    ctx!.strokeStyle = gradient;
    ctx!.lineWidth = 2;
    ctx!.stroke();
    const light = ctx!.createRadialGradient(current.x, current.y, 0, current.x, current.y, 14);
    light.addColorStop(0, '#fff');
    light.addColorStop(0.12, '#' + tint);
    light.addColorStop(1, '#' + tint + '00');
    ctx!.fillStyle = light;
    ctx!.fillRect(current.x - 14, current.y - 14, 28, 28);
  }
  return (box: DOMRect, nodes: DOMRect[], core: Point, clock: number, focus: number, lift: number) => {
    const { width: w, height: h } = box;
    if (w < 1 || h < 1) return;
    const resolution = Math.min(2, devicePixelRatio, Math.sqrt(2800000 / (w * h)));
    const width = Math.ceil(w * resolution),
      height = Math.ceil(h * resolution);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(resolution, 0, 0, resolution, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const light = document.documentElement.dataset.theme === 'light';
    ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';
    const compact = w <= 760;
    const strength = compact ? 0.72 : 1;
    const end = point(core.x - box.left, core.y - box.top);
    for (const [i, node] of nodes.entries()) {
      const left = i < 2;
      const lower = i % 2 === 1;
      const sign = left ? 1 : -1;
      const span = sign * w;
      const tint = (light ? paper : colors)[i];
      const active = focus === i;
      const amount = strength * (active ? 1.7 : focus === -1 ? 1 : 0.42);
      const nodeX = compact ? (left ? -0.12 : 1.12) * w : node.left + node.width / 2 - box.left;
      const nodeY = compact
        ? lower
          ? end.y + 0.1 * h
          : end.y - 0.08 * h
        : node.top + node.height / 2 - box.top;
      const n = point(nodeX, nodeY);
      const edge = point(left ? -w * 0.05 : w * 1.05, nodeY + (lower ? 0.21 : -0.11) * h);
      const shift = h * 0.033 * Math.sin(clock * 2 + i * 1.7 + lift * 7);
      const ribbon = ctx.createLinearGradient(edge.x, edge.y, end.x, end.y);
      ribbon.addColorStop(0, '#' + tint + '12');
      ribbon.addColorStop(0.35, '#' + tint + 'bd');
      ribbon.addColorStop(0.78, light ? '#086bd0bb' : '#67cfffca');
      ribbon.addColorStop(1, '#' + tint);
      const full = compact ? 8 : 13;
      for (let j = -full; j <= full; j++) {
        const z = j / full;
        const strand = point(n.x, n.y + z * h * 0.012);
        const control = lower ? -0.29 : 0.12;
        const out = point(n.x + span * 0.119, strand.y + (control + z * 0.17) * h + shift);
        const entry = point(2 * n.x - out.x, 2 * strand.y - out.y);
        const tail = point(edge.x + span * 0.09, edge.y + (lower ? 0.01 : 0.14) * h + z * h * 0.08);
        const near = point(
          end.x - span * (lower ? 0.27 : 0.12),
          end.y + ((lower ? 0.016 : -0.18) + z * 0.125) * h - shift,
        );
        const head = point(end.x, end.y + z * h * 0.015);
        ctx.beginPath();
        ctx.moveTo(edge.x, edge.y);
        ctx.bezierCurveTo(tail.x, tail.y, entry.x, entry.y, strand.x, strand.y);
        ctx.bezierCurveTo(out.x, out.y, near.x, near.y, head.x, head.y);
        ctx.strokeStyle = ribbon;
        ctx.globalAlpha = Math.min(1, amount * (j === 0 ? 0.67 : 0.26 - Math.abs(z) * 0.2));
        ctx.lineWidth = j === 0 ? 1.45 : 0.8;
        ctx.stroke();
        if (j === 0) {
          for (const width of [6, 20, 46]) {
            ctx.lineWidth = width;
            ctx.globalAlpha = (amount * 0.24) / Math.sqrt(width);
            ctx.stroke();
          }
        }
        if (j === 0 || (!compact && j === -4)) {
          const t = (clock * 0.47 + i * 0.237 + (j === 0 ? 0 : 0.56) + lift * 1.2) % 1;
          const envelope = Math.min(1, t / 0.12, (1 - t) / 0.14);
          packet([strand, out, near, head], t, tint, Math.min(1, amount * 0.95) * envelope);
        }
      }
    }
  };
}
