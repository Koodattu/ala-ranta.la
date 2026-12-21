type Point = { x: number; y: number };
type Light = Point & { radius: number };
type Trace = {
  index: number;
  path: Path2D;
  points: Point[];
  via?: Point;
  start: Point;
  axis: Point;
  length: number;
  bottom: boolean;
  delay: number;
  cabin?: Light;
};

// Three bands from the centerline to the diagonal, mirrored around the photos.
// Each bend is [distance along the axis, sideways shift] in band widths.
type Pattern = [number, number][][];
const pattern: Pattern = [
  [[5.6, 1], [9, -1], [14, 1], [19, -1]],
  [[4.7, 2.5], [10, 2.5], [16, 2.5], [22, 2.5]],
  [[3.8, 4], [9, 5], [15, 6], [22, 8]],
];
const lanes = 5;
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
function toFooter(side: number, height: number, direction: number): Pattern {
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

// Position where a trace leaves a circle around its start.
function pointOnCircle(points: Point[], radius: number) {
  const [o] = points;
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

function routeBoard(width: number, height: number, origin: Point, band: number, cabin: Light, text: DOMRect[]) {
  const traces: Trace[] = [];
  let drawing = "";
  let connection = "";
  let pads = "";
  let returnIndex = 0;
  const pitch = band / lanes;

  // Leave room for one final 45° turn. Route the nearest bundle through
  // the cabin so the pulse follows a real trace on both sides of the lake.
  const target = (cabin.y - origin.y) / band;
  const down = [1, -1].map(dx => {
    const side = dx > 0 ? width - origin.x : origin.x;
    return toFooter(side / band, target - 6 - width * 0.18 / band, dx);
  });
  const bundles = down.flatMap((groups, i) => groups.map((bends, group) => {
    const center = bends.reduce((v, [, shift]) => v + shift, group + 0.5);
    const shift = (cabin.x - origin.x) / band * (i === 0 ? 1 : -1) - center;
    return { bends, shift };
  }));
  const closest = bundles.reduce((a, b) => Math.abs(a.shift) < Math.abs(b.shift) ? a : b);
  closest.bends.push([target - Math.abs(closest.shift) - 2.5, closest.shift]);

  for (let sector = 0; sector < 8; sector++) {
    const vertical = sector % 2 === 1;
    const dx = sector & 2 ? -1 : 1;
    const dy = sector & 4 ? -1 : 1;
    const axis = vertical ? { x: 0, y: dy } : { x: dx, y: 0 };
    const horizontalEdge = dx > 0 ? width - origin.x : origin.x;
    const verticalEdge = dy > 0 ? height - origin.y : origin.y;
    const end = vertical ? verticalEdge : horizontalEdge;
    const side = vertical ? horizontalEdge : verticalEdge;

    const bottom = vertical && dy > 0;
    const layout = bottom ? down[dx > 0 ? 0 : 1] : pattern;
    for (const [group, bends] of layout.entries()) {
      if (bends === closest.bends) returnIndex = traces.length + Math.floor(lanes / 2);
      for (let lane = 0; lane < lanes; lane++) {
        const points = [origin];
        const lineTo = (u: number, v: number) => {
          points.push({ x: origin.x + dx * (vertical ? v : u), y: origin.y + dy * (vertical ? u : v) });
        };

        const offset = (lane + 0.5) * pitch;
        let v = group * band + offset;
        let length = end;
        // Finish fanning out behind the shoulders so the exposed runs stay parallel.
        lineTo(1.5 * band + v / 2, v);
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
        const cut = (bottom ? 9 + depth * 22 + scatter * 34 : 6 + depth * 4.5 + scatter * 4.5) * band;
        let via: Point | undefined;
        if (depth < (lanes - 1) / 2 && bends !== closest.bends && cut < length - band) {
          length = cut;
          const end = pointAt(points, axis, cut)!;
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
        if (bends === closest.bends) connection += data;
        traces.push({ index: traces.length, path: new Path2D(data + ring), points, via, start: origin, axis, length, bottom, delay });
      }
    }
  }
  const returnTrace = traces[returnIndex];
  returnTrace.cabin = cabin;
  return { traces, drawing, connection, pads, returnTrace, weight: pitch * 0.36 };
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

type Pulse = { trace: Trace; started: number; speed: number; inward: boolean };

function drawPulse(ctx: CanvasRenderingContext2D, pulse: Pulse, now: number, top: number, bottom: number) {
  const { trace, started, speed, inward } = pulse;
  const { axis, start, length } = trace;
  const distance = (now - started) * speed;
  if (distance <= 0) return false;
  const position = inward ? length - distance : distance;
  const x = start.x + axis.x * position;
  const y = start.y + axis.y * position;
  const tail = (inward ? -1 : 1) * coolTime * speed;
  // Don't repaint the viewport for light travelling far above or below it.
  if (trace.bottom) {
    if (Math.max(y, y - tail) < top || Math.min(y, y - tail) > bottom) return false;
  } else if (start.y + length < top) return false;
  ctx.strokeStyle = heat(ctx.createLinearGradient(x, y, x - axis.x * tail, y - axis.y * tail), age => age / coolTime);
  ctx.stroke(trace.path);
  const head = pointAt(trace.points, axis, position);
  if (head && position > 0) shine(ctx, head, ctx.lineWidth * 7, 1);
  if (trace.via) shine(ctx, trace.via, ctx.lineWidth * 9, flash(inward ? distance / speed : (distance - length) / speed, 900));
  if (trace.cabin) shine(ctx, trace.cabin, trace.cabin.radius, 0.75 * flash((y - trace.cabin.y) / (inward ? -speed : speed), 1400));
  return true;
}

function illuminate(gradient: SVGRadialGradientElement, { x, y, radius }: Light) {
  gradient.setAttribute("cx", String(x));
  gradient.setAttribute("cy", String(y));
  gradient.setAttribute("r", String(radius));
}

async function powerOn(board: SVGSVGElement, lights: CanvasRenderingContext2D) {
  const root = document.documentElement;
  const stack = document.querySelector<HTMLElement>(".photo-stack")!;
  const shore = document.querySelector<HTMLImageElement>(".lakeshore")!;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const background = getComputedStyle(root).getPropertyValue("--bg").trim();
  const animations: Animation[] = [];
  let frame = 0;
  let painted = false;
  let density = 1;
  let width = 0;
  let height = 0;
  let near: Trace[] = [];
  let long: Trace[] = [];
  let returnTrace: Trace;
  let pulses: Pulse[] = [];
  let copy = { x: 0, y: 0, width: 1, height: 1 };
  let nextLocal = 0;
  let nextLong = 0;
  let entrance: ((now: number) => boolean) | undefined;

  if (root.classList.contains("booting")) {
    await Promise.allSettled([...stack.querySelectorAll("img")].map(img => img.decode()));
  }

  function send(routes: Trace[], now: number, inward: boolean) {
    const count = Math.random() < 0.7 ? 1 : Math.min(lanes, Math.random() < 0.6 ? 2 : 3);
    const bundle = Math.floor(Math.random() * routes.length / lanes);
    const first = bundle * lanes + Math.floor(Math.random() * (lanes - count + 1));
    const speed = 0.31 + Math.random() * 0.13;
    for (let i = 0; i < count; i++) {
      pulses.push({ trace: routes[first + i], started: now + i * 95, speed: speed * (1 - 0.045 * i), inward });
    }
  }

  function tick(now: number) {
    const top = window.scrollY;
    lights.setTransform(density, 0, 0, density, 0, -top * density);
    if (painted) lights.clearRect(0, top, width, height);
    painted = entrance?.(now) ?? false;
    if (!painted) entrance = undefined;

    if (!root.classList.contains("powering")) {
      if (now >= nextLocal && top < height) {
        send(near, now, Math.random() < 0.36);
        nextLocal = now + 1900 + Math.random() * 2300;
      }
      if (now >= nextLong) {
        send(long, now, Math.random() < 0.5);
        nextLong = now + 4800 + Math.random() * 3200;
      }
      pulses = pulses.filter(p => now - p.started < p.trace.length / p.speed + coolTime);
      lights.globalAlpha = 0.6;
      for (const pulse of pulses) {
        if (drawPulse(lights, pulse, now, top, top + height)) painted = true;
      }
      lights.globalAlpha = 1;
      if (painted) quietCopy();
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
    if (!document.hidden && !motion.matches) frame = requestAnimationFrame(tick);
  }

  function render() {
    const bounds = board.getBoundingClientRect();
    const photo = stack.getBoundingClientRect();
    const origin = { x: photo.left + photo.width / 2, y: photo.top - bounds.top + photo.height * 0.63 };
    const text = document.querySelector(".hero-copy")!.getBoundingClientRect();
    copy = {
      x: text.left + text.width / 2,
      y: text.top - bounds.top + text.height / 2,
      width: text.width * 0.72,
      height: text.height * 0.72,
    };
    const viewport = lights.canvas.getBoundingClientRect();
    width = viewport.width;
    height = viewport.height;
    density = Math.min(devicePixelRatio, 2);
    lights.canvas.width = Math.round(width * density);
    lights.canvas.height = Math.round(height * density);
    lights.scale(density, density);
    lights.lineJoin = "round";

    // One static SVG spans the document. Only the moving light needs a
    // pixel buffer, sized to the viewport even on a very long mobile page.
    const lake = shore.getBoundingClientRect();
    // Position of the lit doorway in lakeshore.svg's 1600 × 360 viewBox.
    const cabin = {
      x: lake.left + lake.width * 1189 / 1600,
      y: lake.top - bounds.top + lake.height * 201 / 360,
      radius: lake.height * 0.58,
    };
    const words = [...document.querySelectorAll("main :is(h1, h2, h3, p, a, dt, dd), .site-header a")].map(element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return new DOMRect(x, y - bounds.top, width, height);
    });
    const routes = routeBoard(bounds.width, bounds.height, origin, photo.width / 10, cabin, words);
    for (const [i, stop] of board.querySelectorAll("#portrait-light stop").entries()) {
      stop.setAttribute("stop-color", look.resting[i][0]);
      stop.setAttribute("stop-opacity", String(look.resting[i][1]));
    }
    const { traces, drawing, connection, pads, weight } = routes;
    returnTrace = routes.returnTrace;
    illuminate(board.querySelector("#portrait-light")!, { ...origin, radius: photo.width * 1.25 });
    illuminate(board.querySelector("#cabin-light")!, cabin);
    const [pattern, cable, vias] = board.querySelectorAll("path");
    vias.setAttribute("d", pads);
    vias.setAttribute("stroke", look.spark);
    pattern.setAttribute("d", drawing);
    cable.setAttribute("d", connection);
    board.setAttribute("stroke-width", String(weight));
    lights.lineWidth = weight;
    near = traces.filter(t => !t.bottom);
    long = traces.filter(t => t.bottom);
    // A mobile browser hiding its address bar can resize the viewport mid-pulse.
    if (motion.matches) pulses = [];
    for (const pulse of pulses) pulse.trace = traces[pulse.trace.index];
    nextLocal ||= performance.now() + 1200;
    nextLong ||= performance.now() + 2400;

    if (root.classList.contains("booting") && !scrollY && !motion.matches) {
      root.classList.add("powering");
      entrance = enter(origin, traces, photo.width);
      window.addEventListener("scroll", finish, { once: true });
      window.addEventListener("keydown", finish, { once: true });
    }
    root.classList.remove("booting");
    resume();
  }

  function enter(origin: Point, traces: Trace[], size: number) {
    const { x, y } = origin;
    const drop = 620;
    // The center portrait lands last, and its landing switches the power on.
    const delays = [0, 130, 70];
    const contact = 0.7;
    const impact = delays[1] + drop * contact;
    const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
    const feather = Math.min(230, reach * 0.3);
    const spread = feather * 0.6;
    const travel = 2300;
    // Burst out, then ease off towards the edges of the screen.
    const front = (elapsed: number) => {
      const t = Math.max(0, elapsed / travel);
      return (reach + feather + spread) * (t < 1 ? t * (1.6 - 0.6 * t) : 1 + (t - 1) * 0.4);
    };
    const impactTime = performance.now() + impact;
    const groups = Array.from({ length: launchGroups }, () => new Path2D());
    const whole = new Path2D();
    for (const route of traces) {
      groups[route.delay].addPath(route.path);
      whole.addPath(route.path);
    }
    const reached = new Map<Trace, number>();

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
        const edge = Math.max(1, front(elapsed) - spread);
        const cover = lights.createRadialGradient(x, y, Math.max(0, edge - feather), x, y, edge);
        cover.addColorStop(0, "transparent");
        cover.addColorStop(1, background);
        lights.fillStyle = cover;
        lights.fillRect(0, 0, width, height);
      } else if (root.classList.contains("powering")) {
        root.classList.remove("powering");
        animations.length = 0;
      }
      if (elapsed > travel + coolTime) return false;
      if (elapsed <= 0) return true;

      lights.globalCompositeOperation = "lighter";
      shine(lights, origin, size * 1.15, 0.75 * flash(elapsed, 950));
      const glow = (path: Path2D, lag: number) => {
        const radius = front(elapsed) - lag;
        if (radius <= 0) return;
        const gradient = lights.createRadialGradient(x, y, radius, x, y, 0);
        lights.strokeStyle = heat(gradient, age => 1 - Math.max(0, front(elapsed - age) - lag) / radius);
        lights.stroke(path);
      };
      // Bloom is one wide, faint pass over the whole board. Every stroke here
      // covers the screen, so their number decides the frame rate.
      lights.lineWidth *= 3.4;
      lights.globalAlpha = 0.1;
      glow(whole, spread);
      lights.lineWidth /= 3.4;
      lights.globalAlpha = 0.8;
      for (const [i, path] of groups.entries()) glow(path, spread * i / (launchGroups - 1));
      for (const trace of traces) {
        const radius = front(elapsed) - spread * trace.delay / (launchGroups - 1);
        const head = radius > 0 && pointOnCircle(trace.points, radius);
        if (head) shine(lights, head, lights.lineWidth * 7, 0.9);
        else if (trace.via && radius > 0) {
          if (!reached.has(trace)) reached.set(trace, elapsed);
          shine(lights, trace.via, lights.lineWidth * 10, flash(elapsed - reached.get(trace)!, 1100));
        }
      }
      lights.globalAlpha = 1;
      lights.globalCompositeOperation = "source-over";
      quietCopy(Math.min(1, Math.max(0, (elapsed - 800) / 700)));
      return true;
    };
  }

  function finish() {
    if (!entrance) return;
    entrance = undefined;
    root.classList.remove("powering");
    for (const animation of animations.splice(0)) animation.cancel();
    lights.clearRect(0, scrollY, width, height);
  }

  const resize = new ResizeObserver(() => {
    finish();
    render();
  });
  resize.observe(board);
  resize.observe(lights.canvas);
  resize.observe(document.querySelector(".hero")!);
  motion.addEventListener("change", () => {
    finish();
    render();
  });
  document.addEventListener("visibilitychange", resume);
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !motion.matches && long.length) {
      if (!pulses.some(p => p.trace === returnTrace && p.inward)) {
        pulses.push({ trace: returnTrace, started: performance.now(), speed: 0.34, inward: true });
      }
    }
  }).observe(document.querySelector(".site-footer")!);
}

const board = document.querySelector<SVGSVGElement>(".circuit-traces");
const lights = document.querySelector<HTMLCanvasElement>(".circuit-lights")?.getContext("2d");
if (board && lights) powerOn(board, lights);
