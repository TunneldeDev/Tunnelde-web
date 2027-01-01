// The shell follows the rim coordinates used by scripts/brand.py on its square artboard.
const arcs = [
  [-178, -135, 76, 180, 270],
  [179, -143, 68, 270, 360],
  [178, 93, 69, 0, 90],
  [18, 190, 28, 270, 228], // Concave shoulder below the folder tab.
  [-64, 158, 52, 48, 90],
  [-177, 145, 65, 90, 180],
];

const artboardUnits = 80;
const rad = Math.PI / 180;
const segmentsPerArc = 16;
const outline = arcs.flatMap(([x, y, radius, start, end]) =>
  Array.from({ length: segmentsPerArc + 1 }, (_, i) => {
    const angle = (start + ((end - start) * i) / segmentsPerArc) * rad;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const outward = Math.sign(end - start);
    return {
      x: (x + radius * cos) / artboardUnits,
      y: (y + radius * sin) / artboardUnits,
      nx: outward * cos,
      ny: outward * sin,
    };
  }),
);

const face = 0;
const enamel = 1;
const silver = 2;
const blue = 3;
const lightGuide = 4;

// Depth, inset in artboard units, and material towards the next ring.
const profile = [
  [0.515, 7.0, enamel],
  [0.512, 1.7, enamel],
  [0.5, 0.0, enamel],
  [0.475, -1.2, enamel],
  [0.43, -1.5, enamel],
  [0.39, -1.2, enamel],
  [0.366, -0.9, silver],
  [0.35, -2.7, silver],
  [0.324, -3.9, silver],
  [0.278, -4.6, silver],
  [0.226, -4.7, silver],
  [0.198, -4.4, enamel],
  [0.178, -3.7, enamel],
  [0.137, -3.7, enamel],
  [0.112, -4.25, blue],
  [0.071, -4.65, blue],
  [0.02, -4.94, blue],
  [-0.039, -5.11, blue],
  [-0.099, -5.17, blue],
  [-0.159, -5.12, blue],
  [-0.216, -4.97, blue],
  [-0.269, -4.67, blue],
  [-0.294, -4.15, enamel],
  [-0.32, -4.15, enamel],
  [-0.337, -4.65, lightGuide],
  [-0.36, -5.0, lightGuide],
  [-0.384, -4.95, lightGuide],
  [-0.409, -4.45, enamel],
  [-0.432, -4.1, silver],
  [-0.46, -4.65, silver],
  [-0.508, -4.82, silver],
  [-0.554, -4.4, silver],
  [-0.589, -3.15, silver],
  [-0.611, -1.0, blue],
  [-0.618, 2.4, blue],
  [-0.618, 8.0, blue],
];

export function buildEmblemMesh() {
  const vertices: number[] = [];
  const indices: number[] = [];
  const count = outline.length;
  const stride = 7;

  function profileNormal(from: number, to: number) {
    const radial = profile[from][0] - profile[to][0];
    const axial = (profile[from][1] - profile[to][1]) / artboardUnits;
    const length = Math.hypot(radial, axial);
    return [radial / length, axial / length];
  }

  function ring(index: number, material: number) {
    const [z, inset] = profile[index];
    const before = profileNormal(Math.max(0, index - 1), Math.max(1, index));
    const after = profileNormal(
      Math.min(index, profile.length - 2),
      Math.min(index + 1, profile.length - 1),
    );
    const radial = before[0] + after[0];
    const axial = before[1] + after[1];
    const length = Math.hypot(radial, axial);
    const start = vertices.length / stride;
    for (const { x, y, nx, ny } of outline) {
      vertices.push(
        x - (nx * inset) / artboardUnits,
        y - (ny * inset) / artboardUnits,
        z,
        (nx * radial) / length,
        (ny * radial) / length,
        axial / length,
        material,
      );
    }
    return start;
  }

  let front = ring(0, profile[0][2]);
  for (let band = 0; band < profile.length - 1; band++) {
    const material = profile[band][2];
    if (band > 0 && material !== profile[band - 1][2]) front = ring(band, material);
    const back = ring(band + 1, material);
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      indices.push(front + i, back + i, front + next, front + next, back + i, back + next);
    }
    front = back;
  }

  function cap(index: number, direction: number, material: number) {
    const perimeter = ring(index, material);
    const center = vertices.length / stride;
    vertices.push(0, 0, profile[index][0], 0, 0, direction, material);
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      if (direction > 0) indices.push(center, perimeter + i, perimeter + next);
      else indices.push(center, perimeter + next, perimeter + i);
    }
  }

  cap(0, 1, enamel);
  cap(profile.length - 1, -1, blue);

  // The full artboard is a decal just above the front plate, as in the original render.
  const decal = vertices.length / stride;
  for (const [x, y] of [
    [-3.5, -3.5],
    [3.5, -3.5],
    [3.5, 3.5],
    [-3.5, 3.5],
  ]) {
    vertices.push(x, y, 0.522, 0, 0, 1, face);
  }
  indices.push(decal, decal + 1, decal + 2, decal, decal + 2, decal + 3);
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices), stride };
}
