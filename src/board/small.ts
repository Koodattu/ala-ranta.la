// Where the traces run on a small screen. There the name of a board is above what is on it, and
// the headings are on a board of their own. Each line still has its own way.
import { Grid } from "./router";
import { aside, backward, center, dress, padsOf, pass, past, turned, wire, type Board, type Box, type Cell, type Gap, type Point, type Trace } from "./routes";

/** The distance between lines next to each other. */
const step = 8;
/** Of the one through the name, from the left. The headings are next to it. */
export const rail = 4.5;
/** From there to the next one. */
const beside = rail + 6;

export function routeSmall(board: Board): Cell {
  const { width, height, view, pitch, title, links, solids, dock, monitor, brink } = board;
  const grid = new Grid({ left: -pitch * 3, top: -pitch * 3, right: width + pitch * 3, bottom: height + pitch * 3 }, pitch);
  for (const solid of [...solids, title, ...links.filter(({ kind }) => kind !== "hidden").map(({ box }) => box)]) grid.block({ ...solid, left: solid.left - 13, right: solid.right + 13 }, pitch);
  if (brink !== undefined) grid.block({ left: brink, right: width + past, top: 0, bottom: height }, 4);

  const traces: Trace[] = [];
  const add = (points: Point[], rest: Partial<Trace> = {}) => {
    const trace: Trace = { points, via: false, bundle: traces.length, delay: traces.length % 5, ...rest };
    traces.push(trace);
    return trace;
  };
  const lanes: Cell["lanes"] = [];
  const exits: Cell["exits"] = [];
  const far = width + past;
  const name = pass(title);
  const { right, y } = name.gap;
  const start = { x: right, y };

  const of = (...kinds: string[]) => links.map((link, i) => ({ ...link, i })).filter(({ kind }) => kinds.includes(kind));

  // Back to where the board was opened from.
  for (const { box, i } of of("word")) {
    const { gap, way } = pass(box);
    lanes[i] = add(backward({ gap, way }, gap.left - step, y - step * 1.5), { gap: { ...gap, right: gap.right + 20 }, pads: [0, gap.right - gap.left], open: true });
  }

  if (monitor && dock) {
    // The name feeds the display from above, and every part is wired to it from below.
    const x = Math.min(right + 22, monitor.right - 24);
    add(wire([start, { x, y }, { x, y: monitor.top }], 8));
    const exit = [{ x: monitor.right + 8, y: center(monitor).y }, { x: far, y: center(monitor).y }];
    for (const { box, i } of of("part")) {
      const [x, { y }] = [box.left - 20, center(box)];
      // Straight up, so that it still ends under the display when the parts are scrolled past that.
      lanes[i] = add(wire([{ x: box.left, y }, { x, y }, { x, y: exit[0].y }], 9));
      exits[i] = { ...lanes[i]!, points: exit };
    }
  } else {
    // Side by side around the end of the name, back under it, and down next to what is on the board.
    const items = of("way", "part", "text").filter(({ kind, opens }) => kind === "way" || opens).sort((a, b) => a.box.top - b.box.top);
    const between = Math.min(step, (width - 12 - right - 12) / (items.length - 1 || 1));
    items.forEach(({ box, mark, kind, i }, n) => {
      const outer = items.length - 1 - n;
      const [turn, level] = [right + 12 + outer * between, title.bottom + 9 + outer * step];
      const gap: Gap = kind === "way" ? pass(box).gap : { left: box.left - (mark ? 15 : 12), right: box.right + 15, y: center(box).y };
      // The first one goes straight down to where it ends, the next ones pass on the left of it.
      const first = mark ? center(mark).x : gap.left;
      const second = mark ? mark.left - 11 : gap.left;
      const x = n ? second - (n - (mark ? 1 : 0)) * Math.min(step, (second - beside) / (items.length - (mark ? 2 : 1) || 1)) : first;
      const at = mark ? center(mark).y : gap.y;
      const around = wire([start, { x: turn, y }, { x: turn, y: level }, { x, y: level }, ...(n ? [{ x, y: at }, { x: first, y: at }] : [{ x, y: gap.y }])], 8);
      const points = [...around, ...(mark ? [{ x: first, y: gap.y }, { x: gap.left, y: gap.y }] : []), { x: gap.right, y: gap.y }, { x: brink ?? far, y: gap.y }]
        .filter((p, i, all) => !i || Math.hypot(p.x - all[i - 1].x, p.y - all[i - 1].y) > 0.01);
      lanes[i] = add(points, { gap, pads: padsOf(points, gap) });
      // The other contacts of the same way out.
      if (kind === "way") for (const by of [-2, -1, 1, 2]) {
        const y = gap.y + by * pitch * 1.35;
        const from = { x: brink! - (brink! - gap.right) * (0.8 - Math.abs(by) * 0.24), y };
        add([{ x: brink!, y }, from], { via: true });
      }
    });
  }

  const [maker] = of("part").filter(({ opens }) => !opens && !monitor);
  if (maker) lanes[maker.i] = add([start, { x: maker.box.left, y }]);
  // Down on the right.
  const beyond = width - 12;
  for (const { box, i } of of("button")) lanes[i] = add(wire([start, { x: beyond, y }, { x: beyond, y: center(box).y }, { x: box.right, y: center(box).y }], 8));

  // On to the menu, which is over there.
  const over = add([maker ? { x: maker.box.right, y } : start, { x: far, y }]);

  for (const trace of traces) if (trace.points[0].x === right && trace.points[0].y === y) trace.starts = true;
  // Next to a long text there is no room for any others.
  const filled = height > view ? { ...board, solids: [{ left: 0, top: 0, right: width, bottom: height }] } : board;
  // What is below the name is in the way of that on the other side.
  const outside = board.back === undefined ? {} : { top: Math.min(beyond, aside([title, links[board.back].box])) };
  return { ...dress(filled, grid, { traces, lanes, exits }, name, rail, true, 6, outside), over };
}

/** The board with all the headings, to the right of the one that they are opened from. */
export type Menu = {
  height: number;
  /** The headings, and which of them the other board belongs to. */
  words: Box[];
  at: number;
  /** Where the other board ends, what leads over that edge, and where the line comes over that the word is on. */
  edge: number;
  from: number;
  ends: (Point & Pick<Trace, "loose">)[];
  wire: Board["wire"];
};

export function routeMenu({ height, words, at, edge, from, ends, wire: [r, g, b] }: Menu): Cell {
  const ways = words.map(pass);
  const first = ways[0].gap.left - 10;
  const { y: level } = ways[at].gap;
  // A small step is one slope, a larger one has two corners.
  const slope = Math.abs(from - level) < 24 ? Math.abs(from - level) / 2 : 0;
  const traces = ways.map(({ gap, way }, i): Trace => {
    // The one that you are at is on the line from there. The others go up and down next to each other.
    const turns = i < at ? i : words.length - 1 - i;
    const points = i === at ? [...way, ...wire([way[way.length - 1], { x: edge + 18 + slope, y: level }, { x: edge + 18 - slope, y: from }, { x: edge, y: from }], slope ? 0 : 8).slice(1)] : turned(way, first - turns * (step - 1), i < at ? -1 : 1, height, 8);
    return { points, via: false, bundle: i, delay: i % 5, gap: { ...gap, right: gap.right + 20 }, pads: [0, gap.right - gap.left], open: true };
  });
  const lanes = traces.slice();
  // Whatever else comes over from the board ends there. Where there is no room for rings, it fades out.
  const dense = new Map(ends.filter((end) => ends.some((other) => other !== end && Math.abs(other.y - end.y) < 14))
    .map(({ y }) => [y, (y - from) * (y - level) > 0 ? 60 : 12]));
  for (const { x, y, loose } of ends) traces.push({ points: [{ x, y }, { x: x + (dense.get(y) ?? 7), y }], via: !dense.has(y), bundle: traces.length, delay: 0, loose });
  const shade = ({ x, y }: Point): [number, number, number, number] => [r, g, b, dense.has(y) ? 0.2 * Math.max(0, 1 - (x - edge) / dense.get(y)!) : 0.34];
  return { traces, titles: {}, lanes, exits: [], origin: { x: edge, y: level }, shade, calm: () => 1 };
}
