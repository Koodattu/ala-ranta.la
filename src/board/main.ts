// One board, seen through a camera. Going somewhere sends light along the trace
// that leads there, and pages open next to the headings of their place.
import { chosenLanguage, language, setLanguage } from "../language";
import { duration, Flight } from "./flight";
import { keep, load } from "./pages";
import { between, lengthOf, padsOf, risen, route, within, type Box, type Cell, type Layout, type Point } from "./routes";
import { coolTime, createScene, lineWeight, pointAt, pointOnCircle, Wave, type Mesh, type Pose } from "./scene";

const root = document.documentElement;
const find = <T extends Element = HTMLElement>(selector: string, from: ParentNode = document) => from.querySelector<T>(selector)!;
const all = <T extends Element = HTMLElement>(selector: string, from: ParentNode = document) => [...from.querySelectorAll<T>(selector)];

const stage = find(".stage");
const header = find(".site-header");
const portraits = find(".photo-stack");
const introduction = find(".hero-copy");
const canvas = find<HTMLCanvasElement>(".circuit");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const wide = matchMedia("(min-width: 900px)");
const fields = all(".field");
const places = all(".place").map((element) => ({ path: element.dataset.place!, element }));
const background = getComputedStyle(root).getPropertyValue("--bg").trim();
const createLights = () => createScene(canvas, [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16) / 255) as [number, number, number]);
let scene = createLights();

let current = 0;
let opened: { path: string; view: HTMLElement } | undefined;

const placeOf = (path: string) => places.findIndex((place) => place.path === (path === "/" ? "/" : `/${path.split("/")[1]}/`));
const scrollerOf = (place: number) => places[place].element.querySelector<HTMLElement>(".scroll");
/** The heading of every place, as it is on the screen of one of them. */
const headingsOf = (place: number) => {
  const { element } = places[place];
  return places.map(({ path }, i) => (i === place ? find(".title", element) : find(`.menu a[href="${path}"]`, element)));
};

/* ---------- The circuit ---------- */

let width = 1;
let height = 1;
let weight = 3;
const layouts: Layout[] = [];
const cells: Cell[] = [];
const meshes: Mesh[] = [];

const boxOf = (element: Element): Box => {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return { left, top, right, bottom };
};
// The words themselves, however wide the element around them is.
const wordsOf = (element: Element): Box => {
  const range = document.createRange();
  range.selectNodeContents(element);
  const { left, top, right, bottom } = range.getBoundingClientRect();
  return { left, top, right, bottom };
};

// Larger portraits get more traces around them, not coarser ones.
const lanesAround = () => (portraits.offsetWidth > 480 ? 7 : 5);
const pitchOf = () => portraits.offsetWidth / 10 / lanesAround();

function build(place: number) {
  const { element } = places[place];
  const pitch = pitchOf();
  const scroller = scrollerOf(place);
  const down = (box: Box): Box => ({ ...box, top: box.top + (scroller?.scrollTop ?? 0), bottom: box.bottom + (scroller?.scrollTop ?? 0) });
  const rows = headingsOf(place).map((heading) => down(wordsOf(heading)));
  const pane = element.querySelector<HTMLElement>(".pane");
  const band = pane ? pitch * 5 : portraits.offsetWidth / 10;
  let core = down(boxOf(pane ?? portraits));
  if (pane) {
    const parts = [...pane.children].map((part) => down(boxOf(part)));
    core = { ...core, top: Math.max(core.top, Math.min(...parts.map(({ top }) => top)) - 10), bottom: Math.min(height, Math.max(...parts.map(({ bottom }) => bottom)) + 10) };
  }
  const layout: Layout = {
    width, height, band, pitch, lanes: lanesAround(), place, rows, core,
    portraits: !pane,
    stacked: core.top > rows[rows.length - 1].bottom || core.bottom < rows[1].top,
    copy: pane ? undefined : boxOf(find(".hero-copy", element)),
    below: pane ? undefined : boxOf(find(".hero-actions", element)).bottom,
    contacts: all(".pin", element).map((pin) => down(boxOf(pin))).map(({ left, right, top }) => ({ x: (left + right) / 2, y: top })),
  };
  layouts[place] = layout;
  cells[place] = route(layout);
  if (scene) {
    if (meshes[place]) scene.drop(meshes[place]);
    meshes[place] = scene.mesh(cells[place].traces, cells[place].shade, (point) => (point.x < -30 ? 0 : cells[place].calm(point)), layout.pitch);
  }

  const field = fields[place];
  const size = pane ? { x: (core.right - core.left) * 1.75, y: Math.max(core.bottom - core.top, height * 0.6) * 1.5 } : { x: band * 21.5, y: band * 11.3 };
  const middle = { x: (core.left + core.right) / 2, y: (core.top + core.bottom) / 2 + (pane ? 0 : band * 0.35) };
  field.style.width = `${size.x}px`;
  field.style.height = `${size.y}px`;
  field.style.left = `${middle.x - size.x / 2}px`;
  field.style.top = `${middle.y - size.y / 2}px`;
  field.style.transformOrigin = `${size.x / 2 - middle.x}px ${size.y / 2 - middle.y}px`;
}

/** Measures everything again, after the screen or the words on it have changed. */
function rebuild() {
  width = stage.clientWidth;
  height = stage.clientHeight;
  weight = pitchOf() * lineWeight;
  // More than this can't be told apart, and costs time on large screens.
  scene?.resize(width, height, Math.min(devicePixelRatio, 2));
  places.forEach((_, i) => build(i));
  disconnect();
  sent = [];
  draw(performance.now());
}

/* ---------- Light ---------- */

/** Light that ran into a trace while someone pointed at what it leads to. When they `left` before it got there, it stopped where it was. */
type Charge = { started: number; speed: number; strength: number; oldest: number; left?: number; stopped?: boolean; cold?: boolean };
type Link = { element?: HTMLElement; on: boolean; charges: Charge[]; next: number };
type Sent = { trace: number; started: number; speed: number; inward: boolean };
/** Headings and contacts that someone points at, by the number of their trace. */
const links = new Map<number, Link>();
let sent: Sent[] = [];
let wave: { wave: Wave; start: number; pace: number; intro?: boolean; heads: Map<number, number> } | undefined;
let trip: { flight: Flight; from: number; to: number; distance: number; street: Mesh; way: Mesh; at: number; rate: number; back: boolean; arrived: boolean; land: () => void } | undefined;
let trail: { mesh: Mesh; offset: Point; at: number } | undefined;
let frame = 0;
let timer = 0;
let last = 0;
let nextSent = Infinity;
let hush = 0;
let lit = -Infinity;

// While connected, a line keeps the heat of light that passed this long ago.
const connected = 190;
// The first light hurries to what is pointed at. After it more keeps coming, one at a time and slowly enough to follow.
const rush = 3;
const flow = { speed: 0.42, every: 1900 };
// Afterwards it all cools gently at first, and then faster than light that just goes by.
const cooled = (time: number) => (2.4 * time * time) / (time + 420);
const asleep = new Wave({ x: 0, y: 0 }, 1);
// What the traces start behind doesn't need to be waited for.
const startOf = (place: number) => (place ? 0 : layouts[0].band * 3.5);
const flash = (age: number, time: number) => (age < 0 ? 0 : Math.max(0, 1 - age / time) ** 2);

/** Light in the letters of a word, this far from its left. */
function light(element: HTMLElement | undefined, x: number, strength = 1) {
  element?.style.setProperty("--pulse", `${x.toFixed(1)}px`);
  element?.style.setProperty("--glow", `${(strength * 100).toFixed(1)}%`);
}
const unlight = (element?: HTMLElement) => ["--pulse", "--glow"].forEach((name) => element?.style.removeProperty(name));

const charge = (place: number, now: number, speed: number, strength = 0.7, oldest = coolTime): Charge => ({ started: now - startOf(place) / speed, speed, strength, oldest });
/** Someone points at something: light comes in, and more follows for as long as they do. */
function energize(place: number, trace: number, element: HTMLElement) {
  const now = performance.now();
  const known = links.get(trace);
  if (known?.on) return;
  links.set(trace, { element, on: true, charges: [...(known?.charges ?? []), charge(place, now, rush, 0.7, connected)], next: now + flow.every });
}
function release(trace: number) {
  const link = links.get(trace);
  if (!link?.on) return;
  link.on = false;
  const { points, pads } = cells[current].traces[trace];
  const now = performance.now();
  for (const charge of link.charges.filter(({ left }) => left === undefined)) {
    charge.left = now;
    charge.stopped = (now - charge.started) * charge.speed < (pads?.[0] ?? lengthOf(points));
  }
}

function disconnect() {
  for (const { element } of links.values()) unlight(element);
  links.clear();
}

function send(now: number) {
  const { traces } = cells[current];
  const first = Math.floor(Math.random() * traces.length);
  // Light only goes to a heading that is pointed at, and in a short trace it would only blink.
  if (traces[first].pads || lengthOf(traces[first].points) < layouts[current].band * 6) return;
  const count = Math.random() < 0.7 ? 1 : 2 + Math.floor(Math.random() * 2);
  const speed = 0.31 + Math.random() * 0.13;
  const inward = Math.random() < 0.4;
  for (let i = 0; i < count && traces[first + i]?.bundle === traces[first].bundle && !traces[first + i].pads; i++) {
    sent.push({ trace: first + i, started: now + i * 95, speed: speed * (1 - 0.045 * i), inward });
  }
}

/** Where light this far along a trace is in the word on it, from the left of the word. */
function inWord(place: number, trace: number, head: number) {
  const lane = cells[place].traces[trace];
  return lane.gap!.right - (head - lane.pads![0]) - layouts[place].rows[cells[place].lanes.indexOf(lane)].left;
}

function draw(now: number) {
  if (!scene || !cells[current]) return;
  const passed = Math.min(50, now - last);
  last = now;
  const pose: Pose = trip ? trip.flight.pose(trip.at) : { x: 0, y: 0, zoom: 1 };
  const { core } = layouts[current];
  hush += ((opened && wide.matches ? 1 : 0) - hush) * (1 - Math.exp(-passed / 70));
  // Traces brighten as light goes by.
  const lamp = trip && trip.at < trip.flight.arrival ? trip.flight.at(trip.at) : undefined;
  scene.begin(pose, weight, [core.left, 0, width, height], trip ? 0 : hush);

  const at = trip ? trip.from : current;
  const zero = { x: 0, y: 0 };
  // On a narrow screen the headings scroll away, and their traces with them.
  const scrolled = (place: number) => {
    if (!layouts[place].stacked || !place) return { offset: 0, strength: 1 };
    const by = opened && place === current ? opened.view.scrollTop : (scrollerOf(place)?.scrollTop ?? 0);
    return { offset: -by, strength: Math.max(0, 1 - by / 260) };
  };
  const base = (place: number, y: number) => {
    const { offset, strength } = scrolled(place);
    const dark = places[place].element.classList.contains("unseen");
    const spreading = wave && !wave.intro && place === current;
    scene!.rest(meshes[place], { x: 0, y: y + offset }, strength, lamp && { x: lamp.x, y: lamp.y - y }, dark ? 0.5 : 1, spreading ? wave!.wave : dark ? asleep : undefined, spreading ? (now - wave!.start) / wave!.pace : -1e6);
  };
  base(at, 0);
  if (trip) {
    base(trip.to, trip.distance);
    scene.rest(trip.street, zero, 1, lamp);
  }

  if (wave) {
    const elapsed = (now - wave.start) / wave.pace;
    const { wave: spreading, intro } = wave;
    const offset = { x: 0, y: trip ? trip.distance : 0 };
    if (intro && elapsed < Wave.travel) {
      scene.cover(spreading, elapsed);
      // The text lies on top of that dark, and appears by itself.
      introduction.style.setProperty("--front", `${spreading.front(elapsed).toFixed(1)}px`);
    }
    const quiet = intro ? Math.min(1, Math.max(0, (elapsed - 800) / 700)) : 1;
    if (elapsed > 0) {
      const { calm } = cells[current];
      const seen = (point: Point) => 1 - quiet + quiet * calm(point);
      scene.wave(meshes[current], offset, spreading, elapsed, intro ? 0.85 : 0.7, quiet);
      if (intro) scene.spark(spreading.origin, offset, portraits.offsetWidth * 1.15, 0.75 * flash(elapsed, 950));
      cells[current].traces.forEach((trace, i) => {
        const radius = spreading.front(elapsed) - (spreading.spread * trace.delay) / 4;
        if (radius <= 0) return;
        const point = pointOnCircle(trace.points, spreading.origin, radius);
        if (point) {
          if (!within(point, trace.gap)) scene!.spark(point, offset, weight * (intro ? 7 : 5.5), 0.9 * seen(point) * risen(lengthOf([trace.points[0], point]), trace.rise));
        } else if (trace.via && lengthOf([spreading.origin, trace.points[trace.points.length - 1]]) < radius) {
          if (!wave!.heads.has(i)) wave!.heads.set(i, elapsed);
          const end = trace.points[trace.points.length - 1];
          scene!.spark(end, offset, weight * 9, 0.9 * flash(elapsed - wave!.heads.get(i)!, 1100) * seen(end));
        }
      });
    }
    if (elapsed > Wave.time) wave = undefined;
  }

  const mesh = meshes[at];
  const cell = cells[at];
  const { offset, strength } = scrolled(at);
  const here = { x: 0, y: offset };
  sent = sent.filter(({ trace, started, speed, inward }) => {
    const { points, via, gap } = cell.traces[trace];
    const length = lengthOf(points);
    const run = (now - started) * speed;
    const head = inward ? length - run : run;
    if (run > 0) {
      scene!.pulse(mesh, trace, here, head, speed, 0.6 * strength, { direction: inward ? -1 : 1 });
      const point = pointAt(points, head);
      if (point && !within(point, gap)) scene!.spark(point, here, weight * 7, 0.84 * cell.calm(point) * strength);
      const age = inward ? run / speed : (run - length) / speed;
      const end = points[points.length - 1];
      if (via) scene!.spark(end, here, weight * 9, 0.6 * flash(age, 900) * cell.calm(end) * strength);
    }
    return run < length + coolTime * speed;
  });

  for (const [trace, link] of links) {
    const { points, via, gap, pads } = cell.traces[trace];
    const length = lengthOf(points);
    if (link.on && !trip && now > link.next) {
      link.next = now + flow.every;
      link.charges.push(charge(at, now, flow.speed));
    }
    const stops = pads ?? (via ? [length] : []);
    const flashes = stops.map(() => 0);
    let glint: [number, number] | undefined;
    let renewed = 0;
    // From the last one to the first: where new light has been, what was left of the old is gone.
    for (const charge of [...link.charges].reverse()) {
      const { started, speed, strength: power, oldest, left, stopped } = charge;
      const tip = ((stopped ? left! : now) - started) * speed;
      const since = left === undefined ? 0 : cooled(now - left);
      // Behind light that runs on, the trace cools faster and faster.
      const pace = left === undefined || stopped ? speed : speed / (1 + (now - left) / 350);
      scene.pulse(mesh, trace, here, stopped ? tip + since * speed : tip, pace, power * strength, { oldest: oldest + since, quiet: at ? 1 : 0, span: [renewed, tip] });
      charge.cold = stopped ? since >= coolTime : Math.min((tip - length) / pace, oldest + since) >= coolTime;
      if (tip < renewed) continue;
      if (oldest < coolTime) renewed = Math.max(renewed, tip);
      const shown = stopped ? flash(now - left!, 260) : 1;
      const point = pointAt(points, tip);
      if (point && !within(point, gap)) scene.spark(point, here, weight * (speed === rush ? 9 : 7), shown * strength);
      if (pads && tip > pads[0] - 40 && tip < pads[1] + 200 && shown > (glint?.[1] ?? 0)) glint = [inWord(at, trace, tip), shown];
      stops.forEach((stop, i) => {
        if (tip >= stop) flashes[i] = Math.max(flashes[i], flash(now - started - stop / speed, 500) * (speed === rush ? 1 : 0.6));
      });
    }
    if (glint) light(link.element, ...glint);
    else unlight(link.element);
    // The pads are lit with the word, and flash when light gets to them.
    const left = Math.max(...link.charges.map((charge) => charge.left ?? now));
    const held = !pads ? 0 : link.on ? 0.75 : 0.75 * flash(now - left, 1300);
    flashes.forEach((fresh, i) => {
      const end = !pads ? points[points.length - 1] : { x: i ? gap!.left : gap!.right, y: gap!.y };
      scene!.spark(end, here, weight * (8 + 9 * fresh), Math.max(held, fresh) * strength);
    });

    link.charges = link.charges.filter(({ cold }) => !cold);
    if (!link.charges.length) links.delete(trace);
  }

  // Where you are stays connected.
  const lane = cells[current].lanes[current];
  if (current && lane) {
    const { offset, strength } = scrolled(current);
    const on = Math.min(1, (now - lit) / 500);
    scene.pulse(meshes[current], cells[current].traces.indexOf(lane), { x: 0, y: offset + (trip?.arrived ? trip.distance : 0) }, 1e6, 1, 0.55 * on * strength, { oldest: 420 });
  }

  if (trip) {
    scene.pulse(trip.way, 0, zero, trip.at, 1, 1);
    if (lamp) {
      // It goes in through the title there.
      const { rows } = layouts[trip.to];
      if (trip.to && Math.abs(lamp.y - trip.distance - (rows[trip.to].top + rows[trip.to].bottom) / 2) < 1) light(headingsOf(trip.to)[trip.to], lamp.x - rows[trip.to].left);
      const shown = sinking(trip.to, trip.flight.path, lamp);
      scene.spark(lamp, zero, 24 + weight * 9, shown);
      scene.spark(lamp, zero, 90 + weight * 20, 0.35 * shown);
    }
  } else if (trail) {
    trail.at += passed;
    scene.pulse(trail.mesh, 0, trail.offset, trail.at, 1, 1);
    if (trail.at > duration + coolTime) dropTrail();
  }
  scene.end();
}

function dropTrail() {
  if (trail) scene?.drop(trail.mesh);
  trail = undefined;
}

const busy = () => Boolean(trip || wave || trail || sent.length || links.size || performance.now() - lit < 520 || Math.abs(hush - (opened && wide.matches ? 1 : 0)) > 0.01);

function tick(now: number) {
  if (trip) move(now);
  if (now >= nextSent && !trip && !opened && ![...links.values()].some(({ on }) => on)) {
    send(now);
    nextSent = now + 1500 + Math.random() * 2000;
  }
  draw(now);
  if (busy()) frame = requestAnimationFrame(tick);
  else {
    frame = 0;
    // Dark until the next stray pulse.
    timer = window.setTimeout(run, Math.max(0, Math.min(nextSent - performance.now(), 1e6)));
  }
}

function run() {
  clearTimeout(timer);
  if (frame || document.hidden) return;
  if (still.matches) return draw(performance.now());
  last = performance.now();
  frame = requestAnimationFrame(tick);
}

document.addEventListener("visibilitychange", () => {
  cancelAnimationFrame(frame);
  frame = 0;
  run();
});
canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
canvas.addEventListener("webglcontextrestored", () => {
  endTrip();
  dropTrail();
  meshes.length = 0;
  scene = createLights();
  rebuild();
});

/* ---------- Camera ---------- */

function put(place: number, pose?: Pose, down = 0) {
  const transform = pose ? `translate(${(width / 2) * (1 - pose.zoom) - pose.x * pose.zoom}px, ${(height / 2) * (1 - pose.zoom) + (down - pose.y) * pose.zoom}px) scale(${pose.zoom})` : "";
  places[place].element.style.transform = transform;
  fields[place].style.transform = transform;
}

/** The light that arrives goes in under the content. */
const sinking = (place: number, path: Point[], point: Point) => risen(lengthOf([point, path[path.length - 1]]), cells[place].lanes[place].rise);

function fly(to: number, animate: boolean) {
  return new Promise<void>((land) => {
    const from = current;
    if (animate && scrollerOf(to)) scrollerOf(to)!.scrollTop = 0;
    sent = [];
    wave = undefined;
    dropTrail();
    for (const trace of links.keys()) release(trace);

    if (!animate || still.matches || !scene || !cells[to]) {
      disconnect();
      arrive(from, to);
      if (animate) stage.animate([{ opacity: 0 }, { opacity: 1 }], 180);
      places[to].element.classList.remove("unseen");
      run();
      return land();
    }
    const distance = Math.sign(to - from) * Math.round(height + Math.min(340, Math.max(200, height * 0.3)));
    const { traces, path } = between(cells[from], cells[to], layouts[from], layouts[to], distance);
    const { pitch } = layouts[from];
    const { left, top, bottom } = layouts[to].rows[to];
    const { gap, pads } = cells[to].lanes[to];
    const there = { ...gap!, y: gap!.y + distance };
    const flight = new Flight(path, distance, Math.min(width * 0.5, 860), { x: left, y: distance + (top + bottom) / 2 });
    const street = scene.mesh(traces, () => [55, 139, 195, 0.14], () => 1, pitch);
    // Only the light in it is drawn, by when it gets where.
    const way = scene.mesh([{ points: path, via: false, bundle: 0, delay: 0, gap: there, pads: pads && padsOf(path, there) }], () => [0, 0, 0, 0], (point) => sinking(to, path, point), pitch, (length) => flight.when(length));
    trip = { flight, from, to, distance, street, way, at: 0, rate: 1, back: false, arrived: false, land };
    // The heading that was chosen lights up, also when nothing pointed at it.
    headingsOf(from)[to].classList.add("on");
    links.set(cells[from].traces.indexOf(cells[from].lanes[to]), { element: headingsOf(from)[to], on: false, charges: [{ started: -1e6, speed: rush, strength: 0.7, oldest: 40, left: performance.now() }], next: Infinity });
    places.forEach(({ element }) => { element.inert = true; });
    root.classList.add("flying");
    fields[to].classList.add("on");
    for (const place of [from, to]) places[place].element.classList.add("near");
    if (!from) flare();
    run();
  });
}

function move(now: number) {
  const { flight, from, to, distance, land } = trip!;
  // After a stall the camera carries on from where it was instead of jumping ahead.
  const passed = Math.min(34, now - last);
  trip!.rate += ((trip!.back ? -1 : 1) - trip!.rate) * (1 - Math.exp(-passed / 80));
  trip!.at += passed * trip!.rate;
  const { at, back } = trip!;
  if (back ? at <= 0 : at >= duration) {
    const { street, way } = trip!;
    trip = undefined;
    scene!.drop(street);
    disconnect();
    if (back) scene!.drop(way);
    else trail = { mesh: way, offset: { x: 0, y: -distance }, at };
    if (wave && back) wave = undefined;
    grounded(from, to);
    if (back) arrive(to, from);
    else settleAt(to, from);
    return land();
  }
  const pose = flight.pose(at);
  put(from, pose);
  put(to, pose, distance);
  // The headings and the portraits are there all along. What belongs to them comes and goes.
  places[from].element.classList.toggle("here", at < 60);
  places[to].element.classList.toggle("here", at >= duration * 0.42);
  if (!back && !trip!.arrived && at >= flight.landed) {
    trip!.arrived = true;
    arrive(from, to);
    reveal(distance);
  }
}

function grounded(...both: number[]) {
  root.classList.remove("flying");
  for (const place of both) {
    put(place);
    places[place].element.classList.remove("near");
    unlight(headingsOf(place)[place]);
    for (const heading of headingsOf(place)) heading.classList.remove("on");
  }
}

/** The current is at a place now: that is the one to use and see. */
function arrive(from: number, to: number) {
  current = to;
  lit = performance.now();
  places.forEach(({ element }, i) => {
    element.classList.toggle("here", i === to);
    fields[i].classList.toggle("on", i === to);
  });
  if (!to) flare();
  if (!trip) settleAt(to, from);
}

/** Only the place on the screen can be used. Keys go to it when someone just came `from` another. */
function settleAt(place: number, from?: number) {
  places.forEach(({ element }, i) => { element.inert = i !== place || (Boolean(opened) && !wide.matches); });
  nextSent = still.matches ? Infinity : performance.now() + 1400;
  if (from === undefined || opened) return;
  // Coming home, the menu remembers where you were.
  (place ? scrollerOf(place) : headingsOf(0)[from])?.focus({ preventScroll: true });
}

const pieces = ":is(.bays > li, .shelf-intro, .rows > li, .blog-intro, .about-top > *, .part, .focus-grid > *, .career-thread, .approach-list > *, .contact > *, .edge)";
let revealing: { element: HTMLElement; animations: Animation[] } | undefined;

function revealed() {
  if (!revealing) return;
  const { element, animations } = revealing;
  revealing = undefined;
  element.classList.remove("unseen");
  for (const animation of animations) animation.cancel();
}

/** The first time at a place, light spreads out over all of it, and things come on as it gets to them. */
function reveal(down = 0) {
  const { element } = places[current];
  if (!element.classList.contains("unseen")) return;
  if (still.matches || !scene) return element.classList.remove("unseen");
  const { origin } = cells[current];
  const spreading = new Wave(origin, Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y)));
  const pace = 0.32;
  wave = { wave: spreading, start: performance.now(), pace, heads: new Map() };
  const pose = trip?.flight.pose(trip.at) ?? { x: 0, y: 0, zoom: 1 };
  const animations = all(pieces, element).map((piece) => {
    const { left, top, width: wide, height: tall } = piece.getBoundingClientRect();
    const at = {
      x: (left - width / 2) / pose.zoom + width / 2 + pose.x,
      y: (top - height / 2) / pose.zoom + height / 2 + pose.y - down,
    };
    // Measured to the middle of it, or to its start when it's a long line of text.
    const away = Math.hypot(at.x + Math.min(wide / 2, 150) - origin.x, at.y + Math.min(tall / 2, 120) - origin.y);
    return piece.animate([{ opacity: 0.001 }, { opacity: 1 }], { duration: 340, delay: Math.min(900, spreading.when(away) * pace), easing: "ease-out", fill: "both" });
  });
  revealing = { element, animations };
  const mine = revealing;
  Promise.allSettled(animations.map(({ finished }) => finished)).then(() => {
    if (revealing === mine) revealed();
  });
  run();
}

function endTrip() {
  if (!trip) return;
  const { to, street, way, land } = trip;
  const from = trip.from;
  trip = undefined;
  for (const mesh of [street, way]) scene?.drop(mesh);
  disconnect();
  grounded(from, to);
  if (current !== to) arrive(from, to);
  else settleAt(to, from);
  land();
}

// Current passing through the processor lights up the portraits.
function flare() {
  if (still.matches) return;
  portraits.animate([{ filter: "brightness(1)" }, { filter: "brightness(1.4)", offset: 0.3 }, { filter: "brightness(1)" }], { duration: 520 });
}

/* ---------- Pages ---------- */

let running: Animation[] = [];
const itemOf = (path: string) => all<HTMLAnchorElement>("[data-item]", places[current].element).find((item) => item.getAttribute("href") === path);
const paneOf = (place: number) => places[place].element.querySelector<HTMLElement>(".pane");
const scrolled = new Map<string, number>();

function finishRunning() {
  for (const animation of running.splice(0)) animation.finish();
}

// From where one element is to where another is. Text scales by its size, since the two may wrap differently.
function morph(from: Element, to: Element) {
  const [a, b] = [from.getBoundingClientRect(), to.getBoundingClientRect()];
  const size = (element: Element) => parseFloat(getComputedStyle(element).fontSize);
  return `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${from instanceof HTMLImageElement ? a.width / b.width : size(from) / size(to)})`;
}

const partsOf = (view: HTMLElement) => all(".rise, .back-link", view);
const fadePane = (from: number, to: number, time: number) =>
  paneOf(current)!.animate([{ opacity: from, visibility: "visible" }, { opacity: to, visibility: "visible" }], { duration: time, easing: "ease-out" });

async function open(path: string, view: HTMLElement, animate: boolean) {
  finishRunning();
  revealed();
  const item = itemOf(path);
  const cart = item?.classList.contains("cart") ? item : undefined;
  opened = { path, view };
  paneOf(current)!.inert = true;
  places[current].element.inert = !wide.matches;
  cart?.style.removeProperty("--rx");
  cart?.style.removeProperty("--ry");
  cart?.classList.add("in");
  // The contacts go in first; the current that follows opens the page.
  if (cart && animate && !still.matches) await new Promise((resolve) => setTimeout(resolve, 170));
  if (opened?.view !== view) return;

  const source = item?.querySelector("[data-morph]");
  const target = view.querySelector("[data-morph]");
  view.hidden = false;
  view.scrollTop = scrolled.get(path) ?? 0;
  root.classList.add("view-open");
  view.focus({ preventScroll: true });
  run();
  if (!animate) return;
  if (still.matches || !target) return void (running = [view.animate([{ opacity: 0 }, { opacity: 1 }], 180)]);
  const glide = { duration: 400, easing: "cubic-bezier(.3,0,.1,1)" };
  running = [
    fadePane(1, 0, 160),
    source
      ? target.animate([{ transform: morph(source, target), transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }], glide)
      : target.animate([{ opacity: 0 }, { opacity: 1 }], 220),
    ...partsOf(view).map((part) =>
      part.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: 150, easing: "cubic-bezier(.23,1,.32,1)", fill: "backwards" }),
    ),
  ];
  cart?.classList.add("away");
}

function close(animate: boolean) {
  if (!opened) return;
  finishRunning();
  const { path, view } = opened;
  const item = itemOf(path);
  scrolled.set(path, view.scrollTop);
  opened = undefined;
  paneOf(current)!.inert = false;
  places[current].element.inert = false;
  run();
  const done = () => {
    view.hidden = true;
    root.classList.remove("view-open");
    item?.classList.remove("in", "away");
  };
  if (view.hidden || !animate) return done();
  item?.scrollIntoView({ block: "nearest" });
  const [source, target] = [item?.querySelector("[data-morph]"), view.querySelector("[data-morph]")];
  const fade = { duration: 220, easing: "ease-in", fill: "forwards" } as const;
  running = [fadePane(0, 1, 260)];
  if (still.matches || !source || !target || view.scrollTop > view.clientHeight) {
    running.push(view.animate([{ opacity: 1 }, { opacity: 0 }], { ...fade, duration: 160 }));
  } else {
    running.push(
      ...partsOf(view).map((part) => part.animate([{ opacity: 1 }, { opacity: 0 }], { ...fade, duration: 110 })),
      target.animate([{ transform: "none", transformOrigin: "0 0" }, { transform: morph(source, target), transformOrigin: "0 0" }], { duration: 300, easing: "cubic-bezier(.3,0,.1,1)", fill: "forwards" }),
    );
  }
  const ending = running;
  ending[ending.length - 1].onfinish = () => {
    done();
    for (const animation of ending) animation.cancel();
    if (!opened && !trip) item?.focus({ preventScroll: true });
  };
}

/* ---------- Addresses ---------- */

let wanted = "";

async function go(path: string, { push = true, animate = true } = {}) {
  const to = placeOf(path);
  const isPlace = places[to].path === path;
  const again = wanted === path;
  wanted = path;
  if (push && path !== location.pathname) history.pushState(null, "", path);
  if (again) return;
  if (push) scrolled.delete(path);
  const coming = isPlace ? undefined : load(path);
  if (opened) close(animate && to === current && isPlace);
  describe(places[to].element);
  try {
    const flown = travel(to, path, animate);
    const view = await coming;
    if (view && wanted === path) describe(view);
    await flown;
    if (view && wanted === path) await open(path, view, animate);
  } catch {
    // Without the page's content, let the browser try, and show what it finds.
    if (wanted === path) location.assign(path);
  }
}

// On the way, turning back is quick. Anywhere else, one trip follows the other.
let landing: Promise<void> | undefined;
async function travel(to: number, path: string, animate: boolean): Promise<void> {
  if (trip) {
    trip.back = to === trip.from;
    await landing;
    if (wanted !== path) return;
  }
  if (to !== current) await (landing = fly(to, animate));
}

// The title, language and links in the header, for what is on the screen.
function describe(element: HTMLElement) {
  const { titleEn, titleFi, lang, hrefEn, hrefFi } = element.dataset;
  const title = find("title");
  const named = (value: string) => (value.includes("Juha Ala-Rantala") ? value : `${value} - Ala-Ranta.la`);
  title.setAttribute("data-title-en", named(titleEn!));
  title.setAttribute("data-title-fi", named(titleFi!));
  find<HTMLLinkElement>('link[rel="canonical"]').href = new URL(wanted, find<HTMLLinkElement>('link[rel="canonical"]').href).href;
  const brand = find<HTMLAnchorElement>(".brand", header);
  if (wanted === "/") brand.setAttribute("aria-current", "page");
  else brand.removeAttribute("aria-current");
  for (const link of all<HTMLAnchorElement>("[data-language-choice]", header)) {
    const other = link.dataset.languageChoice === "en" ? hrefEn : hrefFi;
    link.href = other ?? `${wanted}?lang=${link.dataset.languageChoice}`;
    link.toggleAttribute("data-language-in-place", !other);
  }
  setLanguage((lang as "en" | "fi" | undefined) ?? chosenLanguage());
}

const inside = (link: HTMLAnchorElement | null) => link && !link.target && link.origin === location.origin && link.pathname.endsWith("/") && placeOf(link.pathname) >= 0 && !link.hash;

document.addEventListener("click", (event) => {
  const link = (event.target as Element).closest("a");
  if (event.defaultPrevented || !inside(link) || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(link!.pathname);
});
addEventListener("popstate", () => go(location.pathname, { push: false }));

// Fetch a page when someone heads for it.
for (const type of ["pointerover", "focusin", "touchstart"]) {
  document.addEventListener(type, (event) => {
    const link = (event.target as Element).closest?.("a") ?? null;
    if (inside(link) && !places.some(({ path }) => path === link!.pathname)) load(link!.pathname).catch(() => {});
  }, { passive: true });
}

/* ---------- Scroll, swipe and keys ---------- */

const step = (by: number) => {
  const next = places[current + by];
  if (next) go(next.path);
};
const canScroll = (by: number) => {
  const box = scrollerOf(current);
  return Boolean(box && (by > 0 ? box.scrollTop + box.clientHeight < box.scrollHeight - 2 : box.scrollTop > 1));
};
let lastWheel = 0;
let lastMove = 0;
let pushed = 0;
let spent = false;

addEventListener("wheel", (event) => {
  if (event.ctrlKey) return;
  if (opened) {
    // Next to the page is still part of the page.
    if (!opened.view.contains(event.target as Node)) opened.view.scrollTop += event.deltaY;
    return;
  }
  const now = performance.now();
  // One gesture makes one move, however long a trackpad keeps coasting.
  if (now - lastWheel > 160 || (spent && now - lastMove > 1300)) {
    spent = false;
    pushed = 0;
  }
  lastWheel = now;
  if (canScroll(event.deltaY)) {
    spent = true;
    lastMove = now;
  }
  if (spent || trip) return;
  pushed += event.deltaY;
  if (Math.abs(pushed) < 40) return;
  spent = true;
  lastMove = now;
  step(Math.sign(pushed));
}, { passive: true });

let touch: { x: number; y: number; up: boolean; down: boolean } | undefined;
addEventListener("touchstart", ({ touches }) => {
  touch = touches.length === 1 && !opened ? { x: touches[0].clientX, y: touches[0].clientY, up: !canScroll(-1), down: !canScroll(1) } : undefined;
}, { passive: true });
addEventListener("touchend", ({ changedTouches }) => {
  if (!touch || opened) return;
  const x = changedTouches[0].clientX - touch.x;
  const y = changedTouches[0].clientY - touch.y;
  if (Math.abs(y) > 55 && Math.abs(y) > Math.abs(x) * 1.3 && (y < 0 ? touch.down : touch.up)) step(y < 0 ? 1 : -1);
}, { passive: true });

const directions: Record<string, Point> = { ArrowDown: { x: 0, y: 1 }, ArrowUp: { x: 0, y: -1 }, ArrowRight: { x: 1, y: 0 }, ArrowLeft: { x: -1, y: 0 } };

// The closest item in a direction, or the first one of the content when none is chosen yet.
function neighbour({ x, y }: Point) {
  const items = all("[data-item]", places[current].element);
  const active = document.activeElement as HTMLElement;
  if (!items.includes(active)) return x + y > 0 ? items.find((item) => !current || item.closest(".pane")) : undefined;
  const centre = (element: Element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  };
  const from = centre(active);
  return items
    .map((item) => {
      const to = centre(item);
      const ahead = (to.x - from.x) * x + (to.y - from.y) * y;
      const aside = Math.abs((to.x - from.x) * y) + Math.abs((to.y - from.y) * x);
      return { item, ahead, distance: ahead + aside * 2 };
    })
    .filter(({ item, ahead, distance }) => item !== active && ahead > 4 && distance < ahead * 3)
    .sort((a, b) => a.distance - b.distance)[0]?.item;
}

addEventListener("keydown", (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === "Escape") return void go(opened ? places[current].path : "/");
  if (opened || trip) return;
  const page = { PageDown: 1, PageUp: -1 }[event.key];
  if (page) return void (canScroll(page) || step(page));
  const direction = directions[event.key];
  if (!direction) return;
  const next = neighbour(direction);
  const by = direction.x + direction.y;
  // Off the end of a place, a long one scrolls first and then the next one comes.
  if (!next && direction.y && canScroll(by)) return;
  event.preventDefault();
  if (!next) return step(by);
  next.focus({ preventScroll: true });
  next.scrollIntoView({ block: "nearest" });
});

/* ---------- Pointing at things ---------- */

const connect = (element: HTMLElement, place: number, trace: () => number) => {
  const set = (on: boolean) => {
    element.classList.toggle("on", on);
    if (place !== current || trip || root.classList.contains("powering")) return;
    // Light of its own would only distract from this.
    nextSent = Math.max(nextSent, performance.now() + 900);
    if (still.matches) {
      if (on) links.set(trace(), { element, on, charges: [{ started: -1e6, speed: rush, strength: 0.7, oldest: connected }], next: Infinity });
      else links.delete(trace());
    } else if (on) energize(place, trace(), element);
    else release(trace());
    run();
  };
  element.addEventListener("pointerenter", () => set(true));
  element.addEventListener("pointerleave", () => set(false));
  element.addEventListener("focus", () => { if (element.matches(":focus-visible")) set(true); });
  element.addEventListener("blur", () => { if (!element.matches(":hover")) set(false); });
};
places.forEach(({ element }, place) => {
  headingsOf(place).forEach((heading, row) => {
    if (row !== place) connect(heading, place, () => cells[place].traces.indexOf(cells[place].lanes[row]));
  });
  all(".pin", element).forEach((pin, i) => connect(pin, place, () => cells[place].traces.indexOf(cells[place].pins[i])));
});

if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
  for (const cart of all(".cart")) {
    cart.addEventListener("pointermove", ({ clientX, clientY }) => {
      if (cart.classList.contains("in") || still.matches) return;
      const { left, top, width, height } = cart.getBoundingClientRect();
      cart.style.setProperty("--rx", `${((clientY - top) / height - 0.5) * -12}deg`);
      cart.style.setProperty("--ry", `${((clientX - left) / width - 0.5) * 16}deg`);
    });
    cart.addEventListener("pointerleave", () => {
      cart.style.removeProperty("--rx");
      cart.style.removeProperty("--ry");
    });
  }
}

/* ---------- Start ---------- */

let entrance: Animation[] = [];

/** The portraits land one after the other, and the last one switches the power on. */
async function powerOn() {
  const images = all<HTMLImageElement>("img", portraits);
  // Browsers may never finish decoding pictures on a page that is still hidden.
  await Promise.race([Promise.allSettled(images.map((image) => image.decode())), new Promise((resolve) => setTimeout(resolve, 300))]);
  const drop = 620;
  const delays = [0, 130, 70];
  const contact = 0.7;
  const impact = delays[1] + drop * contact;
  root.classList.add("powering");
  root.classList.remove("booting");
  for (const [i, image] of images.entries()) {
    entrance.push(image.animate([
      { transform: "translateY(-9%) scale(1.55)", opacity: 0, easing: "cubic-bezier(.5,0,.85,.55)" },
      { opacity: 1, offset: 0.45 },
      { transform: "none", opacity: 1, offset: contact, easing: "ease-out" },
      { transform: "translateY(.6%) scale(.978)", offset: 0.8, easing: "ease-in-out" },
      { transform: "none", opacity: 1 },
    ], { duration: drop, delay: delays[i], fill: "backwards" }));
    // Unlit until the power comes on, then a flash that settles.
    entrance.push(image.animate([
      { filter: "brightness(.3) saturate(.55)" },
      { filter: "brightness(.42) saturate(.6)", offset: impact / (impact + 900), easing: "ease-out" },
      { filter: "brightness(1.32) saturate(1.05)", offset: (impact + 90) / (impact + 900), easing: "ease-out" },
      { filter: "brightness(1) saturate(1)" },
    ], { duration: impact + 900, fill: "backwards" }));
  }
  const { origin } = cells[0];
  const spreading = new Wave(origin, Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y)));
  const { left, top } = introduction.getBoundingClientRect();
  introduction.style.setProperty("--from", `${origin.x - left}px ${origin.y - top}px`);
  wave = { wave: spreading, start: performance.now() + impact, pace: 1, intro: true, heads: new Map() };
  run();
  addEventListener("keydown", endEntrance, { once: true });
  setTimeout(() => lightsUp(), impact + Wave.travel);
}

/** The board is lit. Everything else gets ready out of sight. */
function lightsUp() {
  root.classList.remove("powering", "booting");
  entrance = [];
  nextSent = Math.min(nextSent, performance.now() + 700);
  if (still.matches) nextSent = Infinity;
  run();
  // Someone may already be pointing at something.
  for (const link of all(":is(.menu a, .pin):hover", places[current].element)) link.dispatchEvent(new PointerEvent("pointerenter"));
  const cold = places.filter(({ element }) => !element.classList.contains("warm"));
  const warm = () => {
    if (trip || revealing) return void setTimeout(warm, 200);
    cold.shift()?.element.classList.add("warm");
    if (cold.length) setTimeout(warm, 90);
  };
  setTimeout(warm, 60);
}

function endEntrance() {
  if (!wave?.intro) return;
  wave = undefined;
  for (const animation of entrance) animation.cancel();
  lightsUp();
}

// The first time, everything is measured at once. After that only when something moves.
let measured = "";
function measure() {
  const now = [stage.clientWidth, stage.clientHeight, devicePixelRatio, language(), ...all(".pane").map((pane) => pane.offsetHeight)].join();
  if (now === measured) return;
  const first = !measured;
  measured = now;
  if (!first) {
    endEntrance();
    endTrip();
    revealed();
  }
  root.style.setProperty("--bar", `${header.offsetHeight}px`);
  rebuild();
}

current = placeOf(location.pathname);
wanted = location.pathname;
const direct = document.querySelector<HTMLElement>(".view");
places.forEach(({ element }, i) => {
  element.classList.toggle("here", i === current);
  // Home is where the light comes from.
  if (i && !still.matches && scene) element.classList.add("unseen");
});
fields[current].classList.add("on");
if (direct) {
  keep(wanted, direct);
  opened = { path: wanted, view: direct };
  itemOf(wanted)?.classList.add("in", "away");
  paneOf(current)!.inert = true;
  places[current].element.classList.remove("unseen");
}
measure();
settleAt(current);
const booting = root.classList.contains("booting") && !still.matches && Boolean(scene);
if (booting && !current) await powerOn();
else {
  lightsUp();
  if (!direct) reveal();
}

new ResizeObserver(measure).observe(stage);
for (const pane of all(".pane")) new ResizeObserver(measure).observe(pane);
// Words change length with the language, and their traces with them.
new MutationObserver(measure).observe(root, { attributeFilter: ["lang"] });
still.addEventListener("change", () => {
  endEntrance();
  endTrip();
  nextSent = still.matches ? Infinity : performance.now() + 1000;
  run();
});
addEventListener("scroll", () => { if (layouts[current].stacked) run(); }, { passive: true, capture: true });
