type Point = { x: number; y: number };
type Light = Point & { radius: number };
type Trace = {
  index: number;
  path: Path2D;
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
const steps: Pattern = [
  [[5.6, 1], [9, -1], [14, 1], [19, -1]],
  [[4.7, 2.5], [10, 2.5], [16, 2.5], [22, 2.5]],
  [[3.8, 4], [9, 5], [15, 6], [22, 8]],
];
const fan: Pattern = [
  [[7, 1.5], [13, -1.5], [20, 1.5]],
  [[5, 3], [11, 3], [17, 3], [23, 3]],
  [[3.8, Infinity]],
];
const diamonds: Pattern = [
  [[5, 1.6], [9, -1.6], [13, 1.6], [17, -1.6], [21, 1.6]],
  [[4.5, 2.6], [9.5, -1.6], [12.5, 3.6], [17.5, -1.6], [20.5, 3.6]],
  [[3.8, 4.5], [10, -1.6], [12, 4.5], [18, -1.6], [20, 4.5]],
];

const launchGroups = 7;
const rhythm = { lanes: 4, pattern: steps, landing: 1020, travel: 2350, trail: 0.32 };
const variants = {
  a: rhythm,
  b: { ...rhythm, pattern: fan },
  c: { ...rhythm, pattern: diamonds },
  d: { ...rhythm, lanes: 6 },
  e: { ...rhythm, lanes: 2 },
  f: { ...rhythm, pattern: fan, landing: 1270, travel: 3150, trail: 0.5 },
  g: { ...rhythm, lanes: 5, landing: 1120, travel: 3150, trail: 0.45 },
};
const choice = new URLSearchParams(location.search).get("intro") ?? "";
const variant = Object.hasOwn(variants, choice) ? variants[choice as keyof typeof variants] : variants.g;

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

function routeBoard(width: number, height: number, origin: Point, band: number, cabin: Light) {
  const traces: Trace[] = [];
  let drawing = "";
  let connection = "";
  let returnIndex = 0;
  const { lanes, pattern } = variant;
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
        let data = `M${origin.x} ${origin.y}`;
        const lineTo = (u: number, v: number) => {
          data += `L${origin.x + dx * (vertical ? v : u)} ${origin.y + dy * (vertical ? u : v)}`;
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

        const delay = (lane * 3 + group * 2 + sector) % launchGroups;
        drawing += data;
        if (bends === closest.bends) connection += data;
        traces.push({ index: traces.length, path: new Path2D(data), start: origin, axis, length, bottom, delay });
      }
    }
  }
  const returnTrace = traces[returnIndex];
  returnTrace.cabin = cabin;
  return { traces, drawing, connection, returnTrace, weight: pitch / 2 };
}

// Stops are ages in milliseconds. The bright head can move on while the
// blue afterglow at each point decays at the same rate on any length of line.
const cooling = [
  [0, "#ffffff00"], [24, "#f5ffff"], [105, "#55eaff"], [320, "#0b98ffbb"],
  [900, "#167bff65"], [1850, "#116cff35"], [3100, "#1157e217"], [4600, "#0850c400"],
] as const;
const coolTime = cooling[cooling.length - 1][0];

function heat(gradient: CanvasGradient, elapsed: number) {
  for (const [age, color] of cooling) {
    gradient.addColorStop(Math.min(1, age / elapsed), color);
  }
  return gradient;
}

type Pulse = { trace: Trace; started: number; speed: number; inward: boolean };

function lightWindow(ctx: CanvasRenderingContext2D, { x, y, radius }: Light, age: number) {
  if (age <= -120 || age >= 1400) return;
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 0.4);
  glow.addColorStop(0, "#a9ffff");
  glow.addColorStop(0.42, "#21ceff88");
  glow.addColorStop(1, "#218fff00");
  ctx.save();
  ctx.globalAlpha = 0.68 * (age < 0 ? 1 + age / 120 : (1 - age / 1400) ** 2);
  ctx.fillStyle = glow;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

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
  ctx.strokeStyle = heat(ctx.createLinearGradient(x, y, x - axis.x * tail, y - axis.y * tail), coolTime);
  ctx.stroke(trace.path);
  if (trace.cabin) lightWindow(ctx, trace.cabin, (y - trace.cabin.y) / (inward ? -speed : speed));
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
  let nextLocal = 0;
  let nextLong = 0;
  let entrance: ((now: number) => boolean) | undefined;

  if (root.classList.contains("booting")) {
    await Promise.allSettled([...stack.querySelectorAll("img")].map(img => img.decode()));
  }

  function send(routes: Trace[], now: number, inward: boolean) {
    const count = Math.random() < 0.7 ? 1 : Math.min(variant.lanes, Math.random() < 0.6 ? 2 : 3);
    const bundle = Math.floor(Math.random() * routes.length / variant.lanes);
    const first = bundle * variant.lanes + Math.floor(Math.random() * (variant.lanes - count + 1));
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
      lights.globalAlpha = 0.42;
      for (const pulse of pulses) {
        if (drawPulse(lights, pulse, now, top, top + height)) painted = true;
      }
      lights.globalAlpha = 1;
    }
    frame = requestAnimationFrame(tick);
  }

  function resume() {
    cancelAnimationFrame(frame);
    if (!document.hidden && !motion.matches) frame = requestAnimationFrame(tick);
  }

  function render() {
    const bounds = board.getBoundingClientRect();
    const photo = stack.getBoundingClientRect();
    const origin = { x: photo.left + photo.width / 2, y: photo.top - bounds.top + photo.height * 0.63 };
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
    const routes = routeBoard(bounds.width, bounds.height, origin, photo.width / 10, cabin);
    const { traces, drawing, connection, weight } = routes;
    returnTrace = routes.returnTrace;
    illuminate(board.querySelector("#portrait-light")!, { ...origin, radius: photo.width * 0.92 });
    illuminate(board.querySelector("#cabin-light")!, cabin);
    const [pattern, cable] = board.querySelectorAll("path");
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
      entrance = enter(origin, traces);
      window.addEventListener("scroll", finish, { once: true });
      window.addEventListener("keydown", finish, { once: true });
    }
    root.classList.remove("booting");
    resume();
  }

  function enter({ x, y }: Point, traces: Trace[]) {
    const { landing, travel, trail } = variant;
    const delays = [55, 0, 95];
    const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
    const feather = Math.min(300, reach * trail * 0.8);
    const spread = feather * 0.45;
    const speed = (reach + feather + spread) / travel;
    // Let the first lines clear the portraits during the last part of the drop.
    // Start them under the photos, accounting for how far they have to travel.
    const hiddenDistance = stack.offsetWidth * 0.33;
    const startTime = performance.now() + landing * 0.72 - hiddenDistance / speed;
    const groups = Array.from({ length: launchGroups }, () => new Path2D());
    for (const route of traces) groups[route.delay].addPath(route.path);

    for (const [i, img] of stack.querySelectorAll("img").entries()) {
      animations.push(img.animate([
        { transform: "scale(1.6)", opacity: 0 },
        { opacity: 1, offset: 0.72 },
        { transform: "scale(1)", opacity: 1 },
      ], { duration: landing, delay: delays[i], easing: "cubic-bezier(.36,.03,.43,1)", fill: "backwards" }));
    }

    lights.fillStyle = background;
    lights.fillRect(0, 0, width, height);
    return (now: number) => {
      const elapsed = now - startTime;
      const front = elapsed * speed;
      if (elapsed < travel) {
        const edge = Math.max(1, front - spread);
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

      for (const [i, path] of groups.entries()) {
        const radius = front - spread * i / (launchGroups - 1);
        if (radius <= 0) continue;
        lights.globalAlpha = 0.26 + 0.22 * Math.min(1, radius / reach);
        lights.strokeStyle = heat(lights.createRadialGradient(x, y, radius, x, y, 0), radius / speed);
        lights.stroke(path);
      }
      lights.globalAlpha = 1;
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
