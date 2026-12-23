// What is between two boards on a trip. Every trace that leaves the one goes on to
// the other: side by side with the ones next to it, or into one of them.
import type { Box, Point } from "./router";
import type { Side, Trace } from "./routes";

/** Along the edge that the trip goes out over, and in the direction of the trip. */
type Spot = [along: number, onward: number];
/** Where a trace comes out of a board, and how it gets there from around a corner. */
type End = { at: number; lead: Spot[]; light?: boolean };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** Room for the bends, besides what the boards are apart sideways. */
const least = 0.24;

/** How far apart two boards are, so that every trace gets from one to the other at 45°. `aside` is how far they are shifted, and the light in between. */
export const gapFor = (size: number, aside: number[]) => Math.round(Math.max(...aside.map(Math.abs)) + size * least);

/** Where traces cross the edges of what is seen of a board. */
function ends(traces: Trace[], view: Box, move: Point): Record<Side, Point[]> {
  const found: Record<Side, Point[]> = { left: [], top: [], right: [], bottom: [] };
  const { left, top, right, bottom } = view;
  const isIn = ({ x, y }: Point) => x > left && x < right && y > top && y < bottom;
  for (const { points } of traces) {
    for (let i = 1; i < points.length; i++) {
      let [a, b] = [points[i - 1], points[i]].map(({ x, y }) => ({ x: x + move.x, y: y + move.y }));
      if (isIn(a) === isIn(b)) {
        // It may still come in on one side and leave on another.
        if (isIn(a) || a.x !== b.x || a.x <= left || a.x >= right || Math.min(a.y, b.y) > top || Math.max(a.y, b.y) < bottom) continue;
        found.top.push({ x: a.x, y: top });
        found.bottom.push({ x: a.x, y: bottom });
        continue;
      }
      if (isIn(b)) [a, b] = [b, a];
      const shares: [Side, number][] = [
        ["left", b.x <= left ? (left - a.x) / (b.x - a.x) : 1], ["right", b.x >= right ? (right - a.x) / (b.x - a.x) : 1],
        ["top", b.y <= top ? (top - a.y) / (b.y - a.y) : 1], ["bottom", b.y >= bottom ? (bottom - a.y) / (b.y - a.y) : 1],
      ];
      const [side, share] = shares.reduce((best, other) => (other[1] < best[1] ? other : best));
      found[side].push({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share });
    }
  }
  return found;
}

/** Between two lines, or undefined when they don't meet. */
function meet(a: Spot, b: Spot, c: Spot, d: Spot): Spot | undefined {
  const [p, q, r, s] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  const turn = p * s - q * r;
  if (Math.abs(turn) < 1e-6) return;
  const t = ((c[0] - a[0]) * s - (c[1] - a[1]) * r) / turn;
  const u = ((c[0] - a[0]) * q - (c[1] - a[1]) * p) / turn;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + p * t, a[1] + q * t] : undefined;
}

/** One of the boards: what is seen of it, where it is, and where the light crosses its edge. */
export type Shore = { traces: Trace[]; view: Box; move: Point; light: Point };
export type Land = {
  traces: Point[][];
  /** The way of the light, from the edge of one board to that of the other. */
  way: Point[];
};

/** Joins what comes out of board `a` to what goes into board `b`, below it or on the right of it. The light goes through these places on their edges. */
export function join(a: Shore, b: Shore, down: boolean, pitch: number): Land {
  const spot = ({ x, y }: Point): Spot => (down ? [x, y] : [y, x]);
  const point = ([along, onward]: Spot): Point => (down ? { x: along, y: onward } : { x: onward, y: along });
  const [before, after, less, more] = (down ? ["top", "bottom", "left", "right"] : ["left", "right", "top", "bottom"]) as Side[];
  const spread = pitch * 1.4;
  const traces: Point[][] = [];

  const read = ({ traces: all, view, move, light }: Shore, facing: Side, first: boolean) => {
    const found = ends(all, view, move);
    const [low, high] = [spot({ x: view.left, y: view.top })[0], spot({ x: view.right, y: view.bottom })[0]];
    const [mine] = spot(light);
    const list: End[] = [...found[facing].map((p) => ({ at: spot(p)[0], lead: [spot(p)] })), { at: mine, lead: [spot(light)], light: true }]
      .sort((p, q) => p.at - q.at || Number("light" in q) - Number("light" in p))
      .filter((end, i, sorted) => ("light" in end || Math.abs(end.at - mine) > 1.5) && (!i || "light" in end || end.at - sorted[i - 1].at > 1.5));
    // On the sides, the closest ones turn around the corner. Those behind them go straight on.
    for (const [side, edge, away] of [[less, low, -1], [more, high, 1]] as const) {
      const beside = found[side].map(spot).sort((p, q) => (first ? q[1] - p[1] : p[1] - q[1])).filter((p, i, sorted) => !i || Math.abs(p[1] - sorted[i - 1][1]) > 1.5);
      beside.forEach(([, onward], i) => {
        const from: Spot = [edge, onward];
        if (i >= 7) return void traces.push([from, [edge + away * 6000, onward] as Spot].map(point));
        const at = edge + away * (spread * 3 + i * spread);
        const cut = Math.min(14, Math.abs(at - edge) * 0.5) * (first ? 1 : -1);
        const end: End = { at, lead: [from, [at - away * Math.abs(cut), onward], [at, onward + cut]] };
        if (away < 0) list.unshift(end);
        else list.push(end);
      });
    }
    return list;
  };
  const from = read(a, after, true);
  const to = read(b, before, false);
  const [start, stop] = [spot({ x: a.view.right, y: a.view.bottom })[1], spot({ x: b.view.left, y: b.view.top })[1]];
  const gap = stop - start;
  const shift = spot({ x: b.view.left, y: b.view.top })[0] - spot({ x: a.view.left, y: a.view.top })[0];
  const slack = Math.max(0, gap - Math.abs(shift) - 40);

  // From the light outwards, each goes to the one that is about across from it.
  const [i0, j0] = [from.findIndex(({ light }) => light), to.findIndex(({ light }) => light)];
  const pairs: [number, number][] = [[i0, j0]];
  for (const by of [1, -1]) {
    for (let [i, j] = [i0 + by, j0 + by]; from[i] && to[j];) {
      const off = (to[j].at - shift - from[i].at) * by;
      if (Math.abs(off) <= slack && Math.abs(to[j].at - from[i].at) < gap - 30) {
        pairs.push([i, j]);
        i += by;
        j += by;
      } else if (off > 0) i += by;
      else j += by;
    }
  }
  pairs.sort(([p], [q]) => p - q);

  // The camera goes straight from one board to the other, so it sees the bend when that is late for
  // light on the side that it moves away from the other boards on, and early on the other side.
  const inView = (from[i0].at - spot({ x: a.view.left, y: a.view.top })[0]) / (spot({ x: a.view.right, y: a.view.bottom })[0] - spot({ x: a.view.left, y: a.view.top })[0]);
  const early = 0.5 + Math.sign(shift) * (inView - 0.5) * 0.9;

  // At 45°, with the same distance around the bends to the next one.
  const lines = pairs.map(([i, j], n) => {
    const [x, y] = [from[i].at, to[j].at];
    const over = Math.abs(y - x);
    let first = n;
    while (first > 0 && from[pairs[first][0]].at - from[pairs[first - 1][0]].at < pitch * 2.5) first--;
    const late = Math.sign(y - x) * (x - from[pairs[first][0]].at) * (Math.SQRT2 - 1);
    const bend = start + clamp((gap - over) * early + late, 4, Math.max(4, gap - over - 4));
    const middle: Spot[] = over > 0.5 ? [[x, bend], [y, bend + over]] : [];
    return { i, j, line: [...from[i].lead, ...middle, ...to[j].lead.slice().reverse()] };
  });
  for (const { line } of lines) traces.push(line.map(point));

  // The others run into one of those next to them.
  const rest = (all: End[], used: Set<number>, first: boolean) => all.forEach((end, i) => {
    if (used.has(i)) return;
    const own = lines.map((line) => ({ line: line.line, at: line[first ? "i" : "j"] }));
    const beside = [own.filter(({ at }) => at < i).pop(), own.find(({ at }) => at > i)].filter((other) => other !== undefined);
    const onward = first ? 1 : -1;
    const edge = first ? start : stop;
    const foot = end.lead[end.lead.length - 1];
    let best: Spot[] | undefined;
    let shortest = Infinity;
    for (const { line, at } of beside) {
      const toward = Math.sign(at - i);
      for (const share of [0.06, 0.2, 0.35, 0.5, 0.65, 0.8]) {
        const turn: Spot = [end.at, edge + onward * gap * share];
        const last: Spot = [end.at + toward * gap, turn[1] + onward * gap];
        for (let n = 1; n < line.length; n++) {
          // It may also be reached before the turn.
          const [early, hit] = [meet(foot, turn, line[n - 1], line[n]), meet(turn, last, line[n - 1], line[n])];
          const there = early ?? hit;
          if (!there || (there[1] - edge) * onward > gap - 6) continue;
          const length = Math.abs(there[1] - foot[1]);
          if (length < shortest) [best, shortest] = [early ? [there] : [turn, there], length];
        }
      }
    }
    traces.push([...end.lead, ...(best ?? [[end.at, edge + onward * gap * 0.4] as Spot])].map(point));
  });
  rest(from, new Set(pairs.map(([i]) => i)), true);
  rest(to, new Set(pairs.map(([, j]) => j)), false);

  return { traces, way: lines.find(({ i }) => i === i0)!.line.map(point) };
}
