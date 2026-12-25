// How two boards are joined on a trip. Each is a sheet of its own that ends a bit outside of what is seen
// of it. One has tabs that fit into the other, and lines go straight over them from the one to the other. The
// light goes over one of those.
import type { Box, Point } from "./router";
import { noise, opposite, type Side, type Trace } from "./routes";

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** How far a board goes on outside of the screen, how far its tabs reach over, and the room between two boards. */
export const [margin, tab, seam] = [48, 20, 10];
/** How far tabs may go outside of the screen. */
export const bleed = margin + tab + 4;
const cut = 14;

/** Where a trace crosses the edge of what is seen of a board, and which way it goes there. */
type End = Point & Pick<Trace, "loose"> & { way: Point; trace?: Trace };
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
        found.top.push({ x: a.x, y: top, way: { x: 0, y: -1 }, loose, trace });
        found.bottom.push({ x: a.x, y: bottom, way: { x: 0, y: 1 }, loose, trace });
        continue;
      }
      if (isIn(b)) [a, b] = [b, a];
      const shares: [Side, number][] = [
        ["left", b.x <= left ? (left - a.x) / (b.x - a.x) : Infinity], ["right", b.x >= right ? (right - a.x) / (b.x - a.x) : Infinity],
        ["top", b.y <= top ? (top - a.y) / (b.y - a.y) : Infinity], ["bottom", b.y >= bottom ? (bottom - a.y) / (b.y - a.y) : Infinity],
      ];
      const [side, share] = shares.reduce((best, other) => (other[1] < best[1] ? other : best));
      const run = Math.hypot(b.x - a.x, b.y - a.y);
      found[side].push({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, way: { x: (b.x - a.x) / run, y: (b.y - a.y) / run }, loose, trace });
    }
  }
  // Lines that share the last part are one.
  for (const side of ["left", "top", "right", "bottom"] as const) {
    const at = side === "left" || side === "right" ? "y" : "x";
    found[side] = found[side].sort((p, q) => p[at] - q[at]).filter((p, i, all) => !i || p[at] - all[i - 1][at] > 1.5);
  }
  return found;
}

/** One of the boards: what is seen of it, the lines on that in the places that they have on the trip, and which of those lead to nothing. */
export type Shore = { ends: Record<Side, End[]>; view: Box; stray: (trace?: Trace) => boolean };
export type Joint = {
  traces: (Pick<Trace, "points" | "via" | "loose">)[];
  /** The edges of both boards. */
  outlines: [Point[], Point[]];
};

/** From board `a` over its right or bottom edge to board `b`, where the light crosses. */
export function join(a: Shore, b: Shore, side: "right" | "bottom", light: Point, pitch: number): Joint {
  const along = side === "right" ? "y" : "x";
  const into = opposite[side];
  const [start, stop] = [a.view[side], b.view[into]];
  const place = (at: number, level: number): Point => (side === "right" ? { x: level, y: at } : { x: at, y: level });

  // What happens to be across from each other right next to the light is connected as well.
  const lines = [light[along], ...a.ends[side].map((end) => end[along]).filter((at) => Math.abs(at - light[along]) > 1.5 && Math.abs(at - light[along]) < pitch * 5 && b.ends[into].some((other) => Math.abs(other[along] - at) < 0.6))];
  const [from, to] = side === "right" ? ["top", "bottom"] as const : ["left", "right"] as const;
  const room = margin - cut - tab - 4;
  const low = Math.max(Math.min(...lines) - pitch * 2.2, Math.max(a.view[from], b.view[from]) - room);
  const high = Math.min(Math.max(...lines) + pitch * 2.2, Math.min(a.view[to], b.view[to]) + room);

  const traces: Joint["traces"] = lines.map((at) => ({ points: [place(at, start), place(at, stop)], via: false }));

  // The other tabs, spread over the rest of the edge. Only lines that lead to nothing go over those: each word has
  // its own line, and the light is on that.
  const tabs = [[low, high]];
  const crossing = new Set<End>();
  const [first, last] = [Math.max(a.view[from], b.view[from]), Math.min(a.view[to], b.view[to])];
  const slots = Math.round((last - first) / clamp((last - first) / 4, 130, 330));
  const slot = (last - first) / slots;
  /** Whether there is room next to where the others end, which some of them get to at an angle. */
  const clear = (at: number, others: End[], own?: End, least = 0.95) => others.every((end) => {
    const [p, q] = [end[along], end[along] + end.way[along] * 25];
    return end === own || at < Math.min(p, q) - pitch * least || at > Math.max(p, q) + pitch * least;
  });
  for (let i = 0; i < slots; i++) {
    const target = first + slot * (i + 0.5 + (noise(i * 7 + 3) - 0.5) * 0.3);
    if (Math.abs(target - light[along]) < slot * 0.55) continue;
    const [here, there] = ([[a, side], [b, into]] as const).map(([shore, edge]) => shore.ends[edge].filter(({ trace }) => shore.stray(trace)));
    const nearest = [...here, ...there].map((end) => end[along]).reduce((best, at) => (Math.abs(at - target) < Math.abs(best - target) ? at : best), Infinity);
    const middle = Math.abs(nearest - target) < slot * 0.3 ? nearest : target;
    const near = (all: End[]) => all.filter((end) => Math.abs(end[along] - middle) < pitch * 2.6);
    const rows: { at: number; points: Point[][]; own: End[] }[] = [];
    const add = (at: number, points: Point[][], own: End[] = []) => {
      if (rows.length < 4 && rows.every((row) => Math.abs(row.at - at) > pitch * 0.95)) rows.push({ at, points, own });
    };
    const deep = () => (rows.length % 2 ? 12 : 0);
    for (const end of near(here)) {
      const at = end[along];
      const other = near(there).find((other) => Math.abs(other[along] - at) < pitch * 0.5 && clear(other[along], a.ends[side], end) && clear(other[along], b.ends[into], other));
      if (other) add(other[along], [[place(at, start), place(at, start + 6), place(other[along], start + 6 + Math.abs(other[along] - at)), place(other[along], stop)]], [end, other]);
      else if (clear(at, b.ends[into]) && clear(at, a.ends[side], end)) add(at, [[place(at, start), place(at, stop - margin + 10 + deep())]], [end]);
    }
    for (const end of near(there)) if (clear(end[along], a.ends[side]) && clear(end[along], b.ends[into], end)) add(end[along], [[place(end[along], stop), place(end[along], start + 20 - deep())]], [end]);
    // Where there are none, they come from the other side of the boards.
    for (const step of [0, 1, -1, 2, -2, 3, -3]) {
      const at = middle + step * pitch * 1.15;
      if (rows.length > 1 + (i % 2) || ![a.ends[side], b.ends[into]].every((all) => clear(at, all, undefined, 1.9))) continue;
      const center = place(at, (start + stop) / 2);
      add(at, [[center, place(at, start + 20 - deep())], [center, place(at, stop - margin + 10 + deep())]]);
    }
    const [low, high] = [Math.min(...rows.map(({ at }) => at)) - pitch * 1.6, Math.max(...rows.map(({ at }) => at)) + pitch * 1.6];
    if (!rows.length || low < first - room || high > last + room || tabs.some((other) => low - other[1] < tab * 2 + seam * 2 && other[0] - high < tab * 2 + seam * 2)) continue;
    tabs.push([low, high]);
    for (const { points, own } of rows) {
      own.forEach((end) => crossing.add(end));
      for (const line of points) traces.push({ points: line, via: own.length < 2, loose: own.length > 0 && own.every(({ loose }) => loose) });
    }
  }
  tabs.sort((p, q) => p[0] - q[0]);
  for (const [shore, near] of [[a, side], [b, into]] as const) {
    for (const edge of ["left", "top", "right", "bottom"] as const) {
      const flat = edge === "left" || edge === "right" ? "y" : "x";
      shore.ends[edge].forEach((end, i) => {
        if (crossing.has(end) || edge === near && lines.some((at) => Math.abs(end[along] - at) < 1.5)) return;
        // The rest ends in a via before the edge of its board.
        const far = (i % 2 ? 18 : 6) / Math.max(0.5, Math.abs(end.way[flat === "y" ? "x" : "y"]));
        traces.push({ points: [{ x: end.x, y: end.y }, { x: end.x + end.way.x * far, y: end.y + end.way.y * far }], via: true, loose: end.loose });
      });
    }
  }

  /** The tabs, or with some more room around them the notches that they go into. */
  const notches = (level: number, more: number) => tabs.flatMap(([low, high]) => [place(low - more - tab, level), place(low - more, level - tab), place(high + more, level - tab), place(high + more + tab, level)]);
  const outline = ({ view }: Shore, own: Side, points: Point[]): Point[] => {
    const [left, top, right, bottom] = [view.left - margin, view.top - margin, view.right + margin, view.bottom + margin];
    const at = (edge: Side) => (edge === own ? points : []);
    return [
      { x: left, y: top + cut }, { x: left + cut, y: top }, ...at("top"), { x: right - cut, y: top }, { x: right, y: top + cut }, ...at("right"),
      { x: right, y: bottom - cut }, { x: right - cut, y: bottom }, ...at("bottom").slice().reverse(), { x: left + cut, y: bottom }, { x: left, y: bottom - cut }, ...at("left").slice().reverse(),
    ];
  };
  const wider = seam * (Math.SQRT2 - 1);
  return { traces, outlines: [outline(a, side, notches(a.view[side] + margin, wider)), outline(b, into, notches(b.view[into] - margin, 0))] };
}

/** How far along a joint a point is: 0 on the first board, 1 on the other. */
export const over = (distance: number) => clamp((distance - margin + tab) / seam, 0, 1);
