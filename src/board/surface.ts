// What makes a board look like one, besides its lines: those that go through a via and on along the
// other side, and a few small parts that sit on the lines. None of it can be pointed at, so it stays quiet.
import { lengthOf, noise, type Box, type Point, type Trace } from "./routes";
import type { Color, Shape, Tone } from "./scene";

/** A line on the other side, and the one on this side that goes on there. */
export type Behind = Trace & { from: Trace };

const turnBy = ({ x, y }: Point, eighths: number): Point => {
  const [cos, sin] = [Math.cos((eighths * Math.PI) / 4), Math.sin((eighths * Math.PI) / 4)];
  return { x: x * cos - y * sin, y: x * sin + y * cos };
};
const wayOf = (a: Point, b: Point): Point => {
  const run = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / run, y: (b.y - a.y) / run };
};
const onward = ({ x, y }: Point, way: Point, by: number): Point => ({ x: x + way.x * by, y: y + way.y * by });

function toLine({ x, y }: Point, a: Point, b: Point) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const share = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a.x - dx * share, y - a.y - dy * share);
}
/** The least distance between two stretches, 0 when they cross. */
function between(a: Point, b: Point, c: Point, d: Point) {
  const turn = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) return 0;
  return Math.min(toLine(a, c, d), toLine(b, c, d), toLine(c, a, b), toLine(d, a, b));
}
const keepsOff = (points: Point[], others: Point[][], least: number) =>
  others.every((other) => points.every((b, i) => !i || other.every((d, n) => !n || between(points[i - 1], b, other[n - 1], d) >= least)));

/** From the via that a line ends in on to an edge. They never cross each other there either. */
export function behind(traces: Trace[], width: number, height: number, pitch: number): Behind[] {
  const found: Behind[] = [];
  const isIn = ({ x, y }: Point) => x > 20 && y > 20 && x < width - 20 && y < height - 20;
  for (const from of traces) {
    const { points, via, pads, bundle } = from;
    const end = points[points.length - 1];
    if (!via || pads || !isIn(end)) continue;
    const ahead = wayOf(points[points.length - 2], end);
    for (let tries = 0; tries < 7; tries++) {
      // Next to each other they turn the same way.
      const random = (n: number) => noise(bundle * 31 + tries * 7 + n);
      const way = turnBy(ahead, [0, 1, -1, 2, -2][Math.floor(random(0) * 5)]);
      const bend = onward(end, way, (5 + random(1) * 24) * pitch);
      const path = [end, bend, onward(bend, turnBy(way, random(2) < 0.5 ? 1 : -1), width + height)];
      if (!keepsOff(path, found.map(({ points }) => points), pitch * 1.5)) continue;
      found.push({ points: path, via: false, bundle, delay: from.delay, from });
      break;
    }
  }
  return found;
}

export type Part = { at: Point; way: Point; kind: "resistor" | "capacitor" | "coil"; /** Along the line, and across it. */ size: [number, number] };

/** Small parts on straight stretches of the lines that lead to nothing, where there is room around them. On lines side by side they stand in a row. */
export function partsOn(traces: Trace[], taken: Trace[], solids: Box[], width: number, height: number, pitch: number): Part[] {
  const stretches = traces.flatMap((trace) => trace.points.slice(1).map((b, i) => ({ trace, a: trace.points[i], b, way: wayOf(trace.points[i], b), run: lengthOf([trace.points[i], b]) })));
  const least = pitch * 3;
  const spots = stretches.flatMap(({ trace, a, way, run }, n) =>
    Array.from({ length: Math.max(0, Math.floor((run - least * 2) / 30) + 1) }, (_, k) => ({ trace, way, at: onward(a, way, least + k * 30), order: noise(n * 53 + k) }))).sort((a, b) => a.order - b.order);
  const lines = taken.map(({ points }) => points);
  const fits = (at: Point, way: Point, own: Trace, [long, across]: Part["size"], room: number) => {
    const far = long / 2 + 16;
    return at.x > far && at.y > far && at.x < width - far && at.y < height - far
      && !solids.some(({ left, top, right, bottom }) => at.x > left - far && at.x < right + far && at.y > top - far && at.y < bottom + far)
      && keepsOff([onward(at, way, -long / 2), onward(at, way, long / 2)], lines.filter((points) => points !== own.points), across / 2 + room);
  };
  const rows: Part[][] = [];
  const used: number[] = [];
  const most = Math.min(7, Math.round((width * height) / 1.9e5));
  for (const { trace, way, at } of spots) {
    if (rows.length >= most) break;
    if (used.filter((bundle) => bundle === trace.bundle).length > 1 || rows.some((row) => row.some((other) => Math.hypot(other.at.x - at.x, other.at.y - at.y) < 190))) continue;
    if (rows.length % 3 === 1) {
      const size: Part["size"] = [pitch * 2.7, pitch * 2.7];
      if (fits(at, way, trace, size, pitch * 0.5)) {
        rows.push([{ at, way, kind: "coil", size }]);
        used.push(trace.bundle);
        continue;
      }
    }
    // Narrower where the lines are close together.
    const size = ([[2.1, 1.12, 0.5], [1.8, 0.74, 0.3]] as const).map(([long, across, room]) => ({ size: [pitch * long, pitch * across] as Part["size"], room: pitch * room })).find(({ size, room }) => fits(at, way, trace, size, room));
    if (!size) continue;
    const kind = rows.length % 2 ? "capacitor" : "resistor";
    const row = stretches.flatMap(({ trace: other, a, way: along, run }): Part[] => {
      if (other.bundle !== trace.bundle || Math.abs(along.x * way.x + along.y * way.y) < 0.99) return [];
      const by = (at.x - a.x) * along.x + (at.y - a.y) * along.y;
      const spot = onward(a, along, by);
      return by > least && by < run - least && Math.hypot(spot.x - at.x, spot.y - at.y) < pitch * 7 && fits(spot, way, other, size.size, size.room) ? [{ at: spot, way, kind, size: size.size }] : [];
    });
    rows.push(row);
    used.push(trace.bundle);
  }
  return rows.flat();
}

const mix = (a: Color, b: Color, share: number) => a.map((value, i) => value + (b[i] - value) * share) as Color;

/** What they look like: flat, in the colors of their board. */
export function shapesOf(parts: Part[], { ground, wire }: Tone): Shape[] {
  const [body, light, metal] = [0.14, 0.32, 0.52].map((share) => mix(ground, wire, share));
  return parts.flatMap(({ at, way, kind, size: [long, across] }): Shape[] => {
    const shape = (size: [number, number], round: number, color: Color, rest: Partial<Shape> = {}): Shape => ({ at, way, size, round, color, opacity: 1, soft: 0, ...rest });
    const shadow = shape([long, across], 3, [0, 0, 0], { at: { x: at.x, y: at.y + 1.5 }, opacity: 0.28, soft: 3 });
    if (kind === "coil") return [shadow, shape([long, across], 4, body), shape([long * 0.68, long * 0.68], long, light), shape([long * 0.5, long * 0.5], long, body)];
    return [shadow, shape([long, across], 2, metal), shape([long * 0.56, across], 0.5, kind === "resistor" ? body : light)];
  });
}
