// Where the traces of each board run. On the first one they burst out from behind
// the portraits, and one lane of a bundle goes through each of the headings. On the
// others they go around what is there, and connect it to the name of the board.
import { east, Grid, north, type Box, type Point, type Port } from "./router";
import { strays, type Plan } from "./strays";
export type { Box, Point } from "./router";

export type Side = "left" | "top" | "right" | "bottom";

/** The trace stops on both sides of a word. */
export type Gap = { left: number; right: number; y: number };
export type Trace = {
  points: Point[];
  /** Ends in a via. Otherwise it runs on past the edge. */
  via: boolean;
  /** Lanes next to each other share a bundle. */
  bundle: number;
  /** Which part of a spreading light it belongs to, 0 to 4. */
  delay: number;
  /** The word in its way. */
  gap?: Gap;
  /** How far along it the pads on both sides of that word are, if the word can connect them. */
  pads?: [number, number];
  /** It starts at that word, so nothing comes in on the other side of it. */
  open?: boolean;
  /** It comes out of a ring, such as the one next to the name of its board. */
  starts?: boolean;
  /** Leads to nothing on the board. */
  loose?: boolean;
};
export type Cell = {
  traces: Trace[];
  /** Through the name of the board, from what is on it to each side that it can be reached from. Only one of them shows. They are the last ones of the traces. */
  titles: Partial<Record<Side, Trace>>;
  /** To each of the links on the board in their order, and on to where they lead. Without room for one there is none. */
  lanes: (Trace | undefined)[];
  /** The last part of those that all leave from the same place. */
  exits: (Trace | undefined)[];
  /** From the name over to the menu, on a small screen. */
  over?: Trace;
  /** Where light comes out from. */
  origin: Point;
  /** Color and opacity of a trace at rest. */
  shade: (point: Point) => [number, number, number, number];
  /** How much light may show, so that text stays readable. */
  calm: (point: Point) => number;
};

/** The first board. */
export type Front = {
  width: number;
  height: number;
  /** The unit of the bends, and the distance between lanes. */
  band: number;
  pitch: number;
  /** In the bundles around the portraits. */
  lanes: number;
  /** The name and the headings. */
  rows: Box[];
  /** The portraits. */
  core: Box;
  /** They are above the headings instead of next to them. */
  stacked: boolean;
  /** Text that lies on top of the traces. */
  copy: Box;
  /** The button row under the headings. */
  below: number;
};

/** Any other board, with the headings on the left, or above it on a small screen. */
export type Board = {
  width: number;
  height: number;
  /** Of the screen, which may show only a part of it. */
  view: number;
  pitch: number;
  title: Box;
  /** Which way each of the headings leads: up or down. */
  ways: (-1 | 1)[];
  /** What can be pointed at: headings first, ways out in gold contacts, parts of the board, or text that is printed on it. Some have a board of their own on the right. Those that are hidden have no trace. */
  links: { box: Box; kind: "word" | "way" | "part" | "button" | "text" | "hidden"; /** The part next to its name. */ mark?: Box; opens: boolean }[];
  /** Traces go around all of these. */
  solids: Box[];
  /** What else is on the board. */
  plan: Plan;
  /** The display that all parts are wired to. */
  dock?: Box;
  monitor?: Box;
  /** The board ends here. */
  brink?: number;
  /** It opens from the right edge of another. Which of the headings leads back there. */
  back?: number;
  wire: [number, number, number];
};

const corner = Math.SQRT2 - 1;
// Repeatable scatter, so the board looks the same on every visit.
export function noise(seed: number) {
  const value = Math.sin((seed + 1) * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

export const opposite: Record<Side, Side> = { left: "right", top: "bottom", right: "left", bottom: "top" };

/** The end of a line. */
const tip = (points: Point[]) => points[points.length - 1];
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Straight segments with their corners cut. */
export function wire(points: Point[], cut = 16): Point[] {
  const path = points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 0.5);
  return path.flatMap((p, i) => {
    const [a, b] = [path[i - 1], path[i + 1]];
    if (!a || !b) return [p];
    const [before, after] = [Math.hypot(p.x - a.x, p.y - a.y), Math.hypot(b.x - p.x, b.y - p.y)];
    const size = Math.min(before / 2, after / 2, cut);
    return [
      { x: p.x + ((a.x - p.x) / before) * size, y: p.y + ((a.y - p.y) / before) * size },
      { x: p.x + ((b.x - p.x) / after) * size, y: p.y + ((b.y - p.y) / after) * size },
    ];
  });
}

/** The same line to the right of it by some distance, or to the left. Without room for all of its bends there is none. */
export function shifted(points: Point[], by: number): Point[] | undefined {
  const ways = points.slice(1).map((p, i) => {
    const run = Math.hypot(p.x - points[i].x, p.y - points[i].y);
    return { x: (p.x - points[i].x) / run, y: (p.y - points[i].y) / run };
  });
  const moved = points.map((p, i) => {
    const [before, after] = [ways[Math.max(0, i - 1)], ways[Math.min(ways.length - 1, i)]];
    const share = by / (1 + before.x * after.x + before.y * after.y);
    return { x: p.x - (before.y + after.y) * share, y: p.y + (before.x + after.x) * share };
  });
  return ways.every(({ x, y }, i) => (moved[i + 1].x - moved[i].x) * x + (moved[i + 1].y - moved[i].y) * y > 4) ? moved : undefined;
}

/** The first stretch of a line. */
export function cutAt(points: Point[], length: number): Point[] {
  let left = length;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const run = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= run) return [...points.slice(0, i), { x: a.x + ((b.x - a.x) * left) / run, y: a.y + ((b.y - a.y) * left) / run }];
    left -= run;
  }
  return points;
}

/** A line up to where it leaves the screen, or all of it. */
function clip(points: Point[], width: number, height: number) {
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const share = Math.min(
      b.x < 0 ? a.x / (a.x - b.x) : 1,
      b.x > width ? (width - a.x) / (b.x - a.x) : 1,
      b.y < 0 ? a.y / (a.y - b.y) : 1,
      b.y > height ? (height - a.y) / (b.y - a.y) : 1,
    );
    if (share < 1) return { points: [...points.slice(0, i), { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share }], out: true };
  }
  return { points, out: false };
}

export const lengthOf = (points: Point[]) => points.reduce((sum, { x, y }, i) => (i ? sum + Math.hypot(x - points[i - 1].x, y - points[i - 1].y) : 0), 0);

/* ---------- Around the portraits ---------- */

// Three bundles from the centerline to the diagonal, mirrored around the portraits.
// Each bend is [distance along the axis, sideways shift] in bands.
type Pattern = [number, number][][];
const pattern: Pattern = [
  [[5.6, 1], [9, -1], [14, 1], [19, -1]],
  [[4.7, 2.5], [10, 2.5], [16, 2.5], [22, 2.5]],
  [[3.8, 4], [9, 5], [15, 6], [22, 8]],
];

// Below the portraits, spread the bundles into separate corridors. Keep their
// bends inside each margin even when the portraits are off-center.
function spread(side: number, height: number, direction: number): Pattern {
  const room = Math.max(0, side - 3.5);
  return [0.09, 0.46, 0.92].map((share, group) => {
    const distance = share * room;
    const start = 6.5 - group * 1.25 + direction * 0.3;
    const first = Math.min(distance, 1 + group * 2);
    const bends: [number, number][] = [[start, first]];
    if (distance > first) bends.push([start + first + 2.8, distance - first]);
    let shift = Math.min(3, room * 0.14) * (group === 2 ? -1 : 1);
    for (let at = start + distance + 8; at < height; at += 9 + group + direction) {
      bends.push([at, shift]);
      shift *= -1;
    }
    return bends;
  });
}

/** Behind the portraits the lanes of each side turn into those of the next one, as far apart as everywhere else.
 * This is half of such a corner: how far along its side it begins and ends, and how far from the middle of that side. */
function fold(lane: number, { pitch, lanes }: Front): [number, number][] {
  const away = Math.abs(lane);
  const cut = pitch + Math.max(0, lanes * pitch * 3 - away) * (2 - Math.SQRT2);
  return [[away + cut / 2, Math.sign(lane) * (away + cut / 2)], [away + cut, lane]];
}

function burst(front: Front, origin: Point): Trace[] {
  const { width, height, band, pitch, lanes, rows, stacked } = front;
  const half = (lanes - 1) / 2;
  const traces: Trace[] = [];
  const down = [1, -1].map((dx) => spread((dx > 0 ? width - origin.x : origin.x) / band, (height - origin.y) / band, dx));
  for (let sector = 0; sector < 8; sector++) {
    const vertical = sector % 2 === 1;
    const dx = sector & 2 ? -1 : 1;
    const dy = sector & 4 ? -1 : 1;
    // That is where the headings are.
    if (stacked ? vertical && dy > 0 : !vertical && dx < 0) continue;
    const bottom = vertical && dy > 0;
    for (const [group, bends] of (bottom ? down[dx > 0 ? 0 : 1] : pattern).entries()) {
      for (let lane = 0; lane < lanes; lane++) {
        const offset = (lane + 0.5) * pitch;
        let v = group * pitch * lanes + offset;
        const points: Point[] = [];
        const lineTo = (u: number, aside = v) => points.push({ x: origin.x + dx * (vertical ? aside : u), y: origin.y + dy * (vertical ? u : aside) });
        const common = { bundle: sector * 3 + group, delay: (lane * 3 + group * 2 + sector) % 5 };
        // With nothing below, those on both sides are the same lines.
        if (stacked && dy > 0) {
          lineTo(0);
          if (dx > 0) {
            // The headings have the first of these, and turn down in front of the rest.
            if (group * lanes + lane < rows.length) continue;
            lineTo(Math.min((3.4 + noise(group * 5 + lane) * 2) * band, sidelane(front, 0) - pitch * 2 - origin.x));
            traces.push({ points, via: true, ...common });
            continue;
          }
        } else for (const [u, aside] of fold(v, front)) lineTo(u, aside);
        for (const [at, shift] of bends) {
          const stagger = bottom ? 0 : (dx * 0.26 + dy * 0.13) * (group === 2 ? 0.5 : 1);
          // Offset the corner by tan(22.5°) to keep the gap constant at 45°.
          const u = (at + stagger) * band - Math.sign(shift) * offset * corner;
          lineTo(u);
          v += shift * band;
          lineTo(u + Math.abs(shift) * band);
        }
        lineTo(width + height);
        // Lanes leave the bundle from the outside in, each ending at a via, so
        // the board thins out with distance. The middle lane always runs on.
        const depth = Math.min(lane, lanes - 1 - lane);
        const scatter = noise(sector * 15 + group * 5 + lane);
        const cut = (bottom ? 9 + depth * 22 + scatter * 34 : 6 + depth * 4.5 + scatter * 4.5) * band;
        traces.push({ ...finish(points, depth < half ? cut : Infinity, width, height, band), ...common });
      }
    }
  }
  return traces;
}

// Cut to a length, unless the line leaves the screen before or soon after.
function finish(points: Point[], length: number, width: number, height: number, band: number) {
  const inside = clip(points, width, height);
  if (!inside.out || length < lengthOf(inside.points) - band) return { points: cutAt(inside.points, length), via: true };
  const end = tip(inside.points);
  if (end.x > 0) return { points: inside.points, via: false };
  return { points: [...inside.points, { x: -12 - noise(end.y) * 46, y: end.y }], via: true };
}

/* ---------- Bundles that lead somewhere ---------- */

/** The most room between a word and its pads. */
const widest = 26;
/** From the right of a word to the left of it. */
export function pass(word: Box): { gap: Gap; way: Point[] } {
  const y = (word.top + word.bottom) / 2;
  const out = Math.max(13, Math.min((word.bottom - word.top) * 0.4, widest, word.left / 2));
  const [left, right] = [word.left - out, word.right + out];
  return { gap: { left, right, y }, way: [{ x: right, y }, { x: left, y }] };
}
const isAt = ({ x, y }: Point, at: Point) => Math.abs(x - at.x) < 0.01 && Math.abs(y - at.y) < 0.01;
/** How far along its trace the pads beside a word are. */
export const padsOf = (points: Point[], { left, right, y }: Gap) =>
  [{ x: right, y }, { x: left, y }].map((pad) => lengthOf(points.slice(0, points.findIndex((point) => isAt(point, pad)) + 1))).sort((a, b) => a - b) as [number, number];

type Lead = { bus: number; lanes: number; main: number; to: number; row?: number; on?: [number, number][] };

/** From lane positions next to each other out to where each bundle is headed, bending in order so that none cross. Bundles that are `apart` bend side by side. */
function bend(leads: Lead[], pitch: number, start: number, apart = false) {
  const all = leads.flatMap((lead) => Array.from({ length: lead.lanes }, (_, lane) => {
    const target = lead.to + (lane - lead.main) * pitch;
    const bus = lead.bus + (lane - (lead.lanes - 1) / 2) * pitch;
    return { lead, lane, target, bus: Math.abs(target - bus) < pitch * 0.7 ? target : bus };
  }));
  return all.map(({ lead, lane, target, bus }) => {
    const buses = all.filter((other) => !apart || other.lead === lead).map((other) => other.bus);
    const [low, high] = [Math.min(...buses), Math.max(...buses)];
    const u = start + (target < bus ? bus - low : high - bus) * corner;
    return { lead, lane, bus, target, bends: target === bus ? [] : [[u, bus], [u + Math.abs(target - bus), target]] as [number, number][], end: u + Math.abs(target - bus) };
  });
}

/** Off the screen, by as much as light glows. */
export const past = 8;

// The headings are to the left of the portraits.
function headings(front: Front, origin: Point): { traces: Trace[]; through: Trace[] } {
  const { width, height, band, pitch, lanes, rows, below } = front;
  const middle = (row: Box) => (row.top + row.bottom) / 2;
  const leads: Lead[] = [];
  const start = 3.9 * band;
  // A solid bus behind the portraits, as wide as what they cover.
  const sizes = rows.map((_, i) => (i ? lanes - 1 : 3) - (lanes > 5 && i ? 1 : 0));
  const total = sizes.reduce((sum, size) => sum + size, lanes * 2);
  let at = -Math.ceil(total / 2);
  const next = (size: number) => {
    at += size;
    return origin.y + (at - size / 2) * pitch;
  };
  leads.push({ bus: next(lanes), lanes, main: (lanes - 1) / 2, to: rows[0].top - pitch * 5, on: [[9.5, 5], [15, 6], [22, 8]] });
  rows.forEach((row, i) => leads.push({ bus: next(sizes[i]), lanes: sizes[i], main: 1 + (i % 2), to: middle(row), row: i }));
  leads.push({ bus: next(lanes), lanes, main: (lanes - 1) / 2, to: below + pitch * 3.5, on: [[11, -3.4], [17, -5], [24, -6]] });

  // To the left of the words they all turn down, side by side if there is room for that.
  const edge = rows[1].left;
  const apart = Math.max(12, pitch * 1.7);
  const roomy = edge - 48 - (rows.length - 2) * apart > 24;
  const column = (row: number) => (roomy ? edge - 48 - (rows.length - 1 - row) * apart : edge * 0.45);
  const limit = edge - 34;

  const through: Trace[] = [];
  const traces: Trace[] = [];
  const bent = bend(leads, pitch, start);
  bent.forEach(({ lead, lane, bus, target, bends, end }, n) => {
    const place = (Math.floor((lead.bus - origin.y) / pitch - (lead.lanes - 1) / 2 + lane) + 0.5) * pitch;
    const [turn, out] = fold(place, front);
    // There are more of them here than on the next sides: the outermost begin in a via.
    const starts = Math.abs(place) > lanes * 3 * pitch;
    const points = starts
      ? [{ x: origin.x - Math.min(Math.abs(place) + pitch, start - 0.3 * band), y: bus }]
      : [{ x: origin.x - turn[0], y: origin.y + turn[1] }, { x: origin.x - out[0], y: bus }];
    for (const [u, y] of bends) points.push({ x: origin.x - u, y });
    const common = { bundle: 100 + leads.indexOf(lead), delay: (lane * 3 + leads.indexOf(lead) * 2) % 5, starts };
    const scatter = noise(n * 7 + 2);
    const depth = Math.min(lane, lead.lanes - 1 - lane);

    if (lead.row === undefined) {
      let y = target;
      // The next bend waits until the whole bundle is through the first.
      const late = Math.max(0, Math.max(...bent.filter((other) => other.lead === lead).map((other) => other.end)) - (lead.on![0][0] - 1) * band);
      for (const [at, shift] of lead.on!) {
        const x = origin.x - at * band - late + Math.sign(shift) * (lead.main - lane) * pitch * corner;
        points.push({ x, y }, { x: x - Math.abs(shift) * band, y: y - shift * band });
        y -= shift * band;
      }
      points.push({ x: -width, y });
      const trace = { ...finish(points, depth < 2 ? (7 + depth * 5 + scatter * 7) * band : Infinity, width, height, band), ...common };
      // The columns are in the way of what would go on past them.
      const over = trace.points.findIndex(({ x }) => x < limit + 12);
      if (over > 0) {
        const [a, b] = [trace.points[over - 1], trace.points[over]];
        const x = limit + 12 + scatter * 40;
        if (a.x <= x) return;
        trace.points.splice(over, Infinity, { x, y: a.y + ((b.y - a.y) * (a.x - x)) / (a.x - b.x) });
        trace.via = true;
      }
      traces.push(trace);
      return;
    }

    // The name is of this board: there is nothing to connect to.
    const linked = lead.row > 0;
    const { gap, way } = pass(rows[lead.row]);
    if (lane !== lead.main) {
      if (Math.abs(lane - lead.main) > 1) {
        // There is no room for these between the headings, so they end before the bends.
        traces.push({ points: [...points.slice(0, 2), { x: origin.x - start + (0.1 + scatter * 0.9) * band, y: bus }], via: true, ...common });
        return;
      }
      // One on each side comes along for a bit.
      const room = origin.x - end - gap.right - pitch * 3;
      if (room < pitch * 2) return;
      points.push({ x: origin.x - end - pitch - room * (0.02 + scatter * 0.3), y: target });
      traces.push({ points, via: true, ...common });
      return;
    }
    const y = target;
    // A long name reaches past where its trace comes in: then there is no way back to the right of it.
    const { x: from } = tip(points);
    points.push(...(linked ? way : way.filter((point) => point.x < from)));
    const x = column(lead.row);
    points.push(...(linked ? wire([tip(points), { x, y }, { x, y: height + past }], 22).slice(1) : [{ x: limit, y }]));
    const trace = { points, via: !linked, gap, pads: linked ? padsOf(points, gap) : undefined, ...common };
    traces.push(trace);
    through[lead.row] = trace;
  });
  return { traces, through };
}

// The headings are below the portraits: their lanes run along the right edge.
const sidelane = ({ width, pitch, rows }: Front, row: number) => width - 13 - (rows.length - 1 - row) * Math.max(5, pitch);
function sidelanes(front: Front, origin: Point): { traces: Trace[]; through: Trace[] } {
  const { height, pitch, rows } = front;
  // On the left of the words each goes down next to the others.
  const edge = pass(rows[1]).gap.left - 8;
  const apart = Math.min(8, (edge - 5) / (rows.length - 2));
  const through = rows.map((word, row): Trace => {
    const y = (word.top + word.bottom) / 2;
    const x = sidelane(front, row);
    const under = origin.y + (rows.length - row - 0.5) * pitch;
    const { gap, way } = pass(word);
    const points = [...wire([{ x: origin.x, y: under }, { x: x - 1, y: under }, { x, y }, way[0]], 10), ...(row ? wire([way[1], { x: edge - (rows.length - 1 - row) * apart, y }, { x: edge - (rows.length - 1 - row) * apart, y: height + past }], 6) : [way[1]])];
    return { points, via: false, bundle: 100 + row, delay: row % 5, gap, pads: row ? padsOf(points, gap) : undefined };
  });
  return { traces: through.slice(), through };
}

const mix = (a: number[], b: number[], share: number) => a.map((value, i) => value + (b[i] - value) * share) as [number, number, number, number];
// From the core outwards.
const ramp: [number, [number, number, number, number]][] = [
  [0, [79, 207, 255, 0.3]],
  [0.42, [47, 146, 220, 0.17]],
  [1, [55, 139, 195, 0.11]],
];
const tone = (at: number) => {
  const i = at < ramp[1][0] ? 1 : 2;
  return mix(ramp[i - 1][1], ramp[i][1], clamp((at - ramp[i - 1][0]) / (ramp[i][0] - ramp[i - 1][0]), 0, 1));
};
/** Whether this part of a trace is between the two sides of a word. */
export const within = ({ x, y }: Point, gap?: Gap) => Boolean(gap && x > gap.left && x < gap.right && Math.abs(y - gap.y) < 1);

export function routeFront(front: Front): Cell {
  const { band, core, stacked, copy } = front;
  const reach = band * 12.5;
  const origin = { x: (core.left + core.right) / 2, y: core.top + (core.bottom - core.top) * 0.63 };
  const { traces, through } = (stacked ? sidelanes : headings)(front, origin);
  return {
    traces: [...burst(front, origin), ...traces],
    titles: {},
    lanes: through.slice(1),
    exits: [],
    origin,
    shade: ({ x, y }) => tone(Math.hypot(x - origin.x, y - origin.y) / reach),
    calm({ x, y }) {
      // Light passing behind the introduction would read as a line through the text.
      const [w, h] = [(copy.right - copy.left) * 0.72, (copy.bottom - copy.top) * 0.72];
      // On the left of it the same traces go on, just as dim.
      const away = Math.hypot(Math.max(0, x - (copy.left + copy.right) / 2) / w, (y - (copy.top + copy.bottom) / 2) / h);
      return x < -30 ? 0 : 1 - 0.8 * (1 - clamp((away - 0.55) / 0.45, 0, 1));
    },
  };
}

/* ---------- The other boards ---------- */

export const center = ({ left, top, right, bottom }: Box) => ({ x: (left + right) / 2, y: (top + bottom) / 2 });

/** Through a word, and up or down next to it. */
export const turned = (way: Point[], x: number, toward: -1 | 1, height: number, cut: number) =>
  [way[0], ...wire([way[1], { x, y: way[1].y }, { x, y: toward < 0 ? -past : height + past }], cut)];

/** Through the heading that leads back to where a board was opened from. It goes out next to the line of the name. */
export const backward = ({ gap: { left, y }, way }: ReturnType<typeof pass>, x: number, level: number) => {
  const turn = Math.min(left - 6, x + (level - y) / 2);
  return [...way, { x: turn, y }, { x: turn - level + y, y: level }, { x: -past, y: level }];
};

/** Where the way back is on the left of the headings, the others go up or down on the right of all these words. */
export const aside = (words: Box[]) => Math.max(...words.map((word) => pass(word).gap.right)) + 14;
/** Through a word from the left of it, and up or down next to it. */
const outward = ({ gap: { left, right, y }, way }: ReturnType<typeof pass>, x: number, toward: -1 | 1, height: number, cut: number): Pick<Trace, "points" | "gap" | "pads" | "open"> =>
  ({ points: turned([way[1], way[0]], x, toward, height, cut), gap: { left: left - 20, right, y }, pads: [0, right - left], open: true });

/** Adds the lines through the name, and those that fill the rest of the board. */
export function dress({ width, height, view, plan, solids, back, wire: [r, g, b] }: Board, grid: Grid, { traces, lanes, exits }: Pick<Cell, "traces" | "lanes" | "exits">, name: ReturnType<typeof pass>, rail: number, linked: boolean, cut: number, beside: Partial<Record<Side, number>> = {}): Cell {
  const { right, left, y } = name.gap;
  let bundle = traces.length;
  const titles: Cell["titles"] = {};
  const names = (["top", "bottom", ...(back === undefined ? [] : ["left"])] as Side[]).map((side): Trace => {
    const x = beside[side];
    if (x !== undefined) return (titles[side] = { ...outward(name, x, side === "top" ? -1 : 1, height, cut), via: false, bundle: bundle++, delay: 0 });
    const points = side === "left" ? [...name.way, { x: -past, y }] : turned(name.way, rail, side === "top" ? -1 : 1, height, cut);
    return (titles[side] = linked
      ? { points, via: false, bundle: bundle++, delay: 0, gap: name.gap, pads: padsOf(points, name.gap) }
      : { points, via: false, bundle: bundle++, delay: 0, gap: { ...name.gap, right: right + 20 }, pads: [0, right - left], open: true });
  });
  // The others keep off all of that.
  for (const solid of solids) grid.block(solid, 40);
  for (const { points } of [...traces, ...names]) grid.occupy(points, 1, 4);
  strays(grid, width, height, view, plan, (points, group, via) => traces.push({ points, via, bundle: group, delay: ++bundle % 5, loose: true }));
  traces.push(...names);
  return { traces, titles, lanes, exits, origin: { x: right, y }, shade: () => [r, g, b, 0.34], calm: () => 1 };
}

/** Branches off the last of the `others` that a line gets to, instead of going over it. They all have the same start. */
function branched(points: Point[], others: Point[][]): Point[] {
  for (let i = points.length - 1; i > 0; i--) {
    const [a, b] = [points[i - 1], points[i]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    let best: { share: number; way: Point[] } | undefined;
    for (const other of others) {
      for (let n = 1; n < other.length; n++) {
        const [c, d] = [other[n - 1], other[n]];
        const [ex, ey] = [d.x - c.x, d.y - c.y];
        const turn = dx * ey - dy * ex;
        if (Math.abs(turn) < 0.01) continue;
        const share = ((c.x - a.x) * ey - (c.y - a.y) * ex) / turn;
        const along = ((c.x - a.x) * dy - (c.y - a.y) * dx) / turn;
        if (share < 0 || share > 1 || along < 0 || along > 1 || (best && best.share >= share)) continue;
        best = { share, way: [...other.slice(0, n), { x: a.x + dx * share, y: a.y + dy * share }] };
      }
    }
    if (best) return [...best.way, ...points.slice(i)].filter((p, n, all) => !n || !isAt(p, all[n - 1]));
  }
  return points;
}

export function routeBoard(board: Board): Cell {
  const { width, height, pitch, title, ways, links, solids, dock, monitor, brink, back } = board;
  const size = pitch;
  const grid = new Grid({ left: -size * 3, top: -size * 3, right: width + size * 3, bottom: height + size * 3 }, size);
  const far = width + past;
  const traces: Trace[] = [];
  let bundle = 0;
  const add = (points: Point[], rest: Partial<Trace> = {}) => {
    const trace: Trace = { points, via: false, bundle: bundle++, delay: bundle % 5, ...rest };
    traces.push(trace);
    return trace;
  };

  const clear = Math.max(6, size * 0.8);
  for (const solid of solids) grid.block(solid, clear);
  for (const { box, kind } of links) if (kind === "word" || kind === "way") grid.block({ ...box, left: box.left - 13, right: box.right + 13 }, clear);
  grid.block({ ...title, left: title.left - 13, right: title.right + 13 }, clear);
  if (brink !== undefined) grid.block({ left: brink, right: far, top: 0, bottom: height }, 4);

  // The headings lead up and down next to each other. With little room for that they share one line.
  const net = 1;
  const name = pass(title);
  const words = links.filter(({ kind }) => kind === "word").map(({ box }) => pass(box));
  // On the same lanes on every board, however large its name is.
  const beside = title.left - Math.min(widest, title.left / 2) - 20;
  const turns = ways.map((way, i) => ways.filter((other, n) => other === way && (way < 0 ? n < i : n > i)).length);
  const apart = clamp((beside - 14) / (Math.max(0, ...turns) + 1), 0, size * 1.6);
  const shared = apart < 6;
  const rail = shared ? Math.max(20, beside - 34) : beside - (Math.max(...turns) + 1) * apart;
  const cut = Math.min(16, (beside + 20 - rail) * 0.6);
  // The furthest one from the name turns first, and that of the name after all of them.
  const columns = ([-1, 1] as const).map((toward) => {
    const others = ways.flatMap((way, i) => (way === toward && i !== back ? [i] : [])).sort((a, b) => (b - a) * toward);
    const first = aside([title, ...links.filter((_, i) => ways[i] === toward).map(({ box }) => box)]);
    return new Map([...others, -1].map((i, n) => [i, first + n * Math.min(size * 1.6, 12)]));
  });
  const outside = back === undefined ? undefined : { top: columns[0].get(-1)!, bottom: columns[1].get(-1)! };
  const lanes: Cell["lanes"] = words.map(({ gap, way }, i) => outside && i !== back ? add([], outward({ gap, way }, columns[ways[i] < 0 ? 0 : 1].get(i)!, ways[i], height, 10)) :
    add(i === back ? backward({ gap, way }, shared ? rail : beside - turns[i] * apart, name.gap.y - size * 1.6) : turned(way, shared ? rail : beside - turns[i] * apart, ways[i], height, cut), { gap: { ...gap, right: gap.right + 20 }, pads: [0, gap.right - gap.left], open: true }));

  // Only the name of the board goes on to what is there, if that can be pointed at.
  const { right, y } = name.gap;
  const start: Port = { x: right, y, way: east };
  const linked = links.length > words.length;
  // From the closest one on. Others join them on the way.
  const near = links.map((_, i) => i).slice(words.length).sort((a, b) => Math.abs(center(links[a].box).y - start.y) - Math.abs(center(links[b].box).y - start.y));
  // Traces end in a via beside text, and go up to the legs of a part.
  const facing = (box: Box, text = false): Port => ({ x: box.left - (text ? 15 : 0), y: center(box).y, way: east });
  const below = ({ left, right, bottom }: Box): Port => ({ x: left + Math.min(26, (right - left) / 2), y: bottom, way: north });
  const plain = (points: Point[]) => points.map(({ x, y }) => ({ x, y }));
  /** Lines fan out from the name side by side, and all end in a level run. Where that gets too steep each turns up or down in a column of its own, and with even less room they share one. */
  const from = outside ? Math.max(outside.top, outside.bottom) + 4 : right;
  const fan = (ports: Port[]) => ports.map((port): Point[] => {
    const room = port.x - from;
    const last = port.x - clamp(room * 0.28, 16, 90);
    const rise = port.y - y;
    // The outermost ones above and below start right at the name.
    const slopeOf = (toward: number) => Math.max(1, Math.max(...ports.map((other) => (other.y - y) * toward)) / (last - from - 12));
    const slope = slopeOf(Math.sign(rise));
    if (Math.abs(rise) < 1) return plain([start, port]);
    if (last - from < 24 || Math.max(slopeOf(1), slopeOf(-1)) > 1.9) {
      // The furthest one up turns first, and those that go down after all of them.
      const order = ports.filter((other) => Math.abs(other.y - y) >= 1).sort((a, b) => Number(a.y > y) - Number(b.y > y) || Math.abs(b.y - y) - Math.abs(a.y - y));
      const step = Math.min(size * 1.6, (room - 44) / (order.length - 1 || 1));
      const x = from + room / 2 + (step < 9 ? 0 : (order.indexOf(port) - (order.length - 1) / 2) * step);
      return plain(wire([start, { x, y }, { x, y: port.y }, port], 12));
    }
    return plain([start, { x: last - Math.abs(rise) / slope, y }, { x: last, y: port.y }, port]);
  });

  if (monitor && dock) {
    // The name feeds the display. Each column of parts goes in at the bottom of it, and out on the right.
    const feed = facing(monitor);
    add(fan([{ ...feed, y: clamp(y, monitor.top + 30, monitor.bottom - 30) }])[0]);
    const out = center(monitor).y;
    const exit = [{ x: monitor.right + 8, y: out }, { x: far, y: out }];
    grid.occupy(exit, net + 2);
    const parts = near.filter((i) => links[i].kind === "part");
    const columns = [...new Set(parts.map((i) => Math.round(links[i].box.left)))].sort((a, b) => a - b);
    const spread = (dock.right - dock.left) / columns.length;
    for (const [n, left] of columns.entries()) {
      const column = parts.filter((i) => Math.round(links[i].box.left) === left);
      const [x, into] = [left - 20, dock.left + (n + 0.5) * spread];
      const between = (dock.bottom + Math.min(...column.map((i) => links[i].box.top))) / 2;
      for (const i of column) {
        const { y } = center(links[i].box);
        const points = wire([{ x: links[i].box.left, y }, { x, y }, { x, y: between }, { x: into, y: between }, { x: into, y: out }, exit[1]], 10);
        grid.occupy(points, net + 10 + n);
        lanes[i] = add(points);
      }
    }
  }
  const exits: Cell["exits"] = [];
  // To the words that a line goes through, or first to the part next to one.
  const passing = near.filter((i) => !monitor && (links[i].kind === "way" || links[i].opens));
  const ports = passing.map((i): Port => {
    const { box, kind, mark } = links[i];
    return kind === "way" ? { x: pass(box).gap.left, y: center(box).y, way: east } : facing(mark ?? box, !mark);
  });
  const ends = fan(ports);
  /** Buttons and titles in a row are on one line, one after the other. */
  const follows = (i: number) => {
    const [before, { box, kind }] = [links[i - 1], links[i]];
    return !passing.includes(i) && (kind === "button" || kind === "text") && before.kind === kind && before.box.right < box.left && Math.abs(center(before.box).y - center(box).y) < 24;
  };
  for (const i of near.filter((i) => !follows(i))) {
    const { box, kind, mark } = links[i];
    if (monitor && dock) {
      if (kind === "part") exits[i] = { ...lanes[i]!, points: [{ x: monitor.right + 8, y: center(monitor).y }, { x: far, y: center(monitor).y }] };
    } else if (kind === "way") {
      const { gap } = pass(box);
      const points = [...ends[passing.indexOf(i)], { x: gap.right, y: gap.y }, { x: brink!, y: gap.y }];
      lanes[i] = add(points, { gap, pads: padsOf(points, gap) });
      grid.occupy(points, net);
      // The other contacts of the same way out.
      for (const by of [-2, -1, 1, 2]) {
        const y = gap.y + by * size * 1.35;
        const reach = (brink! - gap.right) * (0.86 - Math.abs(by) * 0.26 + 0.18 * noise(i * 7 + by));
        const from = { x: brink! - reach, y };
        add([{ x: brink!, y }, from], { via: true });
        grid.occupy([{ x: brink!, y }, from], net);
      }
    } else if (passing.includes(i)) {
      // Through its name, and on to its own board on the right.
      const gap: Gap = { left: box.left - 15, right: box.right + 15, y: center(box).y };
      const points = ends[passing.indexOf(i)];
      if (mark) {
        // Out of sight under the part, and out of the leg of it next to the name.
        const inside = (mark.left + mark.right) / 2;
        points.push({ x: inside, y: tip(points).y }, { x: inside, y: gap.y }, { x: gap.left, y: gap.y });
      }
      points.push({ x: gap.right, y: gap.y }, { x: far, y: gap.y });
      lanes[i] = add(points, { gap, pads: padsOf(points, gap) });
      grid.occupy(points, net);
    } else {
      const isClear = kind !== "text" && !solids.some((solid) => solid.right < box.left && solid.left > right && solid.top < center(box).y && solid.bottom > center(box).y);
      const points = isClear ? fan([facing(box)])[0] : grid.route(start, kind === "text" ? [facing(box, true)] : [facing(box), below(box)], net);
      if (points) lanes[i] = add(branched(points, traces.filter((trace) => isAt(trace.points[0], start)).map((trace) => trace.points)), { via: kind === "text" });
    }
  }
  links.forEach(({ box, kind }, i) => {
    const before = lanes[i - 1];
    if (!before || !follows(i)) return;
    if (kind === "button") return void (lanes[i] = add([...plain(before.points), facing(box)]));
    // Through the title before it, and over to the height of this one.
    const { left, right } = links[i - 1].box;
    const end = facing(box, true);
    const gap: Gap = { left: left - 15, right: right + 15, y: tip(before.points).y };
    const [middle, step] = [(gap.right + end.x) / 2, (end.y - gap.y) / 2];
    const points = [...plain(before.points), { x: gap.right, y: gap.y }];
    Object.assign(before, { points, via: false, gap, pads: padsOf(points, gap) });
    lanes[i] = add([...points, ...(step ? [{ x: middle - Math.abs(step), y: gap.y }, { x: middle + Math.abs(step), y: end.y }] : []), plain([end])[0]], { via: true, gap });
  });

  for (const trace of traces) if (trace.points[0].x === right && trace.points[0].y === y) trace.starts = true;

  return dress(board, grid, { traces, lanes, exits }, name, rail, linked, cut, outside);
}

/* ---------- Doors ---------- */

/** On which side of its board a trace goes on to the next, if it does. */
function sideOf({ points }: Trace, width: number, height: number): Side | undefined {
  const { x, y } = tip(points);
  return x < 0 ? "left" : x > width ? "right" : y < 0 ? "top" : y > height ? "bottom" : undefined;
}
/** From a word or a part to one side of its board. Without a trace of its own to there, it is the one of the name. */
export function door(cell: Cell, link: number, side: Side, width: number, height: number): Trace | undefined {
  return [cell.exits[link], cell.lanes[link], cell.titles[side]].find((trace) => trace && sideOf(trace, width, height) === side);
}
/** The part of a trace after the word that it goes through. */
export function after({ points, gap }: Trace): Point[] {
  return gap ? points.slice(Math.max(...[gap.left, gap.right].map((x) => points.findIndex((point) => isAt(point, { x, y: gap.y }))))) : points;
}
