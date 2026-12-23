// Draws the traces and the light in them on the graphics card. The traces are
// sent there once, so moving over the board costs next to nothing.
import { lengthOf, risen, within, type Cell, type Point, type Trace } from "./routes";

/** `x` and `y` are how far the camera is from the middle of the first place. */
export type Pose = Point & { zoom: number };
export type Mesh = { traces: Trace[]; array: WebGLVertexArrayObject; buffers: WebGLBuffer[]; ranges: [number, number][]; count: number };

// Light cools behind its front, at the same rate everywhere. Stops are ages in milliseconds.
const cooling: [number, string][] = [
  [0, "#f5ffff00"], [16, "#f5ffff"], [80, "#7deeff"], [260, "#1fb4ffcc"], [700, "#1684ff80"],
  [1300, "#1670ff55"], [2400, "#1157e228"], [4200, "#0850c400"],
];
export const coolTime = 4200;
const travel = 2300;

/** Light bursting out over a place from one point. */
export class Wave {
  static readonly time = travel + coolTime;
  static readonly travel = travel;
  private readonly feather: number;
  readonly spread: number;
  readonly whole: number;

  constructor(readonly origin: Point, reach: number) {
    this.feather = Math.min(230, reach * 0.3);
    this.spread = this.feather * 0.6;
    this.whole = reach + this.feather + this.spread;
  }

  // Burst out, then ease off towards the edges of the screen.
  front(elapsed: number) {
    const t = Math.max(0, elapsed / travel);
    return this.whole * (t < 1 ? t * (1.6 - 0.6 * t) : 1 + (t - 1) * 0.4);
  }

  /** When the front gets to a distance. */
  when(distance: number) {
    const share = Math.min(1, (distance + this.spread) / this.whole);
    return (travel * (1.6 - Math.sqrt(2.56 - 2.4 * share))) / 1.2;
  }

  /** Between these distances the dark ahead of the front begins. */
  dark(elapsed: number): [number, number] {
    const edge = Math.max(1, this.front(elapsed) - this.spread);
    return [Math.max(0, edge - this.feather), edge];
  }
}

const head = `#version 300 es
precision highp float;`;

const lineVertex = `${head}
layout(location=0) in vec2 at;
layout(location=1) in vec2 normal;
layout(location=2) in vec4 shade;
layout(location=3) in vec4 more; // distance along the trace, side, calm, delay
uniform vec2 shift, screen;
uniform float zoom, reach, weight;
out vec2 place;
out vec4 color;
out float along, side, calm;
flat out float delay;
void main() {
  // Rings are too tight for a wide glow.
  bool ring = more.w > 9.0;
  side = more.y * (ring ? min(reach, weight * 0.5 + 1.0) : reach);
  place = at + normal * side;
  along = more.x;
  calm = more.z;
  delay = ring ? more.w - 10.0 : more.w;
  color = shade;
  gl_Position = vec4((place + shift) * zoom / screen * vec2(1, -1), 0, 1);
}`;

const lineFragment = `${head}
in vec2 place;
in vec4 color;
in float along, side, calm;
flat in float delay;
uniform sampler2D cooling;
uniform int kind; // 0 at rest, 1 a wave, 2 a pulse
uniform float weight, sharp, strength, quiet;
uniform vec2 origin;
uniform vec3 wave; // elapsed, whole, spread
uniform vec4 pulse; // head, speed, direction, oldest
uniform vec4 pane;
uniform vec2 span; // where a pulse can get
uniform float hush, dim;
uniform vec3 lamp;
out vec4 result;

float ageInWave() {
  float share = (distance(place, origin) + wave.z * delay / 4.0) / wave.y;
  float t = share < 1.0 ? (1.6 - sqrt(2.56 - 2.4 * share)) / 1.2 : 1.0 + (share - 1.0) / 0.4;
  return wave.x - t * ${travel}.0;
}

void main() {
  vec2 inside = smoothstep(pane.xy - 40.0, pane.xy + 10.0, place) * smoothstep(-pane.zw - 40.0, -pane.zw + 10.0, -place);
  float open = strength * (1.0 - hush * inside.x * inside.y);
  float away = abs(side);
  float core = clamp((weight * 0.5 - away) * sharp + 0.5, 0.0, 1.0);
  if (kind == 0) {
    float lit = dim < 1.0 ? mix(dim, 1.0, smoothstep(-60.0, 260.0, ageInWave())) : 1.0;
    vec2 off = place - lamp.xy;
    result = min(vec4(1.0), color * core * open * lit * (1.0 + lamp.z * exp(-dot(off, off) / 60000.0)));
    return;
  }
  if (kind == 2 && (along < span.x || along > span.y)) discard;
  float age = kind == 1 ? ageInWave() : min((pulse.x - along) * pulse.z / pulse.y, pulse.w);
  if (age <= 0.0 || age >= ${coolTime}.0) discard;
  float glow = away / weight;
  float power = 0.85 * core + 0.2 * exp(-glow * glow * 0.42) + 0.05 * exp(-glow * glow * 0.09);
  vec4 heat = texture(cooling, vec2(age / ${coolTime}.0, 0.5));
  result = vec4(heat.rgb * heat.a, heat.a) * power * open * mix(step(0.001, calm), calm, quiet);
}`;

const quadVertex = `${head}
layout(location=0) in vec2 at;
layout(location=1) in vec3 more; // place in the quad, strength
uniform vec2 shift, screen;
uniform float zoom;
out vec3 what;
out vec2 place;
void main() {
  what = more;
  place = at;
  gl_Position = vec4((at + shift) * zoom / screen * vec2(1, -1), 0, 1);
}`;

const sparkFragment = `${head}
in vec3 what;
in vec2 place;
uniform int kind; // 0 a spark, 1 the dark
uniform vec2 origin, dark;
uniform vec3 ground;
out vec4 result;
void main() {
  if (kind == 1) {
    float a = clamp((distance(place, origin) - dark.x) / max(1.0, dark.y - dark.x), 0.0, 1.0);
    result = vec4(ground * a, a);
    return;
  }
  float r = length(what.xy);
  if (r > 1.0) discard;
  float fade = 1.0 - r;
  float a = smoothstep(0.17, 0.09, r) + 0.62 * exp(-r * r * 26.0) + 0.2 * fade * fade * fade;
  vec3 tint = mix(vec3(0.27, 0.8, 1.0), vec3(1.0), smoothstep(0.24, 0.08, r));
  result = vec4(tint, 1.0) * a * what.z;
}`;

export function createScene(canvas: HTMLCanvasElement, background: [number, number, number]) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: true, premultipliedAlpha: true })!;
  if (!gl) return undefined;

  function program(vertex: string, fragment: string) {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program) ?? "shader");
    const places = new Map<string, WebGLUniformLocation | null>();
    return {
      use: () => gl.useProgram(program),
      at(name: string) {
        if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
        return places.get(name)!;
      },
    };
  }
  const lines = program(lineVertex, lineFragment);
  const quads = program(quadVertex, sparkFragment);

  const strip = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  strip.canvas.width = 1050;
  strip.canvas.height = 1;
  // One color at a time: on a canvas, a faint color would lose its hue.
  const colors = new Uint8Array(1050 * 4);
  const parse = (hex: string) => [1, 3, 5, 7].map((i) => parseInt(hex.slice(i, i + 2) || "ff", 16));
  for (let x = 0; x < 1050; x++) {
    const age = ((x + 0.5) / 1050) * coolTime;
    const i = Math.max(1, cooling.findIndex(([at]) => at >= age));
    const [[from, a], [to, b]] = [cooling[i - 1], cooling[i]];
    const [p, q] = [parse(a), parse(b)];
    colors.set(p.map((value, n) => value + ((q[n] - value) * (age - from)) / (to - from)), x * 4);
  }
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1050, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, colors);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const stampArray = gl.createVertexArray();
  const stampBuffer = gl.createBuffer();
  gl.bindVertexArray(stampArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, stampBuffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 20, 8);
  gl.enable(gl.BLEND);

  let [width, height, density] = [1, 1, 1];
  let pose: Pose = { x: 0, y: 0, zoom: 1 };
  let weight = 3;
  let sparks: number[] = [];

  const shiftOf = ({ x, y }: Point) => [x - width / 2 - pose.x, y - height / 2 - pose.y] as const;
  const quad = (x: number, y: number, size: number, strength: number, tall = size) =>
    [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].flatMap(([u, v]) => [x + u * size, y + v * tall, u, v, strength]);
  function stamp(data: number[]) {
    gl.bindVertexArray(stampArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, stampBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, data.length / 5);
  }
  function setLines(offset: Point, kind: number, strength: number, reach: number) {
    lines.use();
    gl.uniform2f(lines.at("shift"), ...shiftOf(offset));
    gl.uniform1i(lines.at("kind"), kind);
    gl.uniform1f(lines.at("strength"), strength);
    gl.uniform1f(lines.at("reach"), reach);
  }
  const light = () => gl.blendEquation(gl.FUNC_ADD);
  const setWave = (wave: Wave, elapsed: number) => {
    gl.uniform2f(lines.at("origin"), wave.origin.x, wave.origin.y);
    gl.uniform3f(lines.at("wave"), elapsed, wave.whole, wave.spread);
  };

  return {
    resize(nextWidth: number, nextHeight: number, nextDensity: number) {
      [width, height, density] = [nextWidth, nextHeight, nextDensity];
      canvas.width = Math.round(width * density);
      canvas.height = Math.round(height * density);
      gl.viewport(0, 0, canvas.width, canvas.height);
    },

    /** Sends traces to the graphics card. `times` replaces the distance along a trace, for light that changes speed. */
    mesh(traces: Trace[], shade: Cell["shade"], calm: Cell["calm"], pitch: number, times?: (length: number) => number): Mesh {
      const data: number[] = [];
      const indices: number[] = [];
      const ranges: [number, number][] = [];
      const radius = pitch * 0.5;
      const ring = ({ x, y }: Point) => Array.from({ length: 25 }, (_, i) => ({ x: x + radius * Math.cos((i / 12) * Math.PI), y: y + radius * Math.sin((i / 12) * Math.PI) }));
      const line = (points: Point[], { delay, gap, pads, rise }: Trace, start: number, flat?: number, holes: Point[] = []) => {
        // The lanes of the headings stand out a little, so that their pads can be seen.
        // Short pieces, so that colors can change along the way.
        const longest = gap || times ? 14 : rise ? 24 : 40;
        const path = points.flatMap((p, i) => {
          if (!i) return [p];
          const from = points[i - 1];
          const count = Math.max(1, Math.ceil(Math.hypot(p.x - from.x, p.y - from.y) / longest));
          return Array.from({ length: count }, (_, n) => ({ x: from.x + ((p.x - from.x) * (n + 1)) / count, y: from.y + ((p.y - from.y) * (n + 1)) / count }));
        }).filter((p, i, all) => !i || Math.hypot(p.x - all[i - 1].x, p.y - all[i - 1].y) > 0.01);
        const closed = flat !== undefined;
        const last = path.length - 1;
        const direction = (i: number) => {
          const [a, b] = [path[i], path[i + 1]];
          const run = Math.hypot(b.x - a.x, b.y - a.y);
          return { x: (b.x - a.x) / run, y: (b.y - a.y) / run };
        };
        let length = start;
        path.forEach((p, i) => {
          if (i) length += Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y);
          const before = direction(i ? i - 1 : closed ? last - 1 : 0);
          const after = direction(i < last ? i : closed ? 0 : last - 1);
          const sum = Math.hypot(before.x + after.x, before.y + after.y) || 1;
          const normal = { x: -(before.y + after.y) / sum, y: (before.x + after.x) / sum };
          const stretch = 1 / Math.max(0.5, normal.x * -before.y + normal.y * before.x);
          const [r, g, b, a] = shade(p);
          const hidden = within(p, gap) || holes.some((pad) => Math.hypot(p.x - pad.x, p.y - pad.y) < radius + 0.1);
          const shown = risen(flat ?? length, rise);
          const alpha = hidden ? 0 : a * shown * (pads ? 2.2 : 1);
          const still = calm(p);
          const at = times ? times(flat ?? length) : (flat ?? length);
          for (const side of [-1, 1]) {
            data.push(p.x, p.y, normal.x * stretch, normal.y * stretch, (r / 255) * alpha, (g / 255) * alpha, (b / 255) * alpha, alpha, at, side, hidden || !still ? 0 : Math.max(0.002, still * shown), closed ? delay + 10 : delay);
          }
          if (i) {
            const n = data.length / 12;
            indices.push(n - 4, n - 3, n - 2, n - 3, n - 1, n - 2);
          }
        });
        return length;
      };
      for (const trace of traces) {
        const first = indices.length;
        const { via, gap, pads } = trace;
        const holes = pads && gap ? [{ x: gap.left, y: gap.y }, { x: gap.right, y: gap.y }] : [];
        // Stop at the edges of the pads.
        const points = trace.points.flatMap((p, i, all) => {
          if (!holes.some((pad) => Math.hypot(p.x - pad.x, p.y - pad.y) < 0.01)) return [p];
          const beside = (other?: Point) => (other ? [radius, radius + 0.6].map((far) => {
            const share = far / Math.hypot(other.x - p.x, other.y - p.y);
            return { x: p.x + (other.x - p.x) * share, y: p.y + (other.y - p.y) * share };
          }) : []);
          return [...beside(all[i - 1]).reverse(), ...beside(all[i + 1])];
        });
        const end = points[points.length - 1];
        const from = points[points.length - 2];
        const run = Math.hypot(end.x - from.x, end.y - from.y);
        // Stop at the ring, leaving the drill hole dark.
        const inset = via ? Math.min(0.99, radius / run) : 0;
        const length = line([...points.slice(0, -1), { x: end.x + (from.x - end.x) * inset, y: end.y + (from.y - end.y) * inset }], trace, 0, undefined, holes);
        if (via) line(ring(end), { ...trace, gap: undefined }, 0, length);
        for (const pad of holes) line(ring(pad), { ...trace, gap: undefined }, 0, lengthOf(trace.points.slice(0, trace.points.findIndex((p) => Math.hypot(p.x - pad.x, p.y - pad.y) < 0.01) + 1)));
        ranges.push([first, indices.length - first]);
      }
      const array = gl.createVertexArray()!;
      gl.bindVertexArray(array);
      const buffers = [gl.createBuffer()!, gl.createBuffer()!];
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1]);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(indices), gl.STATIC_DRAW);
      for (const [i, size, offset] of [[0, 2, 0], [1, 2, 8], [2, 4, 16], [3, 4, 32]]) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, 48, offset);
      }
      return { traces, array, buffers, ranges, count: indices.length };
    },

    drop({ array, buffers }: Mesh) {
      gl.deleteVertexArray(array);
      for (const buffer of buffers) gl.deleteBuffer(buffer);
    },

    /** Starts a frame. `pane` is where an open page covers the board, as far as `hush` says. */
    begin(next: Pose, nextWeight: number, pane: number[], hush: number) {
      pose = next;
      weight = nextWeight;
      sparks = [];
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      for (const program of [lines, quads]) {
        program.use();
        gl.uniform2f(program.at("screen"), width / 2, height / 2);
        gl.uniform1f(program.at("zoom"), pose.zoom);
      }
      lines.use();
      gl.uniform1f(lines.at("weight"), weight);
      gl.uniform1f(lines.at("sharp"), pose.zoom * density);
      gl.uniform4f(lines.at("pane"), pane[0], pane[1], pane[2], pane[3]);
      gl.uniform1f(lines.at("hush"), hush);
      gl.uniform1f(lines.at("quiet"), 1);
    },

    /** The traces themselves, `dim` ahead of a wave that hasn't got there. A `lamp` lights up what is around it. */
    rest(mesh: Mesh, offset: Point, strength: number, lamp?: Point, dim = 1, wave?: Wave, elapsed = 0) {
      if (strength <= 0) return;
      setLines(offset, 0, strength, weight * 0.5 + 1);
      gl.uniform1f(lines.at("dim"), dim);
      gl.uniform3f(lines.at("lamp"), lamp?.x ?? 0, lamp?.y ?? 0, lamp ? 3.2 : 0);
      if (wave) setWave(wave, elapsed);
      // Traces that touch don't add up.
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(mesh.array);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
      light();
    },

    /** Darkness beyond the front, for a board that hasn't been on yet. */
    cover(wave: Wave, elapsed: number) {
      quads.use();
      gl.uniform1i(quads.at("kind"), 1);
      gl.uniform2f(quads.at("shift"), ...shiftOf({ x: 0, y: 0 }));
      gl.uniform2f(quads.at("origin"), wave.origin.x, wave.origin.y);
      gl.uniform2f(quads.at("dark"), ...wave.dark(elapsed));
      gl.uniform3f(quads.at("ground"), ...background);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      stamp(quad(width / 2, height / 2, width, 1, height));
    },

    wave(mesh: Mesh, offset: Point, wave: Wave, elapsed: number, strength: number, quiet = 1) {
      setLines(offset, 1, strength, weight * 4.5);
      gl.uniform1f(lines.at("quiet"), quiet);
      setWave(wave, elapsed);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(mesh.array);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
      gl.uniform1f(lines.at("quiet"), 1);
    },

    /** Light in one trace, up to `head`. It cools behind it, but gets no older than `oldest`. With `quiet` at 0 it shows at full strength behind text. */
    pulse(mesh: Mesh, trace: number, offset: Point, head: number, speed: number, strength: number, { oldest = coolTime, direction = 1, quiet = 1, span = [-1e6, 1e6] } = {}) {
      const [first, count] = mesh.ranges[trace];
      setLines(offset, 2, strength, weight * 4.5);
      gl.uniform4f(lines.at("pulse"), head, speed, direction, oldest);
      gl.uniform1f(lines.at("quiet"), quiet);
      gl.uniform2f(lines.at("span"), span[0], span[1]);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(mesh.array);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
      gl.uniform1f(lines.at("quiet"), 1);
    },

    spark({ x, y }: Point, offset: Point, size: number, strength: number) {
      if (strength > 0.004) sparks.push(...quad(x + offset.x, y + offset.y, size, strength));
    },

    end() {
      if (!sparks.length) return;
      quads.use();
      gl.uniform1i(quads.at("kind"), 0);
      gl.uniform2f(quads.at("shift"), ...shiftOf({ x: 0, y: 0 }));
      gl.blendFunc(gl.ONE, gl.ONE);
      stamp(sparks);
    },
  };
}

export type Scene = NonNullable<ReturnType<typeof createScene>>;

/** Position on a trace at a distance along it. */
export function pointAt(points: Point[], distance: number): Point | undefined {
  let left = distance;
  if (left < 0) return;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const run = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= run) return { x: a.x + ((b.x - a.x) * left) / run, y: a.y + ((b.y - a.y) * left) / run };
    left -= run;
  }
}

/** Position where a trace leaves a circle. */
export function pointOnCircle(points: Point[], o: Point, radius: number): Point | undefined {
  const i = points.findIndex((p) => Math.hypot(p.x - o.x, p.y - o.y) >= radius);
  if (i < 1) return;
  const [a, b] = [points[i - 1], points[i]];
  const [x, y] = [a.x - o.x, a.y - o.y];
  const run = lengthOf([a, b]);
  const [dx, dy] = [(b.x - a.x) / run, (b.y - a.y) / run];
  const toward = x * dx + y * dy;
  const step = Math.sqrt(toward ** 2 - x ** 2 - y ** 2 + radius ** 2) - toward;
  return { x: a.x + dx * step, y: a.y + dy * step };
}
