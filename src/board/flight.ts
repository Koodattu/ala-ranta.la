// A trip to another place, above or below. The camera swings over to the trace
// that leads there, goes along with the light in it, and is on its way to the
// middle of the next place before the light gets there. It is one single curve
// at one smoothly changing speed, always level with the board.
import type { Point } from "./routes";
import type { Pose } from "./scene";

export const duration = 1100;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
// Speeds up gently, slows down more gently.
const ease = (t: number) => {
  const s = clamp(t) ** 0.84;
  return s * s * s * (s * (s * 6 - 15) + 10);
};

export class Flight {
  private readonly lengths: number[] = [0];
  readonly length: number;
  /** When the light is at the heading of the next place, and when it goes out. */
  readonly landed: number;
  readonly arrival = duration * 0.84;
  private readonly marks: [number, number][];
  private readonly slopes: number[];

  /**
   * `distance` is how far down the next place is, and `swing` how far left the camera goes on the way.
   * `heading` is where the word is that the light gets to.
   */
  constructor(readonly path: Point[], private readonly distance: number, private readonly swing: number, heading: Point) {
    for (let i = 1; i < path.length; i++) this.lengths.push(this.lengths[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
    this.length = this.lengths[path.length - 1];

    // Along the way down the light keeps its height on the screen, a little ahead of the camera.
    const from = path[0].y;
    const passing = (y: number) => {
      const i = path.findIndex((point, n) => n > 0 && (point.y - y) * distance >= 0);
      const [a, b] = [path[i - 1], path[i]];
      return this.lengths[i - 1] + ((y - a.y) / (b.y - a.y || 1)) * (this.lengths[i] - this.lengths[i - 1]);
    };
    const down = (share: number) => passing(from + (heading.y - from) * share);
    const first = this.lengths[path.findIndex(({ y }) => Math.abs(y - from) > 2) - 1];
    const word = this.length - path.slice().reverse().reduce((sum, point, i, all) => (i && all[i].x > heading.x - 1 && Math.abs(point.y - heading.y) < 60 ? sum + Math.hypot(point.x - all[i - 1].x, point.y - all[i - 1].y) : sum), 0);
    const lead = ease(0.7);
    this.marks = [[0, 0], [0.17, first], ...[0.32, 0.44, 0.56, 0.7].map((t): [number, number] => [t, Math.max(first + 1, down(Math.min(0.995, ease(t) / lead)))]), [this.arrival / duration, this.length]];
    // Smooth through all of the marks, and never backwards.
    const steps = this.marks.slice(1).map(([t, s], i) => (s - this.marks[i][1]) / (t - this.marks[i][0]));
    this.slopes = this.marks.map((_, i) => {
      const [a, b] = [steps[i - 1], steps[i]];
      if (a === undefined) return b * 0.6;
      if (b === undefined) return a * 0.5;
      return a * b > 0 ? (2 * a * b) / (a + b) : 0;
    });
    this.landed = this.when(word);
  }

  pose(time: number): Pose {
    const share = ease(time / duration);
    const arc = Math.sin(Math.PI * share);
    return { x: -this.swing * arc, y: this.distance * share, zoom: 1 + 0.08 * arc * arc };
  }

  /** How far along the trace the light is. */
  reached(time: number) {
    const t = time / duration;
    const i = this.marks.findIndex(([at]) => at >= t);
    if (i < 0) return this.length;
    if (!i) return 0;
    const [[t0, s0], [t1, s1]] = [this.marks[i - 1], this.marks[i]];
    const span = t1 - t0;
    const u = (t - t0) / span;
    return s0 * (1 + 2 * u) * (1 - u) ** 2 + this.slopes[i - 1] * span * u * (1 - u) ** 2 + s1 * u * u * (3 - 2 * u) + this.slopes[i] * span * u * u * (u - 1);
  }

  /** When the light passes a distance along the trace. */
  when(length: number) {
    let [low, high] = [0, this.arrival];
    for (let i = 0; i < 14; i++) {
      const middle = (low + high) / 2;
      if (this.reached(middle) < length) low = middle;
      else high = middle;
    }
    return high;
  }

  at(time: number): Point {
    const distance = this.reached(time);
    let i = 1;
    while (i < this.path.length - 1 && this.lengths[i] < distance) i++;
    const [a, b] = [this.path[i - 1], this.path[i]];
    const share = (distance - this.lengths[i - 1]) / (this.lengths[i] - this.lengths[i - 1] || 1);
    return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
  }
}
