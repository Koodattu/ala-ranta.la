// A trip along a trace: a pulse of light runs ahead with the camera right above
// it, moving in a little closer on the way and always level with the board.
import type { Point } from "../circuit";

/** `x` and `y` are the point of the board in the middle of the screen. */
export type Pose = Point & { zoom: number };

const step = 8;
const settle = 420;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const smooth = (value: number, from: number, to: number) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, share: number) => a + (b - a) * share;

function blur(values: number[], radius: number) {
  const at = (i: number) => values[clamp(i, 0, values.length - 1)];
  let sum = 0;
  for (let i = -radius; i <= radius; i++) sum += at(i);
  return values.map((_, i) => {
    const mean = sum / (radius * 2 + 1);
    sum += at(i + radius + 1) - at(i - radius);
    return mean;
  });
}

export class Flight {
  readonly length: number;
  /** When the pulse gets there, and when the camera comes to rest. */
  readonly arrival: number;
  readonly duration: number;
  private readonly lengths: number[] = [0];
  private readonly poses: Pose[];

  constructor(readonly path: Point[], begin: Pose, end: Pose, screen: number) {
    for (let i = 1; i < path.length; i++) this.lengths.push(this.lengths[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
    this.length = this.lengths[path.length - 1];
    this.arrival = clamp(500 + (this.length / screen) * 130, 620, 1000);
    this.duration = this.arrival + settle;

    const times = Array.from({ length: Math.ceil(this.duration / step) + 1 }, (_, i) => Math.min(this.duration, i * step));
    const follow = times.map((time) => {
      const pulse = this.at(this.reached(time));
      const away = smooth(time, 0, this.arrival * 0.4);
      const home = smooth(time, this.arrival * 0.9, this.duration);
      return { x: mix(mix(begin.x, pulse.x, away), end.x, home), y: mix(mix(begin.y, pulse.y, away), end.y, home) };
    });
    // The pulse takes corners sharply; the camera rounds them.
    const soften = (values: number[]) => blur(blur(values, 4), 4);
    const x = soften(follow.map((point) => point.x));
    const y = soften(follow.map((point) => point.y));
    this.poses = times.map((time, i) => ({
      x: x[i],
      y: y[i],
      zoom: mix(mix(begin.zoom, 1.22, smooth(time, 0, this.arrival * 0.55)), end.zoom, smooth(time, this.arrival * 0.7, this.duration)),
    }));
  }

  /** How far along the trace the pulse is at a time. */
  reached(time: number) {
    const t = clamp(time / this.arrival, 0, 1);
    return this.length * (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2);
  }

  at(distance: number): Point {
    let i = 1;
    while (i < this.path.length - 1 && this.lengths[i] < distance) i++;
    const [a, b] = [this.path[i - 1], this.path[i]];
    const share = (distance - this.lengths[i - 1]) / (this.lengths[i] - this.lengths[i - 1] || 1);
    return { x: mix(a.x, b.x, share), y: mix(a.y, b.y, share) };
  }

  /** The stretch of trace between two distances, corners included. */
  between(from: number, to: number): Point[] {
    return [this.at(from), ...this.path.filter((_, i) => this.lengths[i] > from && this.lengths[i] < to), this.at(to)];
  }

  pose(time: number): Pose {
    const at = clamp(time / step, 0, this.poses.length - 1);
    const [a, b] = [this.poses[Math.floor(at)], this.poses[Math.ceil(at)]];
    return { x: mix(a.x, b.x, at % 1), y: mix(a.y, b.y, at % 1), zoom: mix(a.zoom, b.zoom, at % 1) };
  }
}
