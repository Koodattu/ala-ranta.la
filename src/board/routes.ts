// Where the traces of the board run. Every screen is laid out the same way: they
// come out from behind what is on the right, and one lane of a bundle goes
// through each of the headings on the left and on to the place it names.
export type Point = { x: number; y: number };
export type Box = { left: number; top: number; right: number; bottom: number };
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
  /** Comes up from under the content, over this distance. */
  rise?: number;
};
export type Cell = {
  traces: Trace[];
  /** The lane through the heading of each place, by the number of the place. */
  lanes: Trace[];
  /** The lanes to the contacts at the edge of the board. */
  pins: Trace[];
  /** Where light comes out from. */
  origin: Point;
  /** Color and opacity of a trace at rest. */
  shade: (point: Point) => [number, number, number, number];
  /** How much light may show, so that text stays readable. */
  calm: (point: Point) => number;
};
export type Layout = {
  width: number;
  height: number;
  /** The unit of the bends, and the distance between lanes. */
  band: number;
  pitch: number;
  /** In the bundles around the portraits. */
  lanes: number;
  /** The place that this is, and the headings of all places. */
  place: number;
  rows: Box[];
  /** What the traces come out from behind: the portraits, or the content of a section. */
  core: Box;
  portraits: boolean;
  /** The core is above or below the headings instead of next to them. */
  stacked: boolean;
  /** Text that lies on top of the traces, away from the core. */
  copy?: Box;
  /** The button row under the headings. */
  below?: number;
  contacts: Point[];
};

const lanes = 5;
const corner = Math.SQRT2 - 1;
// Off the screen on the left, the lanes of the headings turn up or down in columns.
const aisle = 90;

// Repeatable scatter, so the board looks the same on every visit.
export function noise(seed: number) {
  const value = Math.sin((seed + 1) * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

const tip = (points: Point[]) => points[points.length - 1];
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Straight segments with their corners cut at 45°. */
function wire(points: Point[], cut = 16): Point[] {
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

/** The first stretch of a line. */
function cutAt(points: Point[], length: number): Point[] {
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

function burst({ width, height, band, pitch, lanes, stacked }: Layout, origin: Point): Trace[] {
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
        const points = [origin];
        const lineTo = (u: number) => points.push({ x: origin.x + dx * (vertical ? v : u), y: origin.y + dy * (vertical ? u : v) });
        // Finish fanning out behind the shoulders so the exposed runs stay parallel.
        lineTo(1.5 * band + v / 2);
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
        traces.push({ ...finish(points, depth < half ? cut : Infinity, width, height, band), bundle: sector * 3 + group, delay: (lane * 3 + group * 2 + sector) % 5 });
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
  // Out to the left there is only a little room before the aisle.
  if (end.x > 0) return { points: inside.points, via: false };
  return { points: [...inside.points, { x: -12 - noise(end.y) * 46, y: end.y }], via: true };
}

/* ---------- Around the content of a section ---------- */

// Bundles out of one side of a box, fanning out as they go.
function fan({ width, height, band, pitch }: Layout, core: Box, side: "top" | "right" | "bottom" | "left", from: number, to: number, count: number, seed: number): Trace[] {
  const flat = side === "top" || side === "bottom";
  const out = side === "top" || side === "left" ? -1 : 1;
  const edge = core[side];
  const middle = flat ? (core.left + core.right) / 2 : (core.top + core.bottom) / 2;
  const half = (flat ? core.right - core.left : core.bottom - core.top) / 2;
  return Array.from({ length: count }).flatMap((_, k) => {
    const center = from + ((k + 0.5) / count) * (to - from);
    const away = Math.min(1.4, Math.abs(center - middle) / half);
    const direction = center < middle ? -1 : 1;
    const bends = [[0.7 + 1.9 * (1 - away), 0.5 + 2.6 * away], [6.4 + 2 * (1 - away), 0.6 + 2.2 * away], [13 + 2 * (1 - away), 1 + 2 * away], [21, 1 + 3 * away]];
    return Array.from({ length: lanes }, (_, lane) => {
      const offset = (lane - 2) * pitch;
      let v = center + offset;
      const points: Point[] = [];
      const lineTo = (u: number) => points.push(flat ? { x: v, y: edge + out * u } : { x: edge + out * u, y: v });
      lineTo(-band);
      for (const [at, shift] of bends) {
        const u = at * band - direction * offset * corner;
        lineTo(u);
        v += direction * shift * band;
        lineTo(u + shift * band);
      }
      lineTo(width + height);
      const depth = Math.min(lane, 4 - lane);
      const cut = (3.4 + depth * 5 + noise(seed * 31 + k * 5 + lane) * 7) * band;
      return { ...finish(points, depth < 2 ? cut : Infinity, width, height, band), bundle: seed * 20 + k, delay: (lane * 3 + k * 2 + seed) % 5, rise: band * 2.4 };
    });
  });
}

/* ---------- Bundles that lead somewhere ---------- */

/** From the right of a word to the left of it. */
function pass(word: Box): { gap: Gap; way: Point[] } {
  const y = (word.top + word.bottom) / 2;
  const out = Math.max(13, (word.bottom - word.top) * 0.4);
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

const columnOut = (place: number, row: number, count: number, gap: number) => -aisle - (row > place ? count - 1 - row : row) * gap;
/** Where light comes in to a place: outside all of its own lanes that go the same way. */
const columnIn = (place: number, fromAbove: boolean, count: number, gap: number) => -aisle - (fromAbove ? place : count - 1 - place) * gap;

// The headings are to the left of the core.
function headings(layout: Layout, origin: Point): Pick<Cell, "traces" | "lanes"> {
  const { width, height, band, pitch, lanes, rows, place, core, portraits, below } = layout;
  const middle = (row: Box) => (row.top + row.bottom) / 2;
  const leads: Lead[] = [];
  const count = rows.length;
  const start = (portraits ? 3.9 : 0.7) * band;
  if (portraits) {
    // A solid bus behind the portraits, as wide as what they cover.
    const outer = lanes;
    const sizes = rows.map((_, i) => (i ? lanes - 1 : 3) - (lanes > 5 && i ? 1 : 0));
    const total = sizes.reduce((sum, size) => sum + size, outer * 2);
    let at = -total / 2;
    const next = (size: number) => {
      at += size;
      return origin.y + (at - size / 2) * pitch;
    };
    leads.push({ bus: next(outer), lanes: outer, main: (outer - 1) / 2, to: rows[0].top - pitch * 5, on: [[9.5, 5], [15, 6], [22, 8]] });
    rows.forEach((row, i) => leads.push({ bus: next(sizes[i]), lanes: sizes[i], main: 1 + (i % 2), to: middle(row), row: i }));
    leads.push({ bus: next(outer), lanes: outer, main: (outer - 1) / 2, to: (below ?? rows[count - 1].bottom) + pitch * 3.5, on: [[11, -3.4], [17, -5], [24, -6]] });
  } else {
    // Fanned out, as far as there is room to bend before the longest word.
    const steps = rows.map((_, i) => i - (count - 1) / 2);
    const fanned = Math.min(band * 0.42, ...rows.map(({ right }, i) => Math.max(0, core.left - right - 34 - start - pitch * 3 * corner) / Math.abs(steps[i] || 1)));
    rows.forEach((row, i) => leads.push({ bus: middle(row) + steps[i] * fanned, lanes: 3, main: 1, to: middle(row), row: i }));
  }

  const edge = portraits ? origin.x : core.left;
  const through: Trace[] = [];
  const traces: Trace[] = [];
  const apart = pitch * 1.7;
  const bent = bend(leads, pitch, start, !portraits);
  bent.forEach(({ lead, lane, bus, target, bends, end }, n) => {
    const points = portraits
      ? [origin, { x: origin.x - 1.5 * band - Math.abs(bus - origin.y) / 2, y: bus }]
      : [{ x: edge + band, y: bus }];
    for (const [u, y] of bends) points.push({ x: edge - u, y });
    const common = { bundle: 100 + leads.indexOf(lead), delay: (lane * 3 + leads.indexOf(lead) * 2) % 5, rise: portraits ? 0 : band * 2.4 };
    const scatter = noise(n * 7 + place * 3 + 2);
    const depth = Math.min(lane, lead.lanes - 1 - lane);

    if (lead.row === undefined) {
      let y = target;
      // The next bend waits until the whole bundle is through the first.
      const late = Math.max(0, Math.max(...bent.filter((other) => other.lead === lead).map((other) => other.end)) - (lead.on![0][0] - 1) * band);
      for (const [at, shift] of lead.on!) {
        const x = edge - at * band - late + Math.sign(shift) * (lead.main - lane) * pitch * corner;
        points.push({ x, y }, { x: x - Math.abs(shift) * band, y: y - shift * band });
        y -= shift * band;
      }
      points.push({ x: -width, y });
      traces.push({ ...finish(points, depth < 2 ? (7 + depth * 5 + scatter * 7) * band : Infinity, width, height, band), ...common });
      return;
    }

    // Home is where the name is: there is nothing to connect to.
    const linked = !portraits || lead.row > 0;
    const { gap, way } = pass(rows[lead.row]);
    if (lane !== lead.main) {
      if (Math.abs(lane - lead.main) > 1) {
        // There is no room for these between the headings, so they end before the bends.
        traces.push({ points: [...points.slice(0, 2), { x: edge - start + (0.1 + scatter * 0.9) * band, y: bus }], via: true, ...common });
        return;
      }
      // One on each side comes along for a bit.
      const room = edge - end - gap.right - pitch * 3;
      if (room < pitch * 2) return;
      points.push({ x: edge - end - pitch - room * (portraits ? 0.02 + scatter * 0.3 : 0.1 + scatter * 0.6), y: target });
      traces.push({ points, via: true, ...common });
      return;
    }
    const y = target;
    const x = columnOut(place, lead.row, count, apart);
    // A long name reaches past where its trace comes in: then there is no way back to the right of it.
    const { x: from } = tip(points);
    points.push(...(linked ? way : way.filter((point) => point.x < from)));
    if (lead.row === place) points.push({ x: -8, y });
    else points.push(...wire([tip(points), { x, y }, { x, y: lead.row > place ? height : 0 }], 22).slice(1));
    const trace = { points, via: false, gap, pads: linked ? padsOf(points, gap) : undefined, ...common };
    traces.push(trace);
    through[lead.row] = trace;
    // Company for the lane on the other side of the word.
    for (const side of [-1, 1]) {
      const wide = rows[lead.row].left;
      if (wide < 90 || noise(lead.row * 5 + side + place * 11) < 0.42) continue;
      const away = noise(lead.row * 9 + side * 2 + place);
      traces.push({ points: [{ x: -14 - away * 40, y: y + side * pitch }, { x: wide * (0.28 + away * 0.5), y: y + side * pitch }], via: true, ...common, rise: 0 });
    }
  });
  return { traces, lanes: through };
}

// The headings are above or below the core: their lanes run along the right edge.
function sidelanes({ width, height, pitch, rows, place, core, portraits }: Layout, origin: Point): Pick<Cell, "traces" | "lanes"> {
  const apart = pitch * 1.7;
  const step = Math.max(5, pitch);
  const through = rows.map((word, row): Trace => {
    const y = (word.top + word.bottom) / 2;
    const nested = portraits ? row : rows.length - 1 - row;
    const x = width - 13 - (rows.length - 1 - nested) * step;
    const start = portraits
      ? [origin, { x: origin.x + (x - origin.x) * 0.5, y: core.bottom - 26 - nested * step }, { x: x - 1, y: core.bottom - 26 - nested * step }]
      : [{ x, y: core.top + 14 }];
    const column = columnOut(place, row, rows.length, apart);
    const out = row === place ? [{ x: -8, y }] : [{ x: column, y }, { x: column, y: row > place ? height : 0 }];
    const { gap, way } = pass(word);
    const points = [...wire([...start, { x, y }, way[0]], 10), ...way.slice(1), ...wire([tip(way), ...out], 10).slice(1)];
    return { points, via: false, bundle: 100 + row, delay: row % 5, gap, pads: !portraits || row ? padsOf(points, gap) : undefined, rise: portraits ? 0 : 44 };
  });
  return { traces: through.slice(), lanes: through };
}

/* ---------- A whole screen ---------- */

const mix = (a: number[], b: number[], share: number) => a.map((value, i) => value + (b[i] - value) * share) as [number, number, number, number];
// From the core outwards.
const ramp: [number, [number, number, number, number]][] = [
  [0, [79, 207, 255, 0.3]],
  [0.42, [47, 146, 220, 0.17]],
  [1, [55, 139, 195, 0.085]],
];
const tone = (at: number) => {
  const i = at < ramp[1][0] ? 1 : 2;
  return mix(ramp[i - 1][1], ramp[i][1], clamp((at - ramp[i - 1][0]) / (ramp[i][0] - ramp[i - 1][0]), 0, 1));
};
const smooth = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
/** How much of a trace shows this far from its start, when it comes up from under the content. */
export const risen = (away: number, rise?: number) => (rise ? smooth((away - rise * 0.35) / (rise * 0.65)) : 1);
/** Whether this part of a trace is between the two sides of a word. */
export const within = ({ x, y }: Point, gap?: Gap) => Boolean(gap && x > gap.left && x < gap.right && Math.abs(y - gap.y) < 1);
const outside = ({ x, y }: Point, box: Box) => Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));

export function route(layout: Layout): Cell {
  const { band, pitch, core, rows, place, portraits, stacked, copy, contacts } = layout;
  const reach = band * 12.5;
  if (portraits) {
    const origin = { x: (core.left + core.right) / 2, y: core.top + (core.bottom - core.top) * 0.63 };
    const { traces, lanes } = (stacked ? sidelanes : headings)(layout, origin);
    return {
      traces: [...burst(layout, origin), ...traces],
      lanes,
      pins: [],
      origin,
      shade: ({ x, y }) => tone(Math.hypot(x - origin.x, y - origin.y) / reach),
      calm({ x, y }) {
        if (!copy) return 1;
        // Light passing behind the introduction would read as a line through the text.
        const [w, h] = [(copy.right - copy.left) * 0.72, (copy.bottom - copy.top) * 0.72];
        // On the left of it the same traces go on, just as dim.
        const away = Math.hypot(Math.max(0, x - (copy.left + copy.right) / 2) / w, (y - (copy.top + copy.bottom) / 2) / h);
        return 1 - 0.8 * (1 - clamp((away - 0.55) / 0.45, 0, 1));
      },
    };
  }

  const word = rows[place];
  const origin = { x: word.right + 10, y: (word.top + word.bottom) / 2 };
  const { traces, lanes } = (stacked ? sidelanes : headings)(layout, origin);
  const pins: Trace[] = [];
  if (!stacked) {
    const [first, last] = [rows[0].top - band * 1.6, rows[rows.length - 1].bottom + band * 1.6];
    const some = (from: number, to: number, most: number) => clamp(Math.floor((to - from) / (pitch * 8)), 0, most);
    const [w, h] = [core.right - core.left, core.bottom - core.top];
    traces.push(...fan(layout, core, "top", core.left + w * 0.03, core.right - w * 0.03, some(0, w, 9), 1));
    traces.push(...fan(layout, core, "right", core.top + h * 0.04, core.bottom - h * 0.04, some(0, h, 7), 2));
    if (first > core.top) traces.push(...fan(layout, core, "left", core.top, first, some(core.top, first, 4), 3));
    if (last < core.bottom) traces.push(...fan(layout, core, "left", last, core.bottom, some(last, core.bottom, 4), 4));
    if (!contacts.length) traces.push(...fan(layout, core, "bottom", core.left + w * 0.03, core.right - w * 0.03, some(0, w, 9), 5));
  }
  if (contacts.length) {
    // One lane of each bundle ends in a contact at the edge of the board.
    const middle = (core.left + core.right) / 2;
    const wide = Math.min(core.right - core.left, contacts[contacts.length - 1].x - contacts[0].x) * 1.08;
    const leads = contacts.map((contact, i): Lead => ({ bus: middle + ((i + 0.5) / contacts.length - 0.5) * wide, lanes: stacked ? 3 : 5, main: stacked ? 1 : 2, to: contact.x }));
    for (const { lead, lane, bus, target, bends, end } of bend(leads, pitch, 6)) {
      const contact = contacts[leads.indexOf(lead)];
      const main = lane === lead.main;
      const room = contact.y - core.bottom - end;
      const points = [{ x: bus, y: core.bottom - band }, ...bends.map(([u, x]) => ({ x, y: core.bottom + u }))];
      const stop = main ? contact.y + 2 : core.bottom + end + Math.max(4, room * (0.2 + 0.5 * noise(lane * 3 + lead.to)));
      if (!main && stop > contact.y - 12) continue;
      points.push({ x: target, y: stop });
      const trace = { points, via: !main, bundle: 200 + leads.indexOf(lead), delay: lane % 5, rise: band * 2.4 };
      traces.push(trace);
      if (main) pins.push(trace);
    }
  }
  return {
    traces,
    lanes,
    pins,
    origin,
    shade: (point) => tone(0.3 + outside(point, core) / reach),
    calm: () => 1,
  };
}

/* ---------- From one place to another ---------- */

// Pairs up two rows of ends in order, so that nothing has to cross, with as little sideways travel as possible.
function match(a: Point[], b: Point[]): [Point, Point][] {
  if (a.length > b.length) return match(b, a).map(([x, y]) => [y, x]);
  const cost = a.map(() => b.map(() => Infinity));
  a.forEach((from, i) => b.forEach((to, j) => {
    const before = !i ? 0 : j ? cost[i - 1][j - 1] : Infinity;
    cost[i][j] = Math.min(j ? cost[i][j - 1] : Infinity, before + Math.abs(from.x - to.x));
  }));
  const pairs: [Point, Point][] = [];
  for (let i = a.length - 1, j = b.length - 1; i >= 0 && j >= 0; j--) {
    if (j && cost[i][j] === cost[i][j - 1]) continue;
    pairs.unshift([a[i--], b[j]]);
  }
  return pairs;
}

// Lanes side by side: those that go the furthest in one direction turn first, so none has to cross.
function levels(pairs: [Point, Point][], margin: number) {
  const level = pairs.map(() => 0);
  for (const forward of [true, false]) {
    const order = pairs.map((_, i) => i).filter((i) => pairs[i][1].x > pairs[i][0].x === forward);
    if (forward) order.reverse();
    order.forEach((i, n) => {
      for (const j of order.slice(0, n)) {
        const [low, high] = [
          Math.max(Math.min(pairs[i][0].x, pairs[i][1].x), Math.min(pairs[j][0].x, pairs[j][1].x)),
          Math.min(Math.max(pairs[i][0].x, pairs[i][1].x), Math.max(pairs[j][0].x, pairs[j][1].x)),
        ];
        if (low < high + margin) level[i] = Math.max(level[i], level[j] + 1);
      }
    });
  }
  return level;
}

/** The part of the board between two places, one `distance` above the other, and the trace that leads from one to the other. */
export function between(from: Cell, to: Cell, a: Layout, b: Layout, distance: number): { traces: Trace[]; path: Point[] } {
  const { width, height, pitch } = a;
  const down = distance > 0;
  const count = a.rows.length;
  const gap = pitch * 1.7;
  // From the first place to the second, whichever is on top.
  const [start, end] = down ? [height, distance] : [0, distance + height];
  const ahead = down ? 1 : -1;
  const ends = (cell: Cell, edge: number, y: number) => cell.traces
    .filter(({ via, points }) => !via && Math.abs(tip(points).y - edge) < 1)
    .map(({ points }) => ({ x: tip(points).x, y }))
    .sort((p, q) => p.x - q.x);
  const outs = ends(from, down ? height : 0, start);
  const ins = ends(to, down ? 0 : height, end);
  const lane = from.lanes[b.place];
  const leaves = tip(lane.points).x;
  const enters = columnIn(b.place, down, count, gap);
  const passing = outs.filter(({ x }) => x < leaves - 1);
  const pairs: [Point, Point][] = [
    ...passing.map((point, i): [Point, Point] => [point, { x: enters - (passing.length - i) * gap, y: end }]),
    [{ x: leaves, y: start }, { x: enters, y: end }],
    ...match(outs.filter(({ x }) => x > leaves + 1), ins),
  ];
  const level = levels(pairs, pitch * 2);
  const deepest = Math.max(1, ...level);
  const street = Math.abs(end - start);
  const space = Math.min(pitch * 1.4, (street - 60) / deepest);
  const crossing = pairs.map(([p, q], i) => {
    const y = start + ahead * (street / 2 + (level[i] - deepest / 2) * space);
    return wire([p, { x: p.x, y }, { x: q.x, y }, q], 30);
  });

  const traces: Trace[] = [];
  const add = (points: Point[], via = false) => traces.push({ points, via, bundle: 0, delay: 0 });
  const far = down ? distance + height : distance;
  crossing.forEach((points, i) => {
    if (i === passing.length) return;
    add(i < passing.length ? [...points, { x: tip(points).x, y: far }] : points);
  });
  // What has nothing across the street from it ends there.
  for (const [ends, edge, toward] of [[outs, 0, ahead], [ins, 1, -ahead]] as const) {
    for (const point of ends) {
      if (pairs.some((pair) => pair[edge] === point) || Math.abs(point.x - leaves) < 1 && !edge) continue;
      add([point, { x: point.x, y: point.y + toward * (16 + noise(point.x) * 34) }], true);
    }
  }
  // Traces that pass both places by.
  const [top, bottom] = [Math.min(0, distance), Math.max(0, distance) + height];
  const left = Math.min(enters, -aisle - (count - 1) * gap) - (passing.length + 4) * gap;
  for (let k = 0; left - k * pitch * 7.4 > -width * 0.62; k++) {
    for (let n = 0; n < lanes; n++) {
      const x = left - k * pitch * 7.4 - n * pitch;
      const points = [{ x, y: top }];
      for (let y = top + height * (0.35 + 0.2 * noise(k)), side = k % 2 ? 1 : -1, i = 0; y < bottom; y += height * 0.62, side *= -1, i++) {
        // All of them shift together, so that none meet.
        const shift = (i % 2 ? 1 : -1) * pitch * 2.2;
        const at = y + n * pitch * corner * Math.sign(shift);
        points.push({ x: tip(points).x, y: at }, { x: tip(points).x + shift, y: at + Math.abs(shift) });
      }
      const depth = Math.min(n, 4 - n);
      const whole = [...points, { x: tip(points).x, y: bottom }];
      if (depth === 2 || noise(k * 5 + n) > 0.6) add(whole);
      else add(cutAt(whole, (bottom - top) * (0.2 + 0.6 * noise(k * 9 + n))), true);
    }
  }

  // The way itself: out of the heading here, and in through the one there.
  const beyond = ({ points, gap }: Trace) => points.findIndex((point) => isAt(point, { x: gap!.left, y: gap!.y }));
  const own = lane.points.slice(beyond(lane));
  const inside = to.lanes[b.place];
  const rest = inside.points.slice(0, beyond(inside)).reverse();
  const { left: x, y: high } = inside.gap!;
  const entry = wire([{ x: enters, y: end }, { x: enters, y: distance + high }, { x, y: distance + high }], 22);
  // On the screen, the lane is the one that is already there.
  add([tip(crossing[passing.length]), ...entry.slice(1, -1), { x: -8, y: distance + high }]);
  return { traces, path: [...own, ...crossing[passing.length].slice(1), ...entry.slice(1), ...rest.map((point) => ({ x: point.x, y: point.y + distance }))] };
}
