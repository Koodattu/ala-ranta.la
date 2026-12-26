// What is between two boards on a trip. Each goes on outside of the screen up to a seam, where tabs of the one
// fit into the other. The lines of both flow on into each other over those, bending side by side with the light,
// which goes over one of them.
import type { Box, Point } from "./router";
import { lengthOf, noise, type Side, type Trace } from "./routes";
import { keepsOff } from "./surface";

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** How far tabs reach over, and the room between two boards. */
const [tab, seam] = [20, 10];
/** Lines go straight this close to a board, and where they go over the seam. */
const [ashore, afar] = [40, 72];
/** So many lines that have none to go on to still go along on each side of the light. */
const along = 5;
/** The light should be this far from the edges of the screen, in the direction of the trip and across that. */
const [inset, beside] = [34, 6];

/** How far apart two boards are when the light goes this far aside in between. Next to it there is room for other lines. */
export const gapFor = (size: number, aside: number, pitch: number) => Math.round(Math.abs(aside) + ashore + afar + 14 + size * 0.1 + pitch * 8);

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
        found.top.push({ x: a.x, y: top, loose, trace });
        found.bottom.push({ x: a.x, y: bottom, loose, trace });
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

/** One of the boards: the lines on it in the places that they have on the trip, what is seen of it, where the light crosses the edge of that, and where the board ends on the right if that is ever seen. */
export type Shore = { ends: Record<Side, End[]>; view: Box; light: Point; right?: number };
export type Land = {
  traces: (Pick<Trace, "points" | "via" | "loose">)[];
  /** The way of the light, from the edge of what is seen of the one board to that of the other. */
  way: Point[];
  /** How much of that is on the first one. */
  before: number;
  /** Both boards, as far as they are ever seen. */
  sheets: [Point[], Point[]];
  /** Which board a point on a line is on: 0 is the first one, 1 the other. */
  over: (point: Point) => number;
};

/** Which lines flow on into each other: in the order that they have on both boards, so that they never cross, and rather those that go as far aside as the light. All of these are measured from the light outwards. */
function pairs(from: number[], to: number[], skip: number): [number, number][] {
  const costs = Array.from({ length: from.length + 1 }, (_, i) => Array.from({ length: to.length + 1 }, (_, n) => (i + n) * skip));
  for (let i = 1; i <= from.length; i++) for (let n = 1; n <= to.length; n++) {
    costs[i][n] = Math.min(costs[i - 1][n] + skip, costs[i][n - 1] + skip, costs[i - 1][n - 1] + Math.abs(from[i - 1] - to[n - 1]));
  }
  const found: [number, number][] = [];
  for (let [i, n] = [from.length, to.length]; i && n;) {
    if (costs[i][n] === costs[i - 1][n] + skip) i--;
    else if (costs[i][n] === costs[i][n - 1] + skip) n--;
    else found.unshift([--i, --n]);
  }
  return found;
}

/** From board `a` over its right or bottom edge to board `b`. */
export function join(first: Shore, second: Shore, side: "right" | "bottom", pitch: number): Land {
  // Laid out from the top down. To the right is the same with x and y the other way around.
  const flip = side === "right" ? <T extends Point>(p: T): T => ({ ...p, x: p.y, y: p.x }) : <T extends Point>(p: T): T => p;
  const turned = ({ left, top, right, bottom }: Box): Box => (side === "right" ? { left: top, top: left, right: bottom, bottom: right } : { left, top, right, bottom });
  const [a, b] = [first, second].map(({ ends, view, light, right }) => ({
    ends: (side === "right" ? { left: ends.top, top: ends.left, right: ends.bottom, bottom: ends.right } : ends),
    view: turned(view), light: flip(light), right,
  }));
  const at = (end: Point) => flip(end).x;
  const [start, stop] = [a.view.bottom, b.view.top];
  const [from, to] = [a.light.x, b.light.x];
  const aside = Math.abs(to - from);

  /** Two lines that go on into each other, or one that ends in a via next to the other board. */
  type Own = [End?, End?];
  type Line = { from: number; to: number; bend: number; points: Point[] };
  const line = (from: number, to: number, bend: number, cut = Infinity): Line => {
    const [far, way] = [Math.abs(to - from), Math.sign(to - from)];
    const across = cut < far / 2 ? [{ x: from, y: bend }, { x: from + cut * way, y: bend + cut }, { x: to - cut * way, y: bend + cut }, { x: to, y: bend + cut * 2 }] : far > 0.5 ? [{ x: from, y: bend }, { x: to, y: bend + far }] : [];
    return { from, to, bend, points: [{ x: from, y: start }, ...across, { x: to, y: stop }] };
  };

  const sides = [-1, 1].map((way) => {
    const [out, into] = [[a.ends.bottom, from], [b.ends.top, to]].map(([ends, light]) =>
      (ends as End[]).map((end) => ({ end, far: (at(end) - (light as number)) * way })).filter(({ far }) => far > 1.5).sort((p, q) => p.far - q.far));
    const found: Own[] = [];
    let [i, n, alone] = [0, 0, 0];
    const add = (own: Own) => ++alone <= along && found.push(own);
    for (const [nextOut, nextInto] of [...pairs(out.map(({ far }) => far), into.map(({ far }) => far), (stop - start) * 0.6), [out.length, into.length]]) {
      while (i < nextOut) add([out[i++].end, undefined]);
      while (n < nextInto) add([undefined, into[n++].end]);
      if (out[i] && into[n]) found.push([out[i++].end, into[n++].end]);
    }
    return found;
  });

  /** The seam, and the room for bends on the board before or after that. */
  const rooms = (early: boolean) => {
    const level = early ? stop - ashore + 4 : start + afar;
    return early ? { level, top: start + ashore, bottom: level - seam - tab - 6 } : { level, top: level + seam + 4, bottom: stop - ashore };
  };
  const lightAt = (early: boolean, share: number) => {
    const { top, bottom } = rooms(early);
    return line(from, to, top + (bottom - top - aside) * share);
  };
  /** Everything next to the light, when that bends there. The bends are all on the same board. */
  const lay = (early: boolean, share: number) => {
    const { level, top, bottom } = rooms(early);
    const light = lightAt(early, share);
    const lines: { line: Line; own: Own }[] = [{ line: light, own: [] }];
    let missed = 0;
    for (const [n, way] of [-1, 1].entries()) {
      let last = light;
      for (const own of sides[n]) {
        const [out, into] = own;
        // Without one to go on to it goes along with the line next to it, unless that brings it too close to others.
        const x = out ? at(out) : last.from + at(into!) - last.to;
        const y = into ? at(into) : last.to + x - last.from;
        const crowded = (ends: End[], place: number) => ends.some((end) => Math.abs(at(end) - place) < pitch * 1.2);
        if (!out && crowded(a.ends.bottom, x) || !into && (crowded(b.ends.top, y) || y > (b.right ?? Infinity) - 40)) continue;
        const [before, after] = [Math.abs(x - last.from), Math.abs(y - last.to)];
        const least = Math.min(before, after, pitch * 1.6) * 0.9;
        // At 45°, as far apart around the bends as where they are closest. Where that doesn't fit they get there on a level.
        const beside = last.bend + (Math.sign(y - x) || Math.sign(last.to - last.from)) * way * (before - Math.min(before, after) * Math.SQRT2);
        const bends = [beside, ...Array.from({ length: Math.max(0, Math.floor((bottom - top) / 9)) }, (_, i) => top + i * 9).sort((p, q) => Math.abs(p - beside) - Math.abs(q - beside))];
        const far = Math.abs(y - x);
        let next: Line | undefined;
        for (const cut of [far / 2, 44, 18]) {
          if (cut > far / 2) continue;
          next = bends.filter((bend) => bend >= top && bend + cut * 2 <= bottom).map((bend) => line(x, y, bend, cut)).find(({ points }) => keepsOff(points, [last.points], least));
          if (next) break;
        }
        if (next) lines.push({ line: (last = next), own });
        else if (out && into) missed++;
      }
    }
    return { level, early, lines, missed };
  };
  /** How little time there is for the light to get around a bend, while the camera goes straight from the one board to the other: 0 when there is plenty, more than 1 when it has to leave the screen. */
  const wide = Math.min(a.view.right - a.view.left, b.view.right - b.view.left);
  const [across, down] = [b.view.right - a.view.right, b.view.top - a.view.top];
  const hurry = (points: Point[]) => Math.max(...points.map(({ x, y }) => {
    // Between which shares of the trip a point is on the screen.
    const [y0, y1] = [(y - a.view.bottom + inset) / down, (y - a.view.top - inset) / down];
    const [x0, x1] = [(x - a.view.right + beside) / (across || 1), (x - a.view.right + wide - beside) / (across || 1)].sort((p, q) => p - q);
    return Math.max(0, 1 - (Math.min(x1, y1) - Math.max(x0, y0)) / 0.3);
  }));
  const tries = [true, false].flatMap((early) => Array.from({ length: 9 }, (_, i) => ({ early, share: i / 8 })))
    .map((way) => ({ ...way, off: hurry(lightAt(way.early, way.share).points) + Math.abs(way.share - 0.5) * 0.05 }))
    .sort((p, q) => p.off - q.off);
  let found = lay(tries[0].early, tries[0].share);
  for (const { early, share, off } of tries.slice(1)) {
    if (!found.missed || off > tries[0].off + 0.15) break;
    const other = lay(early, share);
    if (other.missed < found.missed) found = other;
  }
  const { level, early, lines } = found;

  const traces: Land["traces"] = lines.map(({ line: { points }, own: [out, into] }, i) => {
    const loose = Boolean((out ?? into) && (out?.loose ?? true) && (into?.loose ?? true));
    const short = 10 + (i % 2) * 12;
    if (out && !into) return { points: [...points.slice(0, -1), { ...points[points.length - 1], y: stop - short }], via: true, loose };
    if (into && !out) return { points: [...points.slice(1).reverse(), { ...points[0], y: start + short }], via: true, loose };
    return { points, via: false, loose };
  });
  const going = new Set(lines.flatMap(({ own }) => own));
  for (const [ends, light, way] of [[a.ends.bottom, from, 1], [b.ends.top, to, -1]] as const) {
    ends.forEach((end, i) => {
      if (going.has(end) || Math.abs(at(end) - light) < 1.5) return;
      // What has nowhere to go ends in a via next to its board.
      const { x, y } = flip(end);
      traces.push({ points: [{ x, y }, { x, y: y + (i % 2 ? 18 : 6) * way }], via: true, loose: end.loose });
    });
  }
  // On the other sides they go straight on.
  const [low, high] = [Math.min(a.view.left, b.view.left) - 200, Math.max(a.view.right, b.view.right) + 200];
  for (const { ends, right } of [a, b]) for (const edge of ["left", "right"] as const) for (const end of ends[edge]) {
    if (edge === "right" && right !== undefined) continue;
    const { x, y } = flip(end);
    traces.push({ points: [{ x, y }, { x: edge === "left" ? low : high, y }], via: false, loose: end.loose });
  }

  // A tab for all that go over the seam close to each other.
  const tabs: [number, number][] = [];
  const room = tab * 2 + seam * 2 + 8;
  for (const x of lines.map(({ line }) => (early ? line.to : line.from)).sort((p, q) => p - q)) {
    const last = tabs[tabs.length - 1];
    if (last && x - pitch * 2.2 - last[1] < room) last[1] = x + pitch * 2.2;
    else tabs.push([x - pitch * 2.2, x + pitch * 2.2]);
  }
  // Where there are none for long, short ones from the other side of both boards.
  const slots = Math.round((high - low) / 300);
  for (let i = 0; i < slots; i++) {
    const middle = low + ((high - low) * (i + 0.5 + (noise(i * 7 + 3) - 0.5) * 0.3)) / slots;
    const rows = [-1, 0, 1].slice(i % 2).map((row, n) => ({ x: middle + row * pitch * 1.15, deep: n % 2 ? 12 : 0 }));
    const [left, right] = [rows[0].x - pitch * 1.6, middle + pitch * 2.75];
    if (right > Math.min(high, b.right ?? high) - 40 || tabs.some((other) => left - other[1] < 120 && other[0] - right < 120)) continue;
    const ways = rows.map(({ x, deep }) => [{ x, y: level - seam - tab - 14 - deep }, { x, y: level }, { x, y: level + 14 + deep }]);
    if (!ways.every((points) => keepsOff(points, traces.map(({ points }) => points), pitch * 1.6))) continue;
    tabs.push([left, right]);
    for (const [top, center, bottom] of ways) traces.push({ points: [center, top], via: true }, { points: [center, bottom], via: true });
  }
  tabs.sort((p, q) => p[0] - q[0]);

  /** The tabs, or with some more room around them the notches that they go into. */
  const edge = (y: number, more: number) => tabs.flatMap(([left, right]) => [{ x: left - more - tab, y }, { x: left - more, y: y - tab }, { x: right + more, y: y - tab }, { x: right + more + tab, y }]);
  const [above, below] = [level - seam / 2, level + seam / 2];
  const [top, bottom, end] = [a.view.top - 200, b.view.bottom + 200, b.right ?? high];
  const sheets = [
    [{ x: low, y: top }, { x: a.right ?? high, y: top }, { x: a.right ?? high, y: above }, ...edge(above, seam * (Math.SQRT2 - 1)).reverse(), { x: low, y: above }],
    [{ x: low, y: bottom }, { x: end, y: bottom }, { x: end, y: below + 14 }, { x: end - 14, y: below }, ...edge(below, 0).reverse(), { x: low, y: below }],
  ].map((points) => points.map(flip)) as Land["sheets"];
  return {
    traces: traces.map(({ points, ...trace }) => ({ ...trace, points: points.map(flip) })),
    way: lines[0].line.points.map(flip),
    before: early ? lengthOf(lines[0].line.points) - (stop - above + tab) : above - tab - start,
    sheets,
    over: (point) => clamp((flip(point).y - above + tab) / seam, 0, 1),
  };
}
