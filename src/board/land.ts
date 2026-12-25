// What is between two boards on a trip. The light has one line from the one to the other, the same
// one in both directions. What runs next to it on both boards goes along, and the rest turns away.
import type { Box, Point } from "./router";
import { noise, wire, type Side, type Trace } from "./routes";

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** Further than is ever seen on a trip. */
const away = 6000;
/** The room for the bends between two boards, in shares of the screen. */
const least = 0.24;
/** So many lines turn away on each side of the light. More than that would get in its way: the outer ones end in a via. */
const most = 6;
/** The distance between lines next to each other, in pitches. */
const step = 1.6;

/** How far apart two boards are that are below each other, when one is this far to the side. The light may also go over to another lane. */
export const gapFor = (size: number, aside: number, pitch: number) => Math.round(Math.abs(aside) + size * least + pitch * step * 4);

/** Where a board is that opens from a line over the right edge of another: to the right of that, and as much lower as the line needs to get into the top of it. */
export const besides = (width: number, height: number, line: number) => ({ x: Math.round(width * 1.1), y: Math.round(line + height * 0.17) });

/** Where a trace crosses the edge of what is seen of a board. */
type End = Point & Pick<Trace, "loose"> & { trace?: Trace };
/** All of them, from the left to the right or from the top down. */
export function ends(traces: Trace[], view: Box, move: Point): Record<Side, End[]> {
  const found: Record<Side, End[]> = { left: [], top: [], right: [], bottom: [] };
  const { left, top, right, bottom } = view;
  const isIn = ({ x, y }: Point) => x > left && x < right && y > top && y < bottom;
  for (const trace of traces) {
    const { points, loose } = trace;
    for (let i = 1; i < points.length; i++) {
      let [a, b] = [points[i - 1], points[i]].map(({ x, y }) => ({ x: x + move.x, y: y + move.y }));
      if (isIn(a) === isIn(b)) {
        // It may still come in on one side and leave on another.
        if (isIn(a) || a.x !== b.x || a.x <= left || a.x >= right || Math.min(a.y, b.y) > top || Math.max(a.y, b.y) < bottom) continue;
        found.top.push({ x: a.x, y: top, loose });
        found.bottom.push({ x: a.x, y: bottom, loose });
        continue;
      }
      if (isIn(b)) [a, b] = [b, a];
      const shares: [Side, number][] = [
        ["left", b.x <= left ? (left - a.x) / (b.x - a.x) : Infinity], ["right", b.x >= right ? (right - a.x) / (b.x - a.x) : Infinity],
        ["top", b.y <= top ? (top - a.y) / (b.y - a.y) : Infinity], ["bottom", b.y >= bottom ? (bottom - a.y) / (b.y - a.y) : Infinity],
      ];
      const [side, share] = shares.reduce((best, other) => (other[1] < best[1] ? other : best));
      found[side].push({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, loose, trace });
    }
  }
  // Lines that share the last part are one.
  for (const side of ["left", "top", "right", "bottom"] as const) {
    const at = side === "left" || side === "right" ? "y" : "x";
    found[side] = found[side].sort((p, q) => p[at] - q[at]).filter((p, i, all) => !i || p[at] - all[i - 1][at] > 1.5);
  }
  return found;
}

type Strand = Pick<Trace, "points" | "via" | "loose">;
/** One of the boards: what is seen of it, where it is, and where the light crosses its edge. */
export type Shore = { traces: Trace[]; view: Box; move: Point; light: Point };
export type Land = {
  traces: Strand[];
  /** The way of the light, from the edge of one board to that of the other. */
  way: Point[];
};

/** Those on both sides of the light, from the closest one outwards. */
const besideOf = (all: End[], light: Point, at: "x" | "y") => [
  all.filter((p) => p[at] < light[at] - 1.5).reverse(),
  all.filter((p) => p[at] > light[at] + 1.5),
];

/** What leaves a board on a side where there is nothing goes straight on. */
const onward = (found: Partial<Record<Side, End[]>>, sides: Side[]) => sides.flatMap((side) => (found[side] ?? []).map((p): Strand => {
  const by = side === "left" || side === "top" ? -away : away;
  return { points: [p, side === "left" || side === "right" ? { x: p.x + by, y: p.y } : { x: p.x, y: p.y + by }], via: false, loose: p.loose };
}));

/** From board `a` down to board `b`, which may also be to the side of it. */
export function join(a: Shore, b: Shore, pitch: number): Land {
  const [from, to] = [a, b].map(({ traces, view, move }) => ends(traces, view, move));
  const [start, stop] = [a.view.bottom, b.view.top];
  const gap = stop - start;
  const shift = b.view.left - a.view.left;

  type Line = { from: number; to: number; bend: number };
  const line = (x: number, y: number, bend: number): Line => ({ from: x, to: y, bend: clamp(bend, start + 6, Math.max(start + 6, stop - Math.abs(y - x) - 6)) });
  const pointsOf = ({ from: x, to: y, bend }: Line): Point[] => [{ x, y: start }, ...(Math.abs(y - x) > 0.5 ? [{ x, y: bend }, { x: y, y: bend + Math.abs(y - x) }] : []), { x: y, y: stop }];
  /** Where a line is at some height. */
  const at = ({ from: x, to: y, bend }: Line, height: number) => x + Math.sign(y - x) * clamp(height - bend, 0, Math.abs(y - x));

  const [above, below] = [besideOf(from.bottom, a.light, "x"), besideOf(to.top, b.light, "x")];
  /** Everything around the light, when that bends there, and how much room is missing for it. */
  const lay = (bend: number, tight: number) => {
    const light = line(a.light.x, b.light.x, bend);
    const lines: Strand[] = [{ points: pointsOf(light), via: false }];
    let lack = 0;
    for (const [n, side] of [-1, 1].entries()) {
      const [out, into] = [above[n], below[n]];
      // Side by side with the light, as long as they are about across from each other.
      let last = light;
      let paired = 0;
      for (; out[paired] && into[paired]; paired++) {
        const [{ x, loose }, { x: y, loose: other }] = [out[paired], into[paired]];
        const [before, after] = [Math.abs(x - last.from), Math.abs(y - last.to)];
        if (loose !== other || Math.abs(before - after) > gap * 0.3 || Math.abs(y - x) > gap - 12) break;
        // At 45°, as far apart around the bends as where they are closest.
        const next = line(x, y, last.bend + (Math.sign(y - x) || Math.sign(last.to - last.from)) * side * (before - Math.min(before, after) * Math.SQRT2));
        const apart = Math.min(...[last, next].flatMap(({ bend, from, to }) => [bend, bend + Math.abs(to - from)]).map((height) => (at(next, height) - at(last, height)) * side));
        if (apart < Math.min(before, after) * 0.9) break;
        lines.push({ points: pointsOf(next), via: false, loose });
        last = next;
      }
      // The others turn away side by side in the middle, those from above over those from below.
      const [others, more] = [out, into].map((all) => all.slice(paired, paired + most));
      const room = Math.min(pitch * step * tight, (gap - 40) / (others.length + more.length || 1));
      const middle = (start + stop + (others.length - more.length) * room) / 2;
      const turn = (all: End[], outer: End[], edge: number, toward: 1 | -1, reaches: (x: number) => number) => {
        let limit = middle;
        outer.forEach(({ x, loose }, i) => lines.push({ points: [{ x, y: edge }, { x, y: edge + (8 + noise(i) * 18) * toward }], via: true, loose }));
        all.forEach(({ x, loose }, i) => {
          // Before the line next to it gets there, when that goes to the same side. The outer ones turn first.
          limit = Math.min((limit - edge) * toward, reaches(x) - room * 1.5) - (i ? room : room / 2);
          const least = (outer.length ? 38 : 5) + (all.length - 1 - i) * room;
          lack += Math.max(0, least - limit);
          limit = edge + Math.max(least, limit) * toward;
          lines.push({ points: aside({ x, y: edge }, limit, side), via: false, loose });
        });
      };
      const over = Math.abs(last.to - last.from);
      turn(others, out.slice(paired + most), start, 1, (x) => ((last.to - x) * side > -room ? last.bend - start + Math.abs(x - last.from) : Infinity));
      turn(more, into.slice(paired + most), stop, -1, (x) => ((last.from - x) * side > -room ? stop - last.bend - over + Math.abs(x - last.to) : Infinity));
    }
    return { lines, lack };
  };

  // The camera goes straight from one board to the other, so it sees the bend when that is late for
  // light on the side that it moves away from the other boards on, and early on the other side.
  const slack = gap - Math.abs(b.light.x - a.light.x);
  const early = 0.5 + Math.sign(shift) * ((a.light.x - a.view.left) / (a.view.right - a.view.left) - 0.5) * 0.9;
  // Rather a bit tighter than with the light out of sight.
  const { lines } = [1, 0.75, 0.55].flatMap((tight) => Array.from({ length: 20 }, (_, i) => ({ tight, share: (i + 0.5) / 20 })))
    .map((way) => ({ ...way, off: Math.abs(way.share - early) + (1 - way.tight) * 0.2 }))
    .sort((p, q) => p.off - q.off)
    .map(({ share, tight }) => lay(start + slack * share, tight))
    .reduce((best, other) => (other.lack < best.lack - 0.5 ? other : best));
  return { traces: [...onward(from, ["left", "right"]), ...onward(to, ["left", "right"]), ...lines], way: lines[0].points };
}
/** Straight up or down to some height, and off to one side there. */
const aside = ({ x, y }: Point, level: number, side: number) => wire([{ x, y }, { x, y: level }, { x: x + side * away, y: level }], 22);

/** From the right edge of a board into the top of the one that opens there. */
export function corner(a: Shore, b: Shore, pitch: number): Land {
  const [from, to] = [a, b].map(({ traces, view, move }) => ends(traces, view, move));
  const [edge, top] = [a.view.right, b.view.top];
  const traces = [...onward(from, ["left", "top", "bottom"]), ...onward(to, ["right", "bottom"])];
  const apart = pitch * step;

  const [over, under] = besideOf(from.right, a.light, "y");
  const [left, right] = besideOf(to.top, b.light, "x");
  const bent = (p: Point, q: Point, cut: number) => [p, { x: q.x - cut, y: p.y }, { x: q.x, y: p.y + cut }, q];
  const cutOf = (p: Point, q: Point, cut: number) => clamp(cut, 4, Math.min(q.x - edge, top - p.y) - 6);
  // Those inside of the bend need to get past it before they turn down.
  const cut = cutOf(a.light, b.light, left.length ? b.light.x - b.view.left - (left.length * 0.5 - 1) * apart : away);
  const way = bent(a.light, b.light, cut);
  traces.push({ points: way, via: false });
  let last = { p: a.light, q: b.light, cut };
  const paired = Math.min(over.length, right.length);
  for (let i = 0; i < paired; i++) {
    const [p, q] = [over[i], right[i]];
    const [x, y] = [q.x - last.q.x, last.p.y - p.y];
    last = { p, q, cut: cutOf(p, q, last.cut + x + y - Math.min(x, y) * Math.SQRT2) };
    traces.push({ points: bent(p, q, last.cut), via: false, loose: p.loose || q.loose });
  }
  traces.push(...onward({ right: over.slice(paired), top: right.slice(paired) }, ["right", "top"]));

  // What is left inside of the bend goes along with the light, and down between the boards with everything else there.
  const along = new Map<Point, Point[]>();
  last = { p: a.light, q: b.light, cut };
  for (const q of left) {
    const p = { x: edge, y: last.p.y + apart };
    const x = last.q.x - q.x;
    last = { p, q, cut: Math.max(4, Math.min(last.cut - x - apart + Math.min(x, apart) * Math.SQRT2, top - p.y - 6)) };
    along.set(q, [q, { x: q.x, y: p.y + last.cut }, { x: q.x - last.cut, y: p.y }]);
  }
  const channel = [...to.left.slice().reverse(), ...left.slice().reverse(), ...under];
  const room = Math.min(apart, (b.view.left - edge - 12) / (channel.length + 1));
  channel.forEach((p, i) => {
    const x = b.view.left - 6 - (i + 1) * room;
    const before = along.get(p) ?? [p];
    traces.push({ points: [...before.slice(0, -1), ...wire([before[before.length - 1], { x, y: before[before.length - 1].y }, { x, y: p.y + away }], 14)], via: false, loose: p.loose });
  });
  return { traces, way };
}
