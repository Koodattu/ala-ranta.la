// Finds the way for a trace around everything that is on a board: along a grid,
// straight ahead or at 45°, never sharper, and next to the traces already there.
export type Point = { x: number; y: number };
export type Box = { left: number; top: number; right: number; bottom: number };

/** Eighths of a turn, clockwise from the right. */
export const [east, south, west, north] = [0, 2, 4, 6];
/** The end of a trace, and the direction that it goes in there. */
export type Port = Point & { way: number };

const steps = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
const solid = -1;

/** How far a trace goes straight from its end, in cells. */
const stub = 1.5;
/** What a bend costs, in cells. */
const turn = 1.6;

export class Grid {
  private readonly columns: number;
  private readonly rows: number;
  /** What is on each cell: nothing, something solid, or a trace of a net. */
  private readonly owner: Int16Array;
  private readonly cost: Float32Array;
  private readonly from: Int32Array;
  private readonly seen: Uint32Array;
  private readonly heap = new Heap();
  private run = 0;
  /** Which free cells are connected, until something is put on them. */
  private areas?: Int32Array;

  constructor(private readonly area: Box, readonly size: number) {
    this.columns = Math.ceil((area.right - area.left) / size);
    this.rows = Math.ceil((area.bottom - area.top) / size);
    this.owner = new Int16Array(this.columns * this.rows);
    this.cost = new Float32Array(this.owner.length * 8);
    this.from = new Int32Array(this.owner.length * 8);
    this.seen = new Uint32Array(this.owner.length * 8);
  }

  private column = (x: number) => Math.floor((x - this.area.left) / this.size);
  private row = (y: number) => Math.floor((y - this.area.top) / this.size);
  private cell({ x, y }: Point) {
    const [column, row] = [this.column(x), this.row(y)];
    return column < 0 || row < 0 || column >= this.columns || row >= this.rows ? -1 : row * this.columns + column;
  }
  private middle = (cell: number): Point => ({
    x: this.area.left + ((cell % this.columns) + 0.5) * this.size,
    y: this.area.top + (Math.floor(cell / this.columns) + 0.5) * this.size,
  });

  /** Nothing goes through here. */
  block({ left, top, right, bottom }: Box, margin = 0) {
    this.areas = undefined;
    for (let row = Math.max(0, this.row(top - margin)); row <= Math.min(this.rows - 1, this.row(bottom + margin)); row++) {
      for (let column = Math.max(0, this.column(left - margin)); column <= Math.min(this.columns - 1, this.column(right + margin)); column++) {
        this.owner[row * this.columns + column] = solid;
      }
    }
  }

  isFree = (point: Point) => this.owner[this.cell(point)] === 0;

  /** Marks where a line is and some cells around it, so that others keep off it. */
  occupy(points: Point[], net: number, around = 0) {
    this.areas = undefined;
    points.forEach((b, i) => {
      if (!i) return;
      const a = points[i - 1];
      const count = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / this.size / (around || 0.5)) || 1;
      for (let n = 0; n <= count; n++) {
        const cell = this.cell({ x: a.x + ((b.x - a.x) * n) / count, y: a.y + ((b.y - a.y) * n) / count });
        for (let dy = -around; cell >= 0 && dy <= around; dy++) {
          for (let dx = -around; dx <= around; dx++) {
            const [column, row] = [(cell % this.columns) + dx, Math.floor(cell / this.columns) + dy];
            const at = row * this.columns + column;
            if (column >= 0 && row >= 0 && column < this.columns && row < this.rows && this.owner[at] !== solid) this.owner[at] = net;
          }
        }
      }
    });
  }

  private areasOf() {
    const { columns, owner } = this;
    // Each free cell points at one before it that it is connected to, and the first of an area at itself.
    const areas = new Int32Array(owner.length).fill(-1);
    const rootOf = (cell: number) => {
      while (areas[cell] !== cell) cell = areas[cell] = areas[areas[cell]];
      return cell;
    };
    for (let cell = 0, column = 0; cell < owner.length; cell++, column = column + 1 === columns ? 0 : column + 1) {
      if (owner[cell]) continue;
      areas[cell] = cell;
      const join = (other: number) => {
        if (other < 0 || areas[other] < 0) return;
        const a = rootOf(cell);
        const b = rootOf(other);
        if (a !== b) areas[Math.max(a, b)] = Math.min(a, b);
      };
      const above = cell - columns;
      if (column) join(cell - 1);
      join(above);
      // Next to a free one above, the diagonals are connected already.
      if (above >= 0 && areas[above] >= 0) continue;
      if (column) join(above - 1);
      if (column + 1 < columns) join(above + 1);
    }
    for (let cell = 0; cell < areas.length; cell++) if (areas[cell] >= 0) areas[cell] = areas[areas[cell]];
    return areas;
  }
  /** Whether there can be a way over free cells. To find out by looking for one takes long, when there is none. */
  private connects(a: number, b: number) {
    const { columns } = this;
    const areas = (this.areas ??= this.areasOf());
    const [dx, dy] = [Math.abs((a % columns) - (b % columns)), Math.abs(((a / columns) | 0) - ((b / columns) | 0))];
    if (Math.max(dx, dy) < 2) return true;
    // The ends themselves may be taken.
    const around = (cell: number) => [-1, 0, 1].flatMap((row) => [-1, 0, 1].map((column) => areas[cell + row * columns + column])).filter((area) => area >= 0);
    const there = around(b);
    return around(a).some((area) => there.includes(area));
  }

  /**
   * From one port to another, or to any of several. Traces of the same net may join. Crossing
   * another one is a last resort, or not allowed at all when `strict`. Without a way that is at most
   * `detour` times as long as a straight one there is none.
   */
  route(start: Port, ends: (Port | Point)[], net: number, { strict = false, detour = Infinity } = {}): Point[] | undefined {
    const { columns, rows, owner, cost, from, seen, size } = this;
    const run = ++this.run;
    const ahead = (port: Port, by: number): Point => {
      const [x, y] = steps[port.way];
      return { x: port.x + x * by * size, y: port.y + y * by * size };
    };
    const first = this.cell(ahead(start, stub));
    const goals = ends.map((end) => ({ end, cell: this.cell("way" in end ? ahead(end, -stub) : end) })).filter(({ cell }) => cell >= 0);
    if (first < 0 || !goals.length || (strict && !goals.some(({ cell }) => this.connects(first, cell)))) return;
    // It is cheaper along what is there of the same net.
    const least = strict ? 1 : 0.72;
    const near = (x: number, y: number) => {
      let best = Infinity;
      for (const { cell } of goals) {
        const [a, b] = [Math.abs((cell % columns) - x), Math.abs(((cell / columns) | 0) - y)];
        best = Math.min(best, Math.max(a, b) + 0.414 * Math.min(a, b));
      }
      return best * least;
    };
    const startsAt = near(first % columns, (first / columns) | 0);
    const most = startsAt * detour + 8 * turn;

    const { heap } = this;
    heap.clear();
    const begin = first * 8 + start.way;
    seen[begin] = run;
    cost[begin] = 0;
    from[begin] = -1;
    heap.push(startsAt, begin);
    while (heap.size) {
      const state = heap.pop();
      const cell = state >> 3;
      const way = state & 7;
      const goal = goals.find((goal) => goal.cell === cell && (!("way" in goal.end) || goal.end.way === way));
      if (goal) {
        const cells: Point[] = [];
        for (let at = state; at >= 0; at = from[at]) cells.push(this.middle(at >> 3));
        const points = fit(cells.reverse(), start, goal.end);
        this.occupy(points, net);
        return points;
      }
      const x = cell % columns;
      const y = (cell / columns) | 0;
      // Straight ahead, or a bend to either side.
      for (let by = 0; by < 3; by++) {
        const next = (way + (by === 2 ? 7 : by)) & 7;
        const dx = steps[next][0];
        const dy = steps[next][1];
        const column = x + dx;
        const row = y + dy;
        if (column < 0 || row < 0 || column >= columns || row >= rows) continue;
        const to = row * columns + column;
        const there = owner[to];
        if (there === solid && !goals.some((goal) => goal.cell === to)) continue;
        // Two diagonals can cross between cells.
        const beside = dx && dy ? owner[y * columns + column] : 0;
        const crossing = (there > 0 && there !== net) || (beside > 0 && beside !== net && owner[row * columns + x] === beside);
        if (crossing && strict) continue;
        const total = cost[state] + (dx && dy ? 1.414 : 1) * (there === net ? 0.72 : 1) + (by ? turn : 0) + (crossing ? 30 : 0);
        const reached = to * 8 + next;
        if (seen[reached] === run && cost[reached] <= total) continue;
        const estimate = total + near(column, row);
        if (estimate > most) continue;
        seen[reached] = run;
        cost[reached] = total;
        from[reached] = state;
        heap.push(estimate, reached);
      }
    }
  }
}

/** Gives back the state with the lowest estimate first. */
class Heap {
  size = 0;
  private estimates = new Float64Array(1024);
  private states = new Int32Array(1024);

  clear() {
    this.size = 0;
  }

  push(estimate: number, state: number) {
    if (this.size === this.states.length) {
      const [estimates, states] = [this.estimates, this.states];
      (this.estimates = new Float64Array(this.size * 2)).set(estimates);
      (this.states = new Int32Array(this.size * 2)).set(states);
    }
    const { estimates, states } = this;
    let i = this.size++;
    while (i) {
      const up = (i - 1) >> 1;
      if (estimates[up] <= estimate) break;
      estimates[i] = estimates[up];
      states[i] = states[up];
      i = up;
    }
    estimates[i] = estimate;
    states[i] = state;
  }

  pop() {
    const { estimates, states } = this;
    const top = states[0];
    const size = --this.size;
    const estimate = estimates[size];
    let i = 0;
    for (;;) {
      let next = 2 * i + 1;
      if (next >= size) break;
      if (next + 1 < size && estimates[next + 1] < estimates[next]) next++;
      if (estimates[next] >= estimate) break;
      estimates[i] = estimates[next];
      states[i] = states[next];
      i = next;
    }
    estimates[i] = estimate;
    states[i] = states[size];
    return top;
  }
}

const same = (a: number, b: number) => Math.abs(a - b) < 0.01;

/** Only the corners of a line. */
function corners(points: Point[]) {
  return points.filter((p, i) => {
    const [a, b] = [points[i - 1], points[i + 1]];
    return !a || !b || !same((p.x - a.x) * (b.y - p.y), (p.y - a.y) * (b.x - p.x));
  });
}

/** Moves the first run of a line sideways, onto the port that it comes from. */
function join(points: Point[], port: Port) {
  const flat = port.way % 4 === 0;
  const [along, across] = flat ? (["x", "y"] as const) : (["y", "x"] as const);
  const shift = port[across] - points[0][across];
  if (points.length < 2) return [port, points[0]];
  // The corner slides along the diagonal after it.
  const corner = same(points[0][across], points[1][across]) ? 1 : 0;
  const next = points[corner + 1];
  if (!next) {
    const [a, b] = points;
    if (same(shift, 0)) return [port, b];
    // Straight all the way: step over in the middle.
    const middle = (port[along] + b[along]) / 2;
    const half = (Math.abs(shift) / 2) * Math.sign(b[along] - a[along]);
    return [port, { [along]: middle - half, [across]: port[across] }, { [along]: middle + half, [across]: b[across] }, b] as unknown as Point[];
  }
  const at = points[corner];
  const slope = (next[along] - at[along]) / (next[across] - at[across]);
  return [port, { [along]: at[along] + shift * slope, [across]: port[across] } as unknown as Point, ...points.slice(corner + 1)];
}

function fit(cells: Point[], start: Port, end: Port | Point) {
  let points = join(corners(cells), start);
  if ("way" in end) points = join(points.reverse(), { ...end, way: (end.way + 4) & 7 }).reverse();
  else points = [...points.slice(0, -1), points[points.length - 1]];
  return corners(points.map(({ x, y }) => ({ x, y })));
}
