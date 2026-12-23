// Where the traces run on a small screen. There is one board to a screen: the name of it, what is
// on it under that, and only the headings that are next to it. Each line still has its own way.
import { Grid } from "./router";
import { center, dress, padsOf, pass, past, turned, wire, type Board, type Cell, type Gap, type Point, type Trace } from "./routes";

/** The distance between lines next to each other. */
const step = 8;
/** Of the one through the name, from the left. The headings are next to it. */
const rail = 6;

export function routeSmall(board: Board): Cell {
  const { width, height, pitch, title, ways, links, solids, dock, monitor, brink, pager } = board;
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

  // Up or down from the left of each heading.
  let word = 0;
  links.forEach(({ box, kind }, i) => {
    if (kind === "word") {
      const { gap, way } = pass(box);
      lanes[i] = add(turned(way, gap.left - step, ways[word], height, 6), { gap: { ...gap, right: gap.right + 20 }, pads: [0, gap.right - gap.left], open: true });
    }
    if (kind === "word" || (kind === "hidden" && word < ways.length)) word++;
  });
  const of = (...kinds: string[]) => links.map((link, i) => ({ ...link, i })).filter(({ kind }) => kinds.includes(kind));

  if (monitor && dock) {
    // The name feeds the display from above, and every part is wired to it from below.
    const x = Math.min(right + 22, monitor.right - 24);
    add(wire([start, { x, y }, { x, y: monitor.top }], 8));
    const exit = [{ x: monitor.right + 8, y: center(monitor).y }, { x: far, y: center(monitor).y }];
    grid.occupy(exit, 3);
    // Those on the other pages go into the same sockets.
    const sockets = new Map<string, Trace>();
    const parts = of("part");
    const rows = [...new Set(parts.map(({ box }) => Math.round(box.top)))].sort((a, b) => a - b);
    for (const { box, i } of parts) {
      const [row, key] = [rows.indexOf(Math.round(box.top)), `${Math.round(box.left)} ${Math.round(box.top)}`];
      if (!sockets.has(key)) {
        // Those further down are further out, so that none cross.
        const x = box.left - 15 - row * (step - 1);
        const into = Math.max(x, dock.left + 10 + (rows.length - 1 - row) * (step + 1));
        const level = dock.bottom + 8 + (rows.length - 1 - row) * (step - 1);
        const { y } = center(box);
        sockets.set(key, add(wire([{ x: box.left, y }, { x, y }, ...(into > x ? [{ x, y: level }, { x: into, y: level }] : []), { x: into, y: exit[0].y }, exit[1]], 7)));
      }
      lanes[i] = sockets.get(key);
      exits[i] = { ...lanes[i]!, points: exit };
    }
  } else {
    // Side by side around the end of the name, back under it, and down next to what is on the board.
    const items = of("way", "part", "text").filter(({ kind, opens }) => kind === "way" || opens).sort((a, b) => a.box.top - b.box.top);
    const between = Math.min(step, (width - 12 - right - 12) / (items.length - 1 || 1));
    items.forEach(({ box, mark, kind, i }, n) => {
      const outer = items.length - 1 - n;
      const [turn, level] = [right + 12 + outer * between, title.bottom + 9 + outer * step];
      const gap: Gap = kind === "way" ? pass(box).gap : { left: box.left - 15, right: box.right + 15, y: center(box).y };
      // The first one goes straight down to where it ends, the next ones pass on the left of it.
      const first = mark ? center(mark).x : gap.left;
      const x = n ? (mark ? mark.left - 11 : gap.left - step) - (n - 1) * step : first;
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

  // Down on the right: to the buttons, and outside of that to the pages.
  const [maker] = of("part").filter(({ opens }) => !opens && !monitor);
  if (maker) lanes[maker.i] = add([start, { x: maker.box.left, y }]);
  const buttons = of("button").sort((a, b) => b.box.right - a.box.right);
  for (const { box, i } of buttons) lanes[i] = add(wire([start, { x: width - 9 - step, y }, { x: width - 9 - step, y: center(box).y }, { x: box.right, y: center(box).y }], 8));
  if (pager) {
    const from: Point = monitor ? { x: monitor.right + 8, y: monitor.bottom - 22 } : maker ? { x: maker.box.right + 7, y } : start;
    add(wire([from, { x: width - 9, y: from.y }, { x: width - 9, y: center(pager).y }, { x: pager.right, y: center(pager).y }], 8));
  }

  for (const trace of traces) if (trace.points[0].x === right && trace.points[0].y === y) trace.starts = true;
  // Around text that is turned there is no room for any others.
  const filled = pager ? { ...board, solids: [{ left: 0, top: 0, right: width, bottom: height }] } : board;
  return dress(filled, grid, { traces, lanes, exits }, name, rail, links.some(({ kind }) => kind !== "word" && kind !== "hidden") || Boolean(pager), 6);
}
