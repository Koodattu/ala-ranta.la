export type Point = { x: number; y: number };
type Trace = {
  index: number;
  path: Path2D;
  points: Point[];
  via?: Point;
  start: Point;
  axis: Point;
  length: number;
  delay: number;
};

// Three bands from the centerline to the diagonal, mirrored around the photos.
// Each bend is [distance along the axis, sideways shift] in band widths.
type Pattern = [number, number][][];
const pattern: Pattern = [
  [[5.6, 1], [9, -1], [14, 1], [19, -1]],
  [[4.7, 2.5], [10, 2.5], [16, 2.5], [22, 2.5]],
  [[3.8, 4], [9, 5], [15, 6], [22, 8]],
];
// The same around a chip, for places without portraits to hide the fan behind.
const chipPattern: Pattern = [
  [[6.6, 1], [11, -1], [16, 2], [22, -2], [29, 2], [37, -2]],
  [[5.7, 2.5], [11, 3], [17, 3], [24, 4], [32, 4]],
  [[4.8, 4], [10, 5], [16, 6], [23, 8], [31, 8]],
];
const launchGroups = 5;

// Colors of the current. Cooling stops are ages in milliseconds: the head can
// move on while the glow at each point decays at the same rate on any length
// of line. Resting stops color the idle traces from the portrait outwards.
type Look = { cooling: [number, string][]; resting: [string, number][]; spark: string };
const looks: Record<string, Look> = {
  // Runs as hot as a cabin window and cools to the blue of the lake.
  ember: {
    cooling: [
      [0, "#fff3dc00"], [16, "#fff3dc"], [70, "#ffc46b"], [210, "#ff8a3cd0"], [520, "#d9566a80"],
      [1100, "#4f6fe05c"], [2300, "#1f62e02c"], [4200, "#0850c400"],
    ],
    resting: [["#ff9a55", 0.5], ["#c98a72", 0.24], ["#4a86c4", 0.08]],
    spark: "#ffb45c",
  },
  // Green into violet, like the northern lights by the lake.
  aurora: {
    cooling: [
      [0, "#eafff400"], [16, "#eafff4"], [70, "#8dffc9"], [240, "#2fe6a8cc"], [620, "#19a9c080"],
      [1200, "#5a63e85c"], [2400, "#4a3fd02c"], [4200, "#2a2ca800"],
    ],
    resting: [["#4df0b4", 0.34], ["#3fa5b8", 0.18], ["#5a78cc", 0.08]],
    spark: "#6dffc0",
  },
  // The site's own cyan.
  ice: {
    cooling: [
      [0, "#f5ffff00"], [16, "#f5ffff"], [80, "#7deeff"], [260, "#1fb4ffcc"], [700, "#1684ff80"],
      [1300, "#1670ff55"], [2400, "#1157e228"], [4200, "#0850c400"],
    ],
    resting: [["#4fcfff", 0.3], ["#2f92dc", 0.16], ["#378bc3", 0.08]],
    spark: "#58dcff",
  },
};
const choice = new URLSearchParams(location.search).get("intro") ?? "";
const look = Object.hasOwn(looks, choice) ? looks[choice] : looks.ice;
const coolTime = look.cooling[look.cooling.length - 1][0];

// Below the portrait, spread the bands into separate corridors. Keep their
// bends inside each margin even when the portrait is off-center.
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

// Repeatable scatter, so the board looks the same on every visit.
function noise(seed: number) {
  const value = Math.sin((seed + 1) * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

// Position on a trace at a distance along its axis.
function pointAt(points: Point[], axis: Point, distance: number) {
  const along = (p: Point) => (p.x - points[0].x) * axis.x + (p.y - points[0].y) * axis.y;
  const i = points.findIndex((p, n) => n > 0 && along(p) >= distance);
  if (i < 0) return;
  const [a, b] = [points[i - 1], points[i]];
  const share = (distance - along(a)) / (along(b) - along(a));
  return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, i };
}

// Position where a trace leaves a circle.
function pointOnCircle(points: Point[], o: Point, radius: number) {
  const i = points.findIndex(p => Math.hypot(p.x - o.x, p.y - o.y) >= radius);
  if (i < 1) return;
  const a = points[i - 1];
  const x = a.x - o.x;
  const y = a.y - o.y;
  const run = Math.hypot(points[i].x - a.x, points[i].y - a.y);
  const dx = (points[i].x - a.x) / run;
  const dy = (points[i].y - a.y) / run;
  const toward = x * dx + y * dy;
  const step = Math.sqrt(toward ** 2 - x ** 2 - y ** 2 + radius ** 2) - toward;
  return { x: a.x + dx * step, y: a.y + dy * step };
}

type Source = {
  /** The unit of the bends, and the distance between lanes. */
  band: number;
  pitch: number;
  /** How many lanes run side by side. */
  lanes: number;
  /** Half the side of the chip that the traces leave from the pins of. */
  chip?: number;
  /** Directions to leave free, as `sector` below. */
  skip?: number[];
};

export function routeBoard(width: number, height: number, origin: Point, { band, pitch, lanes, chip = 0, skip = [] }: Source, text: DOMRect[] = []) {
  const traces: Trace[] = [];
  let drawing = "";
  let pads = "";
  const widest = pitch * lanes * pattern.length;

  const down = [1, -1].map(dx => spread((dx > 0 ? width - origin.x : origin.x) / band, (height - origin.y) / band, dx));

  for (let sector = 0; sector < 8; sector++) {
    if (skip.includes(sector)) continue;
    const vertical = sector % 2 === 1;
    const dx = sector & 2 ? -1 : 1;
    const dy = sector & 4 ? -1 : 1;
    const axis = vertical ? { x: 0, y: dy } : { x: dx, y: 0 };
    const horizontalEdge = dx > 0 ? width - origin.x : origin.x;
    const verticalEdge = dy > 0 ? height - origin.y : origin.y;
    const end = vertical ? verticalEdge : horizontalEdge;
    const side = vertical ? horizontalEdge : verticalEdge;

    const bottom = !chip && vertical && dy > 0;
    const layout = chip ? chipPattern : bottom ? down[dx > 0 ? 0 : 1] : pattern;
    for (const [group, bends] of layout.entries()) {
      for (let lane = 0; lane < lanes; lane++) {
        const points = chip ? [] : [origin];
        const lineTo = (u: number, v: number) => {
          points.push({ x: origin.x + dx * (vertical ? v : u), y: origin.y + dy * (vertical ? u : v) });
        };

        const offset = (lane + 0.5) * pitch;
        let v = group * pitch * lanes + offset;
        let length = end;
        if (chip && v > side - 4) continue;
        if (chip) {
          // Out of the pins, then fanning out to the full distance between lanes.
          const pin = (v / widest) * chip * 0.9;
          const turn = Math.min(end, chip + 7 + (widest - v) * 0.35);
          lineTo(chip, pin);
          lineTo(turn, pin);
          if (turn + v - pin < end) lineTo(turn + v - pin, v);
          else v = pin + end - turn;
        } else {
          // Finish fanning out behind the shoulders so the exposed runs stay parallel.
          lineTo(1.5 * band + v / 2, v);
        }
        for (const [at, shift] of bends) {
          // Offset the corner by tan(22.5°) to keep the gap constant at 45°.
          const stagger = bottom ? 0 : (dx * 0.26 + dy * 0.13) * (group === 2 ? 0.5 : 1);
          const u = (at + stagger) * band - Math.sign(shift) * offset * (Math.SQRT2 - 1);
          if (u >= end) break;
          lineTo(u, v);
          const run = Math.abs(shift) * band;
          const toEdge = Math.min(end - u, shift > 0 ? side - v : Infinity);
          if (run >= toEdge) {
            length = u + toEdge;
            v += Math.sign(shift) * toEdge;
            break;
          }
          v += shift * band;
          lineTo(u + run, v);
        }
        lineTo(length, v);

        // Lanes leave the bundle from the outside in, each ending at a via, so
        // the board thins out with distance. The middle lane always runs on.
        const depth = Math.min(lane, lanes - 1 - lane);
        const scatter = noise(sector * 15 + group * 5 + lane);
        const cut = (chip ? 9 + depth * 11 + scatter * 26 : bottom ? 9 + depth * 22 + scatter * 34 : 6 + depth * 4.5 + scatter * 4.5) * band;
        let via: Point | undefined;
        if (depth < (lanes - 1) / 2 && cut < length - band) {
          length = cut;
          const end = pointAt(points, axis, cut - chip)!;
          via = { x: end.x, y: end.y };
          points.splice(end.i, Infinity, via);
        }

        let ring = "";
        let data = points.map(({ x, y }, i) => `${i ? "L" : "M"}${x} ${y}`).join("");
        if (via) {
          const r = pitch * 0.5;
          const { x, y } = via;
          // Stop at the ring, leaving the drill hole dark.
          const from = points[points.length - 2];
          const run = Math.hypot(x - from.x, y - from.y);
          const inset = Math.min(1, r / run);
          const rim = { x: x + (from.x - x) * inset, y: y + (from.y - y) * inset };
          data = data.replace(/L[^L]*$/, `L${rim.x} ${rim.y}`);
          ring = `M${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}`;
        }
        const delay = (lane * 3 + group * 2 + sector) % launchGroups;
        drawing += data;
        // Behind text a bright ring would look like a stray character.
        const { x = 0, y = 0 } = via ?? {};
        const hidden = text.some(r => x > r.left - pitch && x < r.right + pitch && y > r.top - pitch && y < r.bottom + pitch);
        if (hidden) drawing += ring;
        else pads += ring;
        traces.push({ index: traces.length, path: new Path2D(data + ring), points, via, start: origin, axis, length, delay });
      }
    }
  }
  return { traces, drawing, pads, weight: pitch * 0.36 };
}

function heat(gradient: CanvasGradient, reach: (age: number) => number) {
  for (const [age, color] of look.cooling) gradient.addColorStop(Math.min(1, reach(age)), color);
  return gradient;
}

// A soft point of light, drawn once and stamped wherever something glows.
const spark = document.createElement("canvas");
spark.width = spark.height = 128;
{
  const ctx = spark.getContext("2d")!;
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, "#ffffff");
  glow.addColorStop(0.1, "#ffffff");
  glow.addColorStop(0.2, `${look.spark}b0`);
  glow.addColorStop(0.42, `${look.spark}38`);
  glow.addColorStop(0.7, `${look.spark}0e`);
  glow.addColorStop(1, `${look.spark}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
}

function shine(ctx: CanvasRenderingContext2D, { x, y }: Point, radius: number, strength: number) {
  if (strength <= 0) return;
  const { globalAlpha } = ctx;
  ctx.globalAlpha = globalAlpha * strength;
  ctx.drawImage(spark, x - radius, y - radius, radius * 2, radius * 2);
  ctx.globalAlpha = globalAlpha;
}

// Brightness of something the current has just reached, fading over `duration`.
function flash(age: number, duration: number) {
  return age < 0 ? Math.max(0, 1 + age / 90) : Math.max(0, 1 - age / duration) ** 2;
}

const travel = 2300;

export type Lit = Pick<Trace, "path" | "points" | "via" | "delay">;

/** Current bursting out along traces and cooling behind the front, everywhere at once. */
export class Wave {
  static readonly time = travel + coolTime;
  private readonly feather: number;
  readonly spread: number;
  private readonly groups = Array.from({ length: launchGroups }, () => new Path2D());
  private readonly whole = new Path2D();
  private readonly reached = new Map<Lit, number>();

  constructor(readonly origin: Point, private readonly traces: Lit[], private readonly reach: number, private readonly weight: number) {
    this.feather = Math.min(230, reach * 0.3);
    this.spread = this.feather * 0.6;
    for (const trace of traces) {
      this.groups[trace.delay].addPath(trace.path);
      this.whole.addPath(trace.path);
    }
  }

  // Burst out, then ease off towards the edges of the screen.
  front(elapsed: number) {
    const t = Math.max(0, elapsed / travel);
    return (this.reach + this.feather + this.spread) * (t < 1 ? t * (1.6 - 0.6 * t) : 1 + (t - 1) * 0.4);
  }

  /** When the front gets to a distance. */
  when(distance: number) {
    let time = 0;
    while (time < travel && this.front(time) - this.spread < distance) time += 20;
    return time;
  }

  /** Darkness beyond the front, for a board that hasn't been on yet. */
  cover(ctx: CanvasRenderingContext2D, elapsed: number, width: number, height: number, color: string) {
    const { x, y } = this.origin;
    const edge = Math.max(1, this.front(elapsed) - this.spread);
    const cover = ctx.createRadialGradient(x, y, Math.max(0, edge - this.feather), x, y, edge);
    cover.addColorStop(0, "transparent");
    cover.addColorStop(1, color);
    ctx.fillStyle = cover;
    ctx.fillRect(0, 0, width, height);
  }

  draw(ctx: CanvasRenderingContext2D, elapsed: number, size: number) {
    const { origin, spread, weight } = this;
    const { x, y } = origin;
    const front = (time: number) => this.front(time);
    ctx.save();
    ctx.lineJoin = "round";
    ctx.globalCompositeOperation = "lighter";
    shine(ctx, origin, size, 0.75 * flash(elapsed, 950));
    const glow = (path: Path2D, lag: number) => {
      const radius = front(elapsed) - lag;
      if (radius <= 0) return;
      const gradient = ctx.createRadialGradient(x, y, radius, x, y, 0);
      ctx.strokeStyle = heat(gradient, age => 1 - Math.max(0, front(elapsed - age) - lag) / radius);
      ctx.stroke(path);
    };
    // Bloom is one wide, faint pass over the whole board. Every stroke here
    // covers the screen, so their number decides the frame rate.
    ctx.lineWidth = weight * 3.4;
    ctx.globalAlpha = 0.1;
    glow(this.whole, spread);
    ctx.lineWidth = weight;
    ctx.globalAlpha = 0.8;
    for (const [i, path] of this.groups.entries()) glow(path, spread * i / (launchGroups - 1));
    for (const trace of this.traces) {
      const radius = front(elapsed) - spread * trace.delay / (launchGroups - 1);
      const head = radius > 0 && pointOnCircle(trace.points, origin, radius);
      if (head) shine(ctx, head, weight * 7, 0.9);
      else if (trace.via && radius > 0) {
        if (!this.reached.has(trace)) this.reached.set(trace, elapsed);
        shine(ctx, trace.via, weight * 10, flash(elapsed - this.reached.get(trace)!, 1100));
      }
    }
    ctx.restore();
  }
}

type Pulse = { trace: Trace; started: number; speed: number; inward: boolean };

function drawPulse(ctx: CanvasRenderingContext2D, pulse: Pulse, now: number) {
  const { trace, started, speed, inward } = pulse;
  const { axis, start, length } = trace;
  const distance = (now - started) * speed;
  if (distance <= 0) return;
  const position = inward ? length - distance : distance;
  const x = start.x + axis.x * position;
  const y = start.y + axis.y * position;
  const tail = (inward ? -1 : 1) * coolTime * speed;
  ctx.strokeStyle = heat(ctx.createLinearGradient(x, y, x - axis.x * tail, y - axis.y * tail), age => age / coolTime);
  ctx.stroke(trace.path);
  const head = pointAt(trace.points, axis, position);
  if (head && position > 0) shine(ctx, head, ctx.lineWidth * 7, 1);
  if (trace.via) shine(ctx, trace.via, ctx.lineWidth * 9, flash(inward ? distance / speed : (distance - length) / speed, 900));
}

type Hooks = {
  /** Before measuring: everything must be in its place on the screen. */
  settle: () => void;
  /** The traces that run on past the edge of the screen, and the width of their lines. */
  drawn: (traces: Point[][], weight: number) => void;
};

export async function powerOn({ settle, drawn }: Hooks) {
  const home = document.querySelector<HTMLElement>(".home")!;
  const board = home.querySelector<SVGSVGElement>(".circuit-traces")!;
  const lights = home.querySelector<HTMLCanvasElement>(".circuit-lights")!.getContext("2d")!;
  const root = document.documentElement;
  const stack = home.querySelector<HTMLElement>(".photo-stack")!;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const background = getComputedStyle(root).getPropertyValue("--bg").trim();
  const animations: Animation[] = [];
  let frame = 0;
  let painted = false;
  let density = 1;
  let width = 0;
  let height = 0;
  let origin: Point = { x: 0, y: 0 };
  let size = 0;
  let traces: Trace[] = [];
  let awake = true;
  let pulses: Pulse[] = [];
  let copy = { x: 0, y: 0, width: 1, height: 1 };
  let next = 0;
  let entrance: ((now: number) => boolean) | undefined;
  let quiet = () => {};
  const settled = new Promise<void>((resolve) => { quiet = resolve; });

  if (root.classList.contains("booting") && home.classList.contains("here")) {
    // Browsers may never finish decoding pictures on a page that is still hidden.
    await Promise.race([
      Promise.allSettled([...stack.querySelectorAll("img")].map(img => img.decode())),
      new Promise(resolve => setTimeout(resolve, 300)),
    ]);
  }

  function send(now: number, inward: boolean) {
    const count = Math.random() < 0.7 ? 1 : Math.min(5, Math.random() < 0.6 ? 2 : 3);
    const bundle = Math.floor(Math.random() * traces.length / 5);
    const first = bundle * 5 + Math.floor(Math.random() * (5 - count + 1));
    const speed = 0.31 + Math.random() * 0.13;
    for (let i = 0; i < count; i++) {
      pulses.push({ trace: traces[first + i], started: now + i * 95, speed: speed * (1 - 0.045 * i), inward });
    }
  }

  function tick(now: number) {
    if (painted) lights.clearRect(0, 0, width, height);
    painted = entrance?.(now) ?? false;
    if (!painted) entrance = undefined;

    if (!root.classList.contains("powering")) {
      if (now >= next) {
        send(now, Math.random() < 0.4);
        next = now + 1500 + Math.random() * 2000;
      }
      pulses = pulses.filter(p => now - p.started < p.trace.length / p.speed + coolTime);
      lights.globalAlpha = 0.6;
      for (const pulse of pulses) drawPulse(lights, pulse, now);
      lights.globalAlpha = 1;
      if (pulses.length) {
        painted = true;
        quietCopy();
      }
    }
    frame = requestAnimationFrame(tick);
  }

  // Light passing behind the introduction would read as a line through the text.
  function quietCopy(strength = 1) {
    lights.save();
    lights.globalAlpha = strength;
    lights.globalCompositeOperation = "destination-out";
    lights.translate(copy.x, copy.y);
    lights.scale(copy.width, copy.height);
    const shade = lights.createRadialGradient(0, 0, 0.55, 0, 0, 1);
    shade.addColorStop(0, "#000000d0");
    shade.addColorStop(1, "#00000000");
    lights.fillStyle = shade;
    lights.fillRect(-1, -1, 2, 2);
    lights.restore();
  }

  function resume() {
    cancelAnimationFrame(frame);
    if (awake && !document.hidden && !motion.matches) frame = requestAnimationFrame(tick);
  }

  function render() {
    settle();
    const bounds = board.getBoundingClientRect();
    const photo = stack.getBoundingClientRect();
    size = photo.width;
    origin = { x: photo.left - bounds.left + photo.width / 2, y: photo.top - bounds.top + photo.height * 0.63 };
    const text = home.querySelector(".hero-copy")!.getBoundingClientRect();
    copy = {
      x: text.left - bounds.left + text.width / 2,
      y: text.top - bounds.top + text.height / 2,
      width: text.width * 0.72,
      height: text.height * 0.72,
    };
    width = bounds.width;
    height = bounds.height;
    density = Math.min(devicePixelRatio, 2);
    lights.canvas.width = Math.round(width * density);
    lights.canvas.height = Math.round(height * density);
    lights.scale(density, density);
    lights.lineJoin = "round";

    // The header stays on the screen while the board moves under it.
    const words = [...home.querySelectorAll("h1, h2, p, a"), ...document.querySelectorAll(".site-header a")].map(element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return home.contains(element) ? new DOMRect(x - bounds.left, y - bounds.top, width, height) : new DOMRect(x, y, width, height);
    });
    const band = photo.width / 10;
    const routes = routeBoard(width, height, origin, { band, pitch: band / 5, lanes: 5 }, words);
    for (const [i, stop] of board.querySelectorAll("#portrait-light stop").entries()) {
      stop.setAttribute("stop-color", look.resting[i][0]);
      stop.setAttribute("stop-opacity", String(look.resting[i][1]));
    }
    const { drawing, pads, weight } = routes;
    traces = routes.traces;
    const glow = board.querySelector("#portrait-light")!;
    glow.setAttribute("cx", String(origin.x));
    glow.setAttribute("cy", String(origin.y));
    glow.setAttribute("r", String(photo.width * 1.25));
    const [pattern, vias] = board.querySelectorAll("path");
    vias.setAttribute("d", pads);
    vias.setAttribute("stroke", look.spark);
    pattern.setAttribute("d", drawing);
    board.setAttribute("stroke-width", String(weight));
    lights.lineWidth = weight;
    // A mobile browser hiding its address bar can resize the viewport mid-pulse.
    if (motion.matches) pulses = [];
    for (const pulse of pulses) pulse.trace = traces[pulse.trace.index];
    next ||= performance.now() + 1200;
    drawn(traces.filter(t => !t.via).map(t => t.points), weight);

    if (root.classList.contains("booting") && home.classList.contains("here") && !motion.matches) {
      root.classList.add("powering");
      entrance = enter();
      window.addEventListener("keydown", finish, { once: true });
    }
    if (!entrance) quiet();
    root.classList.remove("booting");
    resume();
  }

  function enter() {
    const { x, y } = origin;
    const drop = 620;
    // The center portrait lands last, and its landing switches the power on.
    const delays = [0, 130, 70];
    const contact = 0.7;
    const impact = delays[1] + drop * contact;
    const wave = new Wave(origin, traces, Math.hypot(Math.max(x, width - x), Math.max(y, height - y)), lights.lineWidth);
    const impactTime = performance.now() + impact;

    for (const [i, img] of stack.querySelectorAll("img").entries()) {
      animations.push(img.animate([
        { transform: "translateY(-9%) scale(1.55)", opacity: 0, easing: "cubic-bezier(.5,0,.85,.55)" },
        { opacity: 1, offset: 0.45 },
        { transform: "none", opacity: 1, offset: contact, easing: "ease-out" },
        { transform: "translateY(.6%) scale(.978)", offset: 0.8, easing: "ease-in-out" },
        { transform: "none", opacity: 1 },
      ], { duration: drop, delay: delays[i], fill: "backwards" }));
      // Unlit until the power comes on, then a flash that settles.
      animations.push(img.animate([
        { filter: "brightness(.3) saturate(.55)" },
        { filter: "brightness(.42) saturate(.6)", offset: impact / (impact + 900), easing: "ease-out" },
        { filter: "brightness(1.32) saturate(1.05)", offset: (impact + 90) / (impact + 900), easing: "ease-out" },
        { filter: "brightness(1) saturate(1)" },
      ], { duration: impact + 900, fill: "backwards" }));
    }

    lights.fillStyle = background;
    lights.fillRect(0, 0, width, height);
    return (now: number) => {
      const elapsed = now - impactTime;
      if (elapsed < travel) {
        wave.cover(lights, elapsed, width, height, background);
      } else if (root.classList.contains("powering")) {
        root.classList.remove("powering");
        animations.length = 0;
        quiet();
      }
      if (elapsed > Wave.time) return false;
      if (elapsed <= 0) return true;
      wave.draw(lights, elapsed, size * 1.15);
      quietCopy(Math.min(1, Math.max(0, (elapsed - 800) / 700)));
      return true;
    };
  }

  function finish() {
    if (!entrance) return;
    quiet();
    entrance = undefined;
    root.classList.remove("powering");
    for (const animation of animations.splice(0)) animation.cancel();
    lights.clearRect(0, 0, width, height);
  }

  const resize = new ResizeObserver(() => {
    finish();
    render();
  });
  resize.observe(board);
  resize.observe(home.querySelector(".hero")!);
  motion.addEventListener("change", () => {
    finish();
    render();
  });
  document.addEventListener("visibilitychange", resume);

  return {
    /** Once the board is lit, or the intro is cut short. */
    settled,
    /** Current from the portraits out over the board, `pace` times the length of the intro. */
    surge(pace: number) {
      const started = performance.now();
      const wave = new Wave(origin, traces, Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y)), lights.lineWidth);
      entrance = (now) => {
        const elapsed = Math.max(0, now - started) / pace;
        if (elapsed > Wave.time) return false;
        wave.draw(lights, elapsed, size * 1.15);
        quietCopy();
        return true;
      };
      return wave;
    },
    /** The lights rest while the camera is elsewhere. */
    wake(on: boolean) {
      if (awake === on) return;
      awake = on;
      if (!on) finish();
      resume();
    },
  };
}
