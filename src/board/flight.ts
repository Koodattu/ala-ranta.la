// A trip from one board to another, wherever on the map that is. The camera goes
// straight there. Light goes along the traces in between, at a pace that keeps it
// on the screen.
import type { Point } from "./router";
import type { Pose } from "./scene";

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
/** Speeds up gently, slows down more gently. */
const ease = (t: number) => {
  const s = clamp(t) ** 0.8;
  return s * s * s * (s * (s * 6 - 15) + 10);
};
/** The light should be this far from the edges of the screen. Lines run down close to the sides of it. */
const [inset, beside] = [34, 6];
/** Into how many parts the trip and the path are cut, to find out how fast the light should go when. */
const [moments, places] = [48, 180];

export class Flight {
  private readonly lengths: number[] = [0];
  /** How far along the path the light is, at equal times until it arrives. */
  private readonly pace: number[];
  readonly length: number;
  readonly duration: number;
  /** The part of that when the camera moves. */
  private readonly travel: number;
  readonly arrival: number;

  /** The camera goes from one place on the map to another, while the light follows the `path`. It gets there a bit earlier, or later when it has a long way on the last board. */
  constructor(readonly path: Point[], private readonly from: Point, private readonly to: Point, width: number, height: number, late = false) {
    for (let i = 1; i < path.length; i++) this.lengths.push(this.lengths[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
    this.length = this.lengths[path.length - 1];
    this.travel = clamp(760 + Math.hypot(to.x - from.x, to.y - from.y) * 0.2, 940, 1550);
    this.duration = this.travel * (late ? 1.2 : 1);
    this.arrival = late ? this.duration : this.travel * 0.92;

    // Of all ways to get there in time: on the screen all along, and other than that as even as the camera.
    const spots = Array.from({ length: places + 1 }, (_, i) => this.on((this.length * i) / places));
    let costs = spots.map((_, i) => (i ? Infinity : 0));
    const steps: number[][] = [];
    for (let n = 1; n <= moments; n++) {
      const camera = this.pose((this.arrival * n) / moments);
      const pull = 0.3 + (ease(n / moments) - ease((n - 1) / moments)) * moments;
      const step: number[] = [];
      costs = spots.map(({ x, y }, i) => {
        const out = Math.max(0, beside - x + camera.x, x - camera.x - width + beside) + Math.max(0, inset - y + camera.y, y - camera.y - height + inset);
        let [least, best] = [Infinity, 0];
        for (let by = 0; by <= Math.min(i, 60); by++) {
          const cost = costs[i - by] + (by * by) / pull;
          if (cost < least) [least, best] = [cost, by];
        }
        step[i] = best;
        return least + out * out * 40;
      });
      steps.unshift(step);
    }
    let at = places;
    let pace = [places, ...steps.map((step) => (at -= step[at]))].reverse().map((place) => (place * this.length) / places);
    for (let round = 0; round < 4; round++) pace = pace.map((length, n, all) => (n && n < moments ? (all[n - 1] + length * 2 + all[n + 1]) / 4 : length));
    this.pace = pace;
  }

  /** On whole pixels, like scrolling. In between text is blurred, and jumps when the camera stops. */
  pose(time: number): Pose {
    const share = ease(time / this.travel);
    const at = (from: number, to: number) => (share < 1 ? from + Math.round((to - from) * share * devicePixelRatio) / devicePixelRatio : to);
    return { x: at(this.from.x, this.to.x), y: at(this.from.y, this.to.y) };
  }

  /** How far along the path the light is. */
  private reached(time: number) {
    const at = clamp(time / this.arrival) * moments;
    const n = Math.min(moments - 1, Math.floor(at));
    return this.pace[n] + (this.pace[n + 1] - this.pace[n]) * (at - n);
  }

  /** When the light passes a distance along the path. */
  when(length: number) {
    let [low, high] = [0, this.arrival];
    for (let i = 0; i < 14; i++) {
      const middle = (low + high) / 2;
      if (this.reached(middle) < length) low = middle;
      else high = middle;
    }
    return high;
  }

  /** Where that is. */
  private on(distance: number): Point {
    const i = Math.max(1, this.lengths.findIndex((length) => length >= distance - 0.001));
    const [a, b] = [this.path[i - 1], this.path[i]];
    const share = (distance - this.lengths[i - 1]) / (this.lengths[i] - this.lengths[i - 1] || 1);
    return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
  }

  at(time: number): Point {
    return this.on(this.reached(time));
  }
}
