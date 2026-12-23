// The circuitry that a board has besides its own: a few long lines with room around
// them, that come in over an edge and go out over another, or end in vias. They
// never touch what is on the board.
import { east, north, south, west, type Grid, type Point, type Port } from "./router";
import { cutAt, lengthOf, noise, shifted, type Side } from "./routes";

/** From one edge to another, in shares of the screen. */
export type Run = { from: [Side, number]; to: [Side, number]; lanes: number };
/** What makes a board a different one. */
export type Plan = {
  runs: Run[];
  /** The most lines next to each other in what fills the rest, and how much of that runs on over another edge. */
  lanes: number;
  through: number;
  seed: number;
};

const past = 8;
/** The room around each, in cells. */
const air = 6;

export function strays(grid: Grid, width: number, height: number, view: number, plan: Plan, add: (points: Point[], group: number, via: boolean) => void) {
  const { size } = grid;
  let [next, net, left] = [plan.seed * 97, 1000, Math.max(3, Math.round((width * height) / 2.4e5))];
  const random = () => noise(next++);

  // There is no way around outside of the edges.
  const rim = { left: -size * 3, top: -size * 3, right: width + size * 3, bottom: height + size * 3 };
  for (const side of [{ right: -1 }, { bottom: -1 }, { left: width + size / 2 }, { top: height + size / 2 }]) grid.block({ ...rim, ...side });
  const isIn = ({ x, y }: Point) => x > size && y > size && x < width - size && y < height - size;
  const isOpen = (points: Point[]) => points.every((b, i) => {
    if (!i) return true;
    const a = points[i - 1];
    const count = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / size);
    for (let n = 0; n <= count; n++) {
      const point = { x: a.x + ((b.x - a.x) * n) / count, y: a.y + ((b.y - a.y) * n) / count };
      if (isIn(point) && !grid.isFree(point)) return false;
    }
    return true;
  });
  const onEdge = (side: Side, at: number): Port => ({
    top: { x: at, y: -past, way: south }, bottom: { x: at, y: height + past, way: north },
    left: { x: -past, y: at, way: east }, right: { x: width + past, y: at, way: west },
  })[side];
  const inward = ({ x, y, way }: Port, by: number): Point => (way === east ? { x: x + by, y } : way === west ? { x: x - by, y } : way === south ? { x, y: y + by } : { x, y: y - by });

  function lay(from: Port, to: Port | Point, most: number, detour: number) {
    const leaves = "way" in to;
    if (!grid.isFree(inward(from, past + size * 1.5)) || !grid.isFree(leaves ? inward(to, past + size * 1.5) : to)) return;
    const first = grid.route(from, [leaves ? { ...to, way: (to.way + 4) & 7 } : to], ++net, { strict: true, detour });
    if (!first || lengthOf(first) < size * 16) return;
    const lanes = [first];
    for (const by of [1.7, -1.7]) {
      const points = lanes.length < most && shifted(first, by * size);
      if (points && isOpen(points)) lanes.push(points);
    }
    left--;
    lanes.forEach((points, i) => {
      add(leaves ? points : cutAt(points, lengthOf(points) - (i * 3 + random() * 1.5) * size), net, !leaves);
      grid.occupy(points, net, air);
    });
  }

  const at = ([side, share]: [Side, number]) => onEdge(side, share * (side === "top" || side === "bottom" ? width : view));
  for (const { from, to, lanes } of plan.runs) lay(at(from), at(to), lanes, 2);

  const edges: Side[] = ["top", "right", "bottom", "left"];
  const span = Math.min(view, width);
  for (let tries = left * 9; tries > 0 && left > 0; tries--) {
    const along = random() * 2 * (width + height);
    const side = along < width ? "top" : along < width + height ? "right" : along < width * 2 + height ? "bottom" : "left";
    const place = { top: along, right: along - width, bottom: along - width - height, left: along - width * 2 - height }[side];
    const start = onEdge(side, place);
    const lanes = 1 + Math.floor(random() * plan.lanes);
    const flat = side === "top" || side === "bottom";
    const reach = span * (0.2 + random() * 0.3);
    const aside = (random() * 2 - 1) * span * 0.6;
    if (random() < plan.through) {
      // Around the corner.
      const other = edges[(edges.indexOf(side) + (random() < 0.5 ? 1 : 3)) % 4];
      lay(start, onEdge(other, side === "top" || side === "left" ? reach : (flat ? height : width) - reach), lanes, 1.6);
    } else {
      const point = inward(start, reach);
      lay(start, flat ? { x: point.x + aside, y: point.y } : { x: point.x, y: point.y + aside }, lanes, 1.4);
    }
  }
}
