import { buildEmblemMesh } from './emblem-mesh';

const vertexSource = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in float material;

uniform mat3 rotation;
out vec3 viewPosition;
out vec3 viewNormal;
out vec3 localPosition;
flat out int surface;

void main() {
  viewPosition = rotation * position;
  viewNormal = rotation * normal;
  localPosition = position;
  surface = int(material);
  // Same orthographic framing and vertical target as the Blender hero at rest.
  gl_Position = vec4((viewPosition.xy + vec2(0.0, 0.517)) / vec2(5.9, 4.425),
                     -viewPosition.z / 9.0, 1.0);
}
`;

const fragmentSource = `#version 300 es
precision highp float;

uniform sampler2D artwork;
in vec3 viewPosition;
in vec3 viewNormal;
in vec3 localPosition;
flat in int surface;
out vec4 color;

const vec3 camera = vec3(0.0, 0.0, 1.0);

// Rectangular studio lights reflected in the metal. Rougher finishes use wider panels.
float softbox(vec3 ray, vec3 direction, vec2 size) {
  vec3 aim = normalize(direction);
  vec3 across = normalize(vec3(aim.z, 0.0, -aim.x));
  vec2 projected = vec2(dot(ray, across), dot(ray, cross(aim, across)));
  vec2 edge = 1.0 - smoothstep(size * 0.58, size, abs(projected));
  return edge.x * edge.y * smoothstep(0.1, 0.5, dot(ray, aim));
}

vec3 srgb(vec3 linear) {
  linear = max(linear, 0.0);
  return mix(12.92 * linear, 1.055 * pow(linear, vec3(1.0 / 2.4)) - 0.055,
             step(vec3(0.0031308), linear));
}

void main() {
  vec3 n = normalize(viewNormal);
  vec3 ray = normalize(reflect(-camera, n) * 6.0 + viewPosition * 0.66);
  vec3 light;
  if (surface == 0) {
    vec2 uv = vec2(localPosition.x, -localPosition.y) / 7.0 + 0.5;
    vec4 mark = texture(artwork, uv);
    if (mark.a < 0.5) discard;
    float ink = 1.0 - smoothstep(0.06, 0.22, mark.b);
    float coat = softbox(ray, vec3(-0.83, -0.74, 0.40), vec2(0.47, 0.25));
    float fill = softbox(ray, vec3(0.0, 0.75, 0.92), vec2(0.90, 0.40));
    light = mark.rgb * mix(vec3(0.24, 0.39, 0.55), vec3(1.0), 1.0 - ink);
    light += ink * (vec3(0.0005, 0.0018, 0.005) + coat * vec3(0.001, 0.006, 0.024));
    light += (1.0 - ink) * (0.022 * fill + 0.014 * coat) * vec3(0.75, 0.89, 1.0);
  } else {
    float sky = 0.5 + 0.5 * ray.y;
    float frost = softbox(ray, vec3(-0.42, 0.88, 0.42), vec2(0.83, 0.36));
    float overhead = softbox(ray, vec3(-0.13, 0.72, -0.76), vec2(0.84, 0.40));
    float strip = softbox(ray, vec3(0.83, 0.18, -0.60), vec2(0.23, 0.63));
    float rim = softbox(ray, vec3(0.71, 0.40, -0.57), vec2(0.28, 0.13));
    float fill = softbox(ray, vec3(-0.84, -0.09, -0.52), vec2(0.35, 0.78));
    float lower = softbox(ray, vec3(0.27, -0.75, -0.53), vec2(0.68, 0.30));
    float polish = softbox(ray, vec3(0.03, 0.91, -0.63), vec2(0.64, 0.21));
    vec3 studio = frost * vec3(0.78, 0.91, 1.0) + overhead * vec3(0.25, 0.48, 0.96)
                + strip * vec3(0.15, 0.60, 0.87) + rim * vec3(0.45, 0.72, 0.87)
                + fill * vec3(0.12, 0.28, 0.73)
                + lower * vec3(0.05, 0.12, 0.32);
    vec3 reflection = polish * vec3(0.29, 0.39, 0.52);
    float grazing = pow(1.0 - clamp(dot(n, camera), 0.0, 1.0), 3.0);
    if (surface == 1) {
      light = vec3(0.0015, 0.003, 0.008) + studio * (0.031 + 0.042 * grazing);
    } else if (surface == 2) {
      light = vec3(0.018, 0.038, 0.078) * (0.46 + 0.60 * sky)
            + studio * (0.62 + 0.24 * grazing) + reflection;
    } else if (surface == 3) {
      light = vec3(0.007, 0.023, 0.080) * (0.62 + 0.53 * sky)
            + studio * vec3(0.14, 0.31, 0.62) * (0.66 + 0.48 * grazing)
            + reflection * 0.63;
    } else {
      light = vec3(0.010, 0.117, 0.57) + studio * vec3(0.16, 0.38, 0.48);
    }
  }
  // A shoulder above the artwork's range keeps the brightest reflections cool.
  light /= 1.0 + 0.22 * max(0.0, max(light.r, max(light.g, light.b)) - 0.70);
  color = vec4(srgb(light), 1.0);
}
`;

type DrawEmblem = (yaw: number, pitch: number, roll: number, diameter: number) => void;

function makeProgram(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  gl.deleteProgram(program);
  return null;
}

function setRotation(out: Float32Array, yaw: number, pitch: number, roll: number) {
  const radians = Math.PI / 180;
  const cy = Math.cos(yaw * radians);
  const sy = Math.sin(yaw * radians);
  const cp = Math.cos(pitch * radians);
  const sp = Math.sin(pitch * radians);
  const cr = Math.cos(roll * radians);
  const sr = Math.sin(roll * radians);
  // Yaw turns the right edge towards the eye. Roll is about the screen normal.
  out[0] = cr * cy - sr * sp * sy;
  out[1] = -sr * cy - cr * sp * sy;
  out[2] = cp * sy;
  out[3] = sr * cp;
  out[4] = cr * cp;
  out[5] = sp;
  out[6] = -cr * sy - sr * sp * cy;
  out[7] = sr * sy - cr * sp * cy;
  out[8] = cp * cy;
}

export async function createEmblem(canvas: HTMLCanvasElement): Promise<DrawEmblem | null> {
  let context: WebGL2RenderingContext | null;
  try {
    context = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    });
  } catch {
    return null;
  }
  if (!context || context.isContextLost()) return null;
  const gl = context;

  let lost = false;
  const onLost = () => {
    lost = true;
  };
  canvas.addEventListener('webglcontextlost', onLost, { once: true });

  let program: WebGLProgram | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let vertices: WebGLBuffer | null = null;
  let indices: WebGLBuffer | null = null;
  let texture: WebGLTexture | null = null;
  let ready = false;
  try {
    const image = new Image();
    image.src = '/media/emblem.webp';
    await image.decode();
    if (lost || gl.isContextLost()) return null;

    program = makeProgram(gl);
    vao = gl.createVertexArray();
    vertices = gl.createBuffer();
    indices = gl.createBuffer();
    texture = gl.createTexture();
    if (!program || !vao || !vertices || !indices || !texture) return null;
    const rotationLocation = gl.getUniformLocation(program, 'rotation');
    if (rotationLocation === null) return null;

    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.useProgram(program);
    gl.bindVertexArray(vao);

    const mesh = buildEmblemMesh();
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    const floatBytes = Float32Array.BYTES_PER_ELEMENT;
    for (const [location, size, offset] of [
      [0, 3, 0],
      [1, 3, 3],
      [2, 1, 6],
    ]) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(
        location,
        size,
        gl.FLOAT,
        false,
        mesh.stride * floatBytes,
        offset * floatBytes,
      );
    }

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
    if (anisotropy) {
      const max = gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number;
      gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, max));
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, 'artwork'), 0);

    const rotation = new Float32Array(9);
    const indexCount = mesh.indices.length;
    let lastYaw: number, lastPitch: number, lastRoll: number;
    const render: DrawEmblem = (yaw, pitch, roll, diameter) => {
      if (lost || !Number.isFinite(yaw) || !Number.isFinite(pitch) || !Number.isFinite(roll)) return;
      // Render close to the displayed size. Downsampling a 960px composited
      // canvas into a small tab icon would skip over its narrow highlights.
      const desired = (diameter * Math.min(3, devicePixelRatio)) / 0.53;
      const width = [64, 112, 184, 300, 480, 720].find((w) => w >= desired) ?? 960;
      if (canvas.width !== width || canvas.height !== (width * 3) / 4) {
        canvas.width = width;
        canvas.height = (width * 3) / 4;
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      } else if (yaw === lastYaw && pitch === lastPitch && roll === lastRoll) return;
      lastYaw = yaw;
      lastPitch = pitch;
      lastRoll = roll;
      setRotation(rotation, yaw, pitch, roll);
      gl.uniformMatrix3fv(rotationLocation, false, rotation);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
    };

    render(25.5, 20, 0, canvas.clientWidth * 0.53);
    if (gl.getError() !== gl.NO_ERROR) return null;
    ready = true;
    return render;
  } catch {
    return null;
  } finally {
    if (!ready) {
      canvas.removeEventListener('webglcontextlost', onLost);
      gl.deleteTexture(texture);
      gl.deleteBuffer(indices);
      gl.deleteBuffer(vertices);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    }
  }
}
