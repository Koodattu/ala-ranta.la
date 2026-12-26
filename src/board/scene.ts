// Draws the traces and the light in them on the graphics card. The traces are
// sent there once, so moving over the board costs next to nothing.
import { lengthOf, within, type Box, type Cell, type Point, type Trace } from "./routes";

/** `x` and `y` are how far the camera is from the top left of the board that it started from. */
export type Pose = Point;
export type Mesh = { traces: Trace[]; array: WebGLVertexArrayObject; buffers: WebGLBuffer[]; ranges: [number, number][]; /** What of it is drawn at rest. */ parts: [number, number][] };

export type Color = [number, number, number];
/** What electricity looks like on a board: when it is fresh, and as it cools down. And the board itself. */
export type Tone = { spark: Color; ember: Color; wire: Color; ground: Color };
/** A box with round corners, turned a `way`. With some `soft` it fades out over that far. */
export type Shape = { at: Point; way: Point; size: [number, number]; round: number; color: Color; opacity: number; soft: number };
export type Fill = { array: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number };
/** How the traces are drawn: how much wider than usual, and how sharp. As a `moat` it is the bare board next to them. */
export type Look = { wide?: number; sharp?: number; moat?: Color; /** Takes away what is there instead. */ cut?: boolean };

// Light cools behind its front, at the same rate everywhere. Stops are ages in milliseconds,
// how far it is from the spark to the ember, how dark it is by then, and how much of it shows.
const cooling: [number, number, number, number][] = [
  [0, -0.8, 1, 0], [16, -0.8, 1, 1], [80, 0, 1, 1], [260, 0.72, 1, 0.8], [700, 1, 1, 0.5],
  [1300, 1, 0.9, 0.33], [2400, 1, 0.8, 0.16], [4200, 1, 0.65, 0],
];
export const blend = (a: Color, b: Color, share: number) => a.map((value, i) => value + (b[i] - value) * share) as Color;
/** The color around a spark. */
export const glowOf = ({ spark, ember }: Tone) => blend(spark, ember, 0.45);
export const coolTime = 4200;
/** How wide a trace is, in the distance between two. */
export const lineWeight = 0.47;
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
uniform float reach, weight;
out vec2 place;
out vec4 color;
out float along, side, calm, far;
flat out float delay;
void main() {
  // Rings are too tight for a wide glow. In between is what goes behind another line.
  bool ring = more.w > 9.0;
  far = float(more.w > 4.5 && !ring);
  side = more.y * (ring ? min(reach, weight * 0.5 + 1.0) : reach);
  place = at + normal * side;
  along = more.x;
  calm = more.z;
  delay = mod(more.w, 5.0);
  color = shade;
  gl_Position = vec4((place + shift) / screen * vec2(1, -1), 0, 1);
}`;

const lineFragment = `${head}
in vec2 place;
in vec4 color;
in float along, side, calm, far;
flat in float delay;
uniform sampler2D cooling;
uniform vec4 tint; // rows of the tones, and from where to where along a trace one becomes the other
uniform int kind; // 0 at rest, 1 a wave, 2 a pulse, 3 the shadow below it, 4 where there is none
uniform float weight, sharp, strength, quiet, under;
uniform vec2 origin;
uniform vec3 wave; // elapsed, whole, spread
uniform vec4 pulse; // head, speed, direction, oldest
uniform vec2 span; // where a pulse shows
uniform float dim, evenly;
uniform vec3 lamp, moat;
out vec4 result;

float ageInWave() {
  float share = (distance(place, origin) + wave.z * delay / 4.0) / wave.y;
  float t = share < 1.0 ? (1.6 - sqrt(2.56 - 2.4 * share)) / 1.2 : 1.0 + (share - 1.0) / 0.4;
  return wave.x - t * ${travel}.0;
}

void main() {
  float open = strength;
  float away = abs(side);
  float core = clamp((weight * 0.5 - away) * sharp + 0.5, 0.0, 1.0);
  if (kind >= 3) {
    // What is on the other side has no shadow on this one, and there is none on it.
    result = vec4(moat, 1.0) * core * open * min(1.0, color.a * 5.0) * (kind == 3 ? 1.0 - far : 1.0 + far);
    return;
  }
  if (kind == 0) {
    float lit = dim < 1.0 ? mix(dim, 1.0, smoothstep(-60.0, 260.0, ageInWave())) : 1.0;
    lit = mix(1.0, lit, max(calm, evenly));
    vec2 off = place - lamp.xy;
    result = min(vec4(1.0), color * core * open * lit * (1.0 + lamp.z * exp(-dot(off, off) / 60000.0)));
    return;
  }
  float age = kind == 1 ? ageInWave() : min((pulse.x - along) * pulse.z / pulse.y, pulse.w);
  if (age <= 0.0 || age >= ${coolTime}.0) discard;
  if (kind == 2) open *= step(span.x, along) * clamp((span.y - along) / 10.0, 0.0, 1.0);
  float glow = away / weight;
  float power = 0.85 * core + 0.2 * exp(-glow * glow * 0.42) + 0.05 * exp(-glow * glow * 0.09);
  float cold = age / ${coolTime}.0;
  vec4 heat = mix(texture(cooling, vec2(cold, tint.x)), texture(cooling, vec2(cold, tint.y)), smoothstep(tint.z, tint.w, along));
  result = vec4(heat.rgb * heat.a, heat.a) * power * open * mix(step(0.001, calm), calm, quiet);
  // Light covers what is under it instead of adding to it, so the trace itself comes along.
  if (kind == 1) result += color * core * under;
  else result += color * core * step(span.x, along) * step(along, span.y);
}`;

const quadVertex = `${head}
layout(location=0) in vec2 at;
layout(location=1) in vec3 more; // place in the quad, strength
layout(location=2) in vec3 color;
uniform vec2 shift, screen;
out vec3 what, glow;
out vec2 place;
void main() {
  what = more;
  glow = color;
  place = at;
  gl_Position = vec4((at + shift) / screen * vec2(1, -1), 0, 1);
}`;

const sparkFragment = `${head}
in vec3 what, glow;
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
  vec3 tint = mix(glow, vec3(1.0), smoothstep(0.24, 0.08, r) * smoothstep(0.1, 0.7, what.z));
  result = vec4(tint, 1.0) * a * what.z;
}`;

const shapeVertex = `${head}
layout(location=0) in vec2 at;
layout(location=1) in vec4 more; // place in the box, half its size
layout(location=2) in vec2 edge; // round, soft
layout(location=3) in vec4 color;
uniform vec2 shift, screen;
out vec4 what, paint;
out vec2 rim;
void main() {
  what = more;
  rim = edge;
  paint = color;
  gl_Position = vec4((at + shift) / screen * vec2(1, -1), 0, 1);
}`;

const shapeFragment = `${head}
in vec4 what, paint;
in vec2 rim;
uniform float sharp, strength;
out vec4 result;
void main() {
  float round = min(rim.x, min(what.z, what.w));
  vec2 q = abs(what.xy) - what.zw + round;
  float away = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - round;
  float inside = rim.y > 0.0 ? smoothstep(rim.y, -rim.y, away) : clamp(0.5 - away * sharp, 0.0, 1.0);
  result = vec4(paint.rgb, 1.0) * paint.a * inside * strength;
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
  const boxes = program(shapeVertex, shapeFragment);

  // A row of colors for each tone.
  const shades = 1050;
  const most = 16;
  const tones: Tone[] = [];
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, shades, most, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  /** The row of a tone in there. */
  function rowOf(tone: Tone) {
    let row = tones.indexOf(tone);
    if (row < 0) {
      row = tones.push(tone) - 1;
      const colors = new Uint8Array(shades * 4);
      for (let x = 0; x < shades; x++) {
        const age = ((x + 0.5) / shades) * coolTime;
        const i = Math.max(1, cooling.findIndex(([at]) => at >= age));
        const [p, q] = [cooling[i - 1], cooling[i]];
        const [, toward, dark, shown] = p.map((value, n) => value + ((q[n] - value) * (age - p[0])) / (q[0] - p[0]));
        const color = toward < 0 ? blend(tone.spark, [255, 255, 255], -toward) : blend(tone.spark, tone.ember, toward);
        colors.set([...color.map((value) => value * dark), shown * 255], x * 4);
      }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, shades, 1, gl.RGBA, gl.UNSIGNED_BYTE, colors);
    }
    return (row + 0.5) / most;
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const stampArray = gl.createVertexArray();
  const stampBuffer = gl.createBuffer();
  gl.bindVertexArray(stampArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, stampBuffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 8);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 32, 20);
  gl.enable(gl.BLEND);

  let [width, height, density, margin] = [1, 1, 1, 0];
  let pose: Pose = { x: 0, y: 0 };
  let weight = 3;
  let sparks: number[] = [];
  let glow: Color = [255, 255, 255];
  let base: Tone;

  const shiftOf = ({ x, y }: Point) => [x - width / 2 - pose.x, y - height / 2 - pose.y] as const;
  const quad = (x: number, y: number, size: number, strength: number, tall = size, color = glow) =>
    [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].flatMap(([u, v]) => [x + u * size, y + v * tall, u, v, strength, color[0] / 255, color[1] / 255, color[2] / 255]);
  function stamp(data: number[]) {
    gl.bindVertexArray(stampArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, stampBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, data.length / 8);
  }
  function setLines(offset: Point, kind: number, strength: number, reach: number) {
    lines.use();
    gl.uniform2f(lines.at("shift"), ...shiftOf(offset));
    gl.uniform1i(lines.at("kind"), kind);
    gl.uniform1f(lines.at("strength"), strength);
    gl.uniform1f(lines.at("reach"), reach);
  }
  function setTint(from: Tone, to: Tone, [start, end]: readonly number[]) {
    gl.uniform4f(lines.at("tint"), rowOf(from), rowOf(to), start, end);
  }
  const light = () => gl.blendEquation(gl.FUNC_ADD);
  /** What overlaps doesn't add up. */
  const even = () => {
    gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE);
  };
  const drawAll = ({ array, parts }: Mesh) => {
    gl.bindVertexArray(array);
    for (const [first, count] of parts) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
  };
  const setWave = (wave: Wave, elapsed: number) => {
    gl.uniform2f(lines.at("origin"), wave.origin.x, wave.origin.y);
    gl.uniform3f(lines.at("wave"), elapsed, wave.whole, wave.spread);
  };

  return {
    /** The canvas is taller than the screen by the `margin` above and below. */
    resize(nextWidth: number, nextHeight: number, nextDensity: number, nextMargin: number) {
      [width, height, density, margin] = [nextWidth, nextHeight, nextDensity, nextMargin];
      canvas.width = Math.round(width * density);
      canvas.height = Math.round((height + margin * 2) * density);
      gl.viewport(0, 0, canvas.width, canvas.height);
    },

    /** Sends traces to the graphics card. `times` replaces the distance along a trace, for light that changes speed. */
    mesh(traces: Trace[], shade: Cell["shade"], calm: Cell["calm"], pitch: number, times?: (length: number) => number): Mesh {
      const data: number[] = [];
      const indices: number[] = [];
      const ranges: [number, number][] = [];
      const radius = pitch * 0.5;
      // Lines meet a ring at its outer edge: on top of each other they would shine twice as bright.
      const rim = radius + (pitch * lineWeight) / 2 - 0.4;
      const ring = ({ x, y }: Point) => Array.from({ length: 25 }, (_, i) => ({ x: x + radius * Math.cos((i / 12) * Math.PI), y: y + radius * Math.sin((i / 12) * Math.PI) }));
      // This much of a line is on the other side of the board where it passes behind another one.
      const passage = pitch * 1.35;
      const half = (pitch * lineWeight) / 2;
      const line = (points: Point[], { delay, gap, loose, under }: Trace, start: number, flat?: number, holes: Point[] = []) => {
        // Short pieces, so that colors can change along the way.
        const longest = gap || times ? 14 : 40;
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
          const hidden = within(p, gap);
          const inRing = holes.some((pad) => Math.hypot(p.x - pad.x, p.y - pad.y) < rim);
          const [covered, behind, near] = [half, passage, passage + 3].map((far) => under?.some((spot) => Math.hypot(p.x - spot.x, p.y - spot.y) < far));
          const alpha = hidden || inRing || covered ? 0 : behind ? a * 0.55 : loose ? a * 0.55 : a;
          const still = calm(p) * (behind ? 0.5 : 1);
          const at = times ? times(flat ?? length) : (flat ?? length);
          for (const side of [-1, 1]) {
            data.push(p.x, p.y, normal.x * stretch, normal.y * stretch, (r / 255) * alpha, (g / 255) * alpha, (b / 255) * alpha, alpha, at, side, hidden || inRing || covered || !still ? 0 : Math.max(0.002, still), closed ? delay + 10 : near ? delay + 5 : delay);
          }
          if (i) {
            const n = data.length / 12;
            indices.push(n - 4, n - 3, n - 2, n - 3, n - 1, n - 2);
          }
        });
        return length;
      };
      const isAt = (p: Point, pad: Point) => Math.hypot(p.x - pad.x, p.y - pad.y) < 0.01;
      const rings = traces.map(({ points, via, gap, pads, open, starts }) => [
        ...(starts ? [points[0]] : []),
        // An open one has a ring only on the side that it goes on from.
        ...(pads && gap ? [gap.left, gap.right].map((x) => ({ x, y: gap.y })).filter((pad) => !open || points.some((p) => isAt(p, pad))) : via ? points.slice(-1) : []),
      ]);
      const all = rings.flat();
      for (const [i, trace] of traces.entries()) {
        const first = indices.length;
        // One trace can start at the ring of another.
        const holes = all.filter((pad) => trace.points.some((p) => isAt(p, pad)));
        const points = trace.points.flatMap((p, n, path) => {
          const cuts = holes.some((pad) => isAt(p, pad)) ? [rim - 0.35, rim + 0.35] : trace.under?.some((spot) => isAt(p, spot)) ? [half - 0.1, half + 0.1, passage - 2, passage + 2, passage + 4] : undefined;
          if (!cuts) return [p];
          const beside = (other?: Point) => (other ? cuts.map((far) => {
            const share = Math.min(0.99, far / Math.hypot(other.x - p.x, other.y - p.y));
            return { x: p.x + (other.x - p.x) * share, y: p.y + (other.y - p.y) * share };
          }) : []);
          return [...beside(path[n - 1]).reverse(), ...beside(path[n + 1])];
        });
        line(points, trace, 0, undefined, holes);
        for (const pad of rings[i]) line(ring(pad), { ...trace, gap: undefined, under: undefined }, 0, lengthOf(trace.points.slice(0, trace.points.findIndex((p) => isAt(p, pad)) + 1)));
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
      return { traces, array, buffers, ranges, parts: [[0, indices.length]] };
    },

    drop({ array, buffers }: Mesh) {
      gl.deleteVertexArray(array);
      for (const buffer of buffers) gl.deleteBuffer(buffer);
    },
    dropShapes({ array, buffer }: Fill) {
      gl.deleteVertexArray(array);
      gl.deleteBuffer(buffer);
    },

    /** Starts a frame. Light is in this `tone` unless something else is asked for. */
    begin(next: Pose, nextWeight: number, tone: Tone) {
      pose = next;
      weight = nextWeight;
      base = tone;
      glow = glowOf(tone);
      sparks = [];
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      for (const program of [lines, quads, boxes]) {
        program.use();
        gl.uniform2f(program.at("screen"), width / 2, height / 2 + margin);
      }
      lines.use();
      gl.uniform1f(lines.at("weight"), weight);
      gl.uniform1f(lines.at("sharp"), density);
      gl.uniform1f(lines.at("quiet"), 1);
    },

    /** Only what is inside a part of the map is drawn from here on, or everything again. */
    frame(box?: Box) {
      if (!box) return gl.disable(gl.SCISSOR_TEST);
      const [left, bottom] = [Math.round((box.left - pose.x) * density), Math.round((height + margin - box.bottom + pose.y) * density)];
      const [right, top] = [Math.round((box.right - pose.x) * density), Math.round((height + margin - box.top + pose.y) * density)];
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(left, bottom, Math.max(0, right - left), Math.max(0, top - bottom));
    },

    /** The traces themselves, `dim` ahead of a wave that hasn't got there. Not `evenly`, that is by how calm it is where. A `lamp` lights up what is around it. */
    rest(mesh: Mesh, offset: Point, strength: number, lamp?: Point, dim = 1, wave?: Wave, elapsed = 0, evenly = true, { wide = 1, sharp = 1, moat, cut }: Look = {}) {
      if (strength <= 0) return;
      const across = weight * wide;
      setLines(offset, cut ? 4 : moat ? 3 : 0, strength, across * 0.5 + 1 / sharp);
      gl.uniform1f(lines.at("weight"), across);
      gl.uniform1f(lines.at("sharp"), density * sharp);
      if (moat) gl.uniform3f(lines.at("moat"), ...(moat.map((value) => value / 255) as Color));
      gl.uniform1f(lines.at("dim"), dim);
      gl.uniform1f(lines.at("evenly"), Number(evenly));
      gl.uniform3f(lines.at("lamp"), lamp?.x ?? 0, lamp?.y ?? 0, lamp ? 3.2 : 0);
      if (wave) setWave(wave, elapsed);
      if (cut) gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      else even();
      drawAll(mesh);
      light();
      gl.uniform1f(lines.at("weight"), weight);
      gl.uniform1f(lines.at("sharp"), density);
    },

    shapes(all: Shape[]): Fill {
      const data = all.flatMap(({ at, way, size, round, color, opacity, soft }) => {
        const [across, along] = size.map((value) => value / 2);
        return [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => {
          const [u, v] = [a * (across + soft + 1), b * (along + soft + 1)];
          return [at.x + way.x * u - way.y * v, at.y + way.y * u + way.x * v, u, v, across, along, round, soft, ...color.map((value) => value / 255), opacity];
        });
      });
      const array = gl.createVertexArray()!;
      gl.bindVertexArray(array);
      const buffer = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      for (const [i, size, offset] of [[0, 2, 0], [1, 4, 8], [2, 2, 24], [3, 4, 32]]) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, 48, offset);
      }
      return { array, buffer, count: all.length * 6 };
    },
    /** What lies on top of the traces. */
    fill({ array, count }: Fill, offset: Point, strength = 1) {
      if (!count) return;
      boxes.use();
      gl.uniform2f(boxes.at("shift"), ...shiftOf(offset));
      gl.uniform1f(boxes.at("sharp"), density);
      gl.uniform1f(boxes.at("strength"), strength);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(array);
      gl.drawArrays(gl.TRIANGLES, 0, count);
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
      stamp(quad(width / 2, height / 2, width, 1, height + margin));
    },

    wave(mesh: Mesh, offset: Point, wave: Wave, elapsed: number, strength: number, quiet = 1, stack = false) {
      setLines(offset, 1, strength, weight * 4.5);
      setTint(base, base, [0, 1]);
      gl.uniform1f(lines.at("under"), stack ? 0 : 1);
      gl.uniform1f(lines.at("quiet"), quiet);
      setWave(wave, elapsed);
      if (stack) gl.blendFunc(gl.ONE, gl.ONE);
      else even();
      drawAll(mesh);
      light();
      gl.uniform1f(lines.at("quiet"), 1);
    },

    /** Light in one trace, up to `head`. It cools behind it, but gets no older than `oldest`. With `quiet` at 0 it shows at full strength behind text. Only what is in the `span` shows. On the way from `first` to `then` it changes its tone. */
    pulse(mesh: Mesh, trace: number, offset: Point, head: number, speed: number, strength: number, { oldest = coolTime, direction = 1, quiet = 1, span = [-1e6, 1e6], tint }: { oldest?: number; direction?: number; quiet?: number; span?: number[]; tint?: [Tone, Tone, number[]] } = {}) {
      const [first, count] = mesh.ranges[trace];
      setLines(offset, 2, strength, weight * 4.5);
      gl.uniform4f(lines.at("pulse"), head, speed, direction, oldest);
      gl.uniform2f(lines.at("span"), span[0], span[1]);
      setTint(...(tint ?? ([base, base, [0, 1]] as const)));
      gl.uniform1f(lines.at("quiet"), quiet);
      // In a corner, and where a trace meets a ring, the glow of one piece reaches over another.
      even();
      gl.bindVertexArray(mesh.array);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
      light();
      gl.uniform1f(lines.at("quiet"), 1);
    },

    spark({ x, y }: Point, offset: Point, size: number, strength: number, color?: Color) {
      if (strength > 0.004) sparks.push(...quad(x + offset.x, y + offset.y, size, strength, size, color));
    },

    /** Draws the sparks so far. When they `stack`, they brighten what they are on. */
    flush(stack = false) {
      if (!sparks.length) return;
      quads.use();
      gl.uniform1i(quads.at("kind"), 0);
      gl.uniform2f(quads.at("shift"), ...shiftOf({ x: 0, y: 0 }));
      if (stack) gl.blendFunc(gl.ONE, gl.ONE);
      else even();
      stamp(sparks);
      light();
      sparks = [];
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
