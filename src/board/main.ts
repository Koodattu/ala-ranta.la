// The site is one map of boards, seen through a camera. Every address has a board
// of its own, and going there sends light along the traces between them.
import { chosenLanguage, language, setLanguage } from "../language";
import { Flight } from "./flight";
import { besides, corner, gapFor, join, type Shore } from "./land";
import { load } from "./pages";
import { planOf } from "./plans";
import { after, door, lengthOf, opposite, routeBoard, routeFront, within, type Board, type Box, type Cell, type Gap, type Point, type Side, type Trace } from "./routes";
import { routeSmall } from "./small";
import { blend, coolTime, createScene, glowOf, lineWeight, pointAt, pointOnCircle, Wave, type Color, type Mesh, type Pose, type Tone } from "./scene";

const root = document.documentElement;
const find = <T extends Element = HTMLElement>(selector: string, from: ParentNode = document) => from.querySelector<T>(selector)!;
const all = <T extends Element = HTMLElement>(selector: string, from: ParentNode = document) => [...from.querySelectorAll<T>(selector)];

const stage = find(".stage");
const under = find(".under");
const canvas = find<HTMLCanvasElement>(".circuit");
const header = find(".site-header");
const portraits = find(".photo-stack");
const introduction = find(".hero-copy");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const wide = matchMedia("(min-width: 900px), (min-width: 600px) and (orientation: landscape)");

/* ---------- The map ---------- */

type Station = {
  path: string;
  element: HTMLElement;
  /** The color under its traces. */
  ground: HTMLElement;
  /** Where it is on the map, in screens. */
  spot: Point;
  /** The place that it is opened from. */
  parent?: string;
  tone: Tone;
  title: HTMLElement;
  /** Everything on it that leads somewhere, with a trace of its own. */
  links: HTMLElement[];
  /** What is turned page by page on a small screen, and the rings for that. */
  pages: HTMLElement | null;
  pager: HTMLElement | null;
  /** Where it was scrolled to. */
  scroll: number;
  /** The side that light came in from. */
  side: Side;
  /** Measured and drawn when it is needed. */
  height: number;
  words: Box[];
  cell?: Cell;
  mesh?: Mesh;
};

const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
function colorOf(value: string): Color {
  paint.fillStyle = value;
  paint.fillRect(0, 0, 1, 1);
  const [r, g, b] = paint.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}
const tones = new Map<string, Tone>();
function toneOf(element: Element): Tone {
  const { tone: name = "home" } = element.closest<HTMLElement>("[data-tone]")!.dataset;
  if (!tones.has(name)) {
    const style = getComputedStyle(element.closest("[data-tone]")!);
    const [spark, ember, wire] = ["--spark", "--ember", "--wire"].map((color) => colorOf(style.getPropertyValue(color)));
    tones.set(name, { spark, ember, wire });
  }
  return tones.get(name)!;
}

const stations = new Map<string, Station>();
function settle(element: HTMLElement): Station {
  const { place: path = "/", spot = "0,0", parent, tone } = element.dataset;
  const [x, y] = spot.split(",").map(Number);
  const ground = document.createElement("div");
  ground.className = "ground";
  ground.dataset.tone = tone;
  stage.prepend(ground);
  if (element.parentElement !== stage) stage.append(element);
  const station: Station = {
    path, element, ground, spot: { x, y }, parent,
    tone: toneOf(element), title: find(".title", element), links: all("[data-item]", element),
    pages: element.querySelector("[data-pages]"), pager: element.querySelector(".pager"),
    scroll: 0, side: "top", height: 0, words: [],
  };
  stations.set(path, station);
  connectAll(station);
  return station;
}
/** The places that scrolling goes through. */
const places = () => [...stations.values()].filter(({ parent }) => !parent);
const linkTo = (station: Station, path: string) => station.links.findIndex((link) => link instanceof HTMLAnchorElement && link.pathname === path && link.origin === location.origin);

let home: Station;
let current: Station;

/* ---------- The circuit ---------- */

let scene: ReturnType<typeof createScene>;
const light = () => {
  const background = colorOf(getComputedStyle(root).getPropertyValue("--bg"));
  scene = createScene(canvas, background.map((value) => value / 255) as Color);
};

let width = 1;
let height = 1;
let weight = 3;
/** Drawn beyond the screen above and below, so that scrolling never runs ahead of it. */
const margin = 180;

// Larger portraits get more traces around them, not coarser ones.
const lanesAround = () => (portraits.offsetWidth > 480 ? 7 : 5);
const pitchOf = () => portraits.offsetWidth / 10 / lanesAround();
// The other boards need room for a finger between the lines on a small screen.
const pitchOn = () => Math.max(7.5, pitchOf());

/** The words themselves, however wide the element around them is. */
function spanOf(part: Element) {
  const range = document.createRange();
  range.selectNodeContents(part);
  return range.getBoundingClientRect();
}

/** Whether a heading is above the name of the board, or below it. */
const sideOf = ({ title }: Station, link: HTMLElement) => (title.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_PRECEDING ? -1 : 1);

/** Measures a board and lays out its traces. */
function ready(station: Station) {
  if (station.cell && station.height === Math.max(height, station.element.offsetHeight)) return station.cell;
  forget(station);
  const { element, title, links } = station;
  paginate(station);
  const from = element.getBoundingClientRect();
  const placed = ({ left, top, right, bottom }: DOMRect): Box => ({ left: left - from.left, top: top - from.top, right: right - from.left, bottom: bottom - from.top });
  const boxOf = (part: Element) => placed(part.getBoundingClientRect());
  const wordsOf = (part: Element) => placed(spanOf(part));
  station.height = Math.max(height, element.offsetHeight);
  station.words = [title, ...links].map((word) => {
    const label = word.querySelector<HTMLElement>("[data-label]");
    return word.closest(".menu") || word === title ? wordsOf(word) : label ? wordsOf(label) : boxOf(word);
  });
  const pitch = pitchOf();
  if (station === home) {
    const core = boxOf(portraits);
    station.cell = routeFront({
      width, height, band: portraits.offsetWidth / 10, pitch, lanes: lanesAround(),
      rows: station.words,
      core,
      stacked: core.bottom < station.words[1].top,
      copy: boxOf(introduction),
      below: boxOf(find(".hero-actions", element)).bottom,
    });
    const { left, top, right, bottom } = core;
    station.ground.style.setProperty("--at", `${(left + right) / 2}px ${(top + bottom) / 2 + (bottom - top) * 0.07}px`);
    station.ground.style.setProperty("--size", `${portraits.offsetWidth * 1.08}px ${portraits.offsetWidth * 0.57}px`);
  } else {
    const [monitor, dock, brink] = [".chips", "[data-dock]", ".brink"].map((part) => element.querySelector(part));
    const isHidden = (link: HTMLElement) => !link.getClientRects().length || (!wide.matches && link.matches(".focus-card"));
    // Parts on the other pages come to the same place.
    const turned = ({ left, right, ...box }: Box): Box => {
      const by = Math.floor(left / width) * width;
      return { ...box, left: left - by, right: right - by };
    };
    const board: Board = {
      width, height: station.height, view: height, pitch: pitchOn(),
      title: station.words[0],
      ways: links.filter((link) => link.closest(".menu")).map((link) => sideOf(station, link)),
      links: links.map((link, i) => {
        const box = station.pages?.contains(link) ? turned(station.words[i + 1]) : station.words[i + 1];
        const mark = link.querySelector(".mark");
        const opens = link instanceof HTMLAnchorElement && link.origin === location.origin && link.pathname.startsWith(station.path) && !station.parent;
        return { box, mark: mark ? boxOf(mark) : undefined, opens, kind: isHidden(link) ? "hidden" : link.closest(".menu") ? "word" : "way" in link.dataset ? "way" : link.matches(".button") ? "button" : mark || link.matches(".chip, .proof a") ? "part" : "text" };
      }),
      // The header lies on top of every board.
      solids: [...header.children].map((part): Box => spanOf(part)).concat(all("[data-solid]", element).filter((part) => part.offsetHeight).map((part) => {
        const box = part.matches(".part, .blog-intro, .contact-intro, .source") ? wordsOf(part) : boxOf(part);
        // Right next to a heading a line would look like it belongs to it.
        return part.matches(".part") ? { ...box, top: box.top - 12, bottom: box.bottom + 18 } : box;
      })),
      plan: planOf(station.path),
      monitor: monitor ? boxOf(find(".monitor", element)) : undefined,
      dock: dock ? boxOf(dock) : undefined,
      pager: station.pager?.childElementCount ? boxOf(station.pager) : undefined,
      brink: brink ? boxOf(brink).left : undefined,
      wire: station.tone.wire,
    };
    station.cell = (wide.matches ? routeBoard : routeSmall)(board);
  }
  const { traces, shade, calm } = station.cell;
  station.mesh = scene?.mesh(traces, shade, calm, station === home ? pitch : pitchOn());
  reachedFrom(station, station.side);
  return station.cell;
}

/** Of the traces through the name of a board, only the one that light came in through shows. */
const showing = ({ cell, side }: Station) => {
  const names = Object.values(cell!.titles);
  return cell!.traces.filter((trace) => !names.includes(trace) || trace === cell!.titles[side]);
};
function reachedFrom(station: Station, side: Side) {
  station.side = side;
  const { cell, mesh } = station;
  if (!cell || !mesh) return;
  const { traces, titles } = cell;
  const [others, title] = [traces.length - Object.keys(titles).length, titles[side]];
  const { ranges } = mesh;
  const [first, count] = ranges[others - 1];
  mesh.parts = [[0, first + count], ...(title ? [ranges[traces.indexOf(title)]] : [])];
}

function forget(station: Station) {
  if (station === current) {
    // There may still be light in its traces.
    disconnect();
    sent = [];
  }
  if (station.mesh) scene?.drop(station.mesh);
  station.cell = station.mesh = undefined;
}

/** Measures everything again, after the screen or the words on it have changed. */
function rebuild() {
  width = stage.clientWidth;
  height = stage.clientHeight;
  weight = pitchOf() * lineWeight;
  root.style.setProperty("--pitch", `${pitchOn()}px`);
  // More than this can't be told apart, and costs time on large screens.
  scene?.resize(width, height, Math.min(devicePixelRatio, 2), margin);
  canvas.style.height = `${height + margin * 2}px`;
  stations.forEach(forget);
  ready(current);
  under.style.height = `${current.height}px`;
  root.classList.toggle("fits", !wide.matches && current.height <= height);
  draw(performance.now());
}

/* ---------- Pages ---------- */

let display = 0;

/** What doesn't fit on a small screen is turned like the pages of a book. */
function pagesOf(station: Station) {
  const { pages } = station;
  if (!pages || wide.matches) return 1;
  // Text is followed by an empty page, without which the last one couldn't be turned all the way to.
  return pages.matches(".chips") ? pageWith(station, all(".chip", pages).pop()!) + 1 : Math.round(pages.scrollWidth / pages.clientWidth) - 1;
}
const pageOf = ({ pages }: Station) => (pages && !wide.matches ? Math.round(pages.scrollLeft / pages.clientWidth) : 0);

/** A ring for each page. */
function paginate(station: Station) {
  const { pages, pager } = station;
  if (!pages || !pager) return;
  const count = pagesOf(station);
  pager.replaceChildren(...Array.from({ length: count > 1 ? count : 0 }, (_, i) => {
    const ring = document.createElement("i");
    ring.addEventListener("click", () => turn(station, i));
    // What the display shows first on each page is there in time.
    const first = pages.matches(".chips") && all(".chip", pages).find((chip) => pageWith(station, chip) === i);
    if (first) find<HTMLImageElement>(`.shot[href="${first.getAttribute("href")}"] img`, station.element).loading = "eager";
    return ring;
  }));
  turn(station, count > 1 ? pageOf(station) : 0, false);
}

function turn(station: Station, page: number, animate = true) {
  const { pages, pager, element } = station;
  if (!pages || !pager) return;
  clearTimeout(display);
  const to = clampTo(page, 0, Math.max(0, pagesOf(station) - 1));
  pages.scrollTo({ left: to * pages.clientWidth, behavior: animate && !still.matches ? "smooth" : "instant" });
  [...pager.children].forEach((ring, i) => ring.classList.toggle("on", i === to));
  // The display shows something of what is under it.
  if (animate && pages.matches(".chips")) tune(element, all(".chip", pages).find((chip) => pageWith(station, chip) === to)!.getAttribute("href"));
}
/** The page that something is on. */
const pageWith = ({ pages }: Station, part: Element) => Math.floor((part.getBoundingClientRect().left - pages!.getBoundingClientRect().left + pages!.scrollLeft) / pages!.clientWidth);
document.addEventListener("focusin", ({ target }) => {
  if (pagesOf(current) > 1 && current.pages!.contains(target as Node)) turn(current, pageWith(current, target as Element), false);
});

/* ---------- Light ---------- */

/** Light that ran into a trace while someone pointed at what it leads to. When they `left` before it got there, it stopped where it was. */
type Charge = { started: number; speed: number; strength: number; oldest: number; left?: number; stopped?: boolean; cold?: boolean };
type Link = { tone: Tone; element?: HTMLElement; on: boolean; charges: Charge[]; next: number };
type Sent = { trace: Trace; started: number; speed: number; inward: boolean };
/** What someone points at, by its trace. */
const links = new Map<Trace, Link>();
let sent: Sent[] = [];
let wave: { wave: Wave; start: number; pace: number; intro?: boolean; heads: Map<number, number> } | undefined;
type Trip = {
  flight: Flight;
  from: Station;
  to: Station;
  /** From the one board to the other, and how far down the camera is on each. */
  distance: Point;
  scroll: [number, number];
  tones: [Tone, Tone];
  /** From where the board is that the trip goes to. */
  land: Mesh;
  way: Mesh;
  /** What is seen of each board. The land is all around that. */
  views: [Box, Box];
  /** The word that the light goes in through. */
  word?: { element: HTMLElement; gap: Gap; left: number };
  link: number;
  /** When the light is there. */
  landed: number;
  at: number;
  rate: number;
  back: boolean;
  arrived: boolean;
  done: () => void;
};
let trip: Trip | undefined;
let trail: { mesh: Mesh; offset: Point; at: number; tint: [Tone, Tone, number[]] } | undefined;
let frame = 0;
let timer = 0;
let last = 0;
let nextSent = Infinity;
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
const startOf = ({ points }: Trace) => (current === home ? Math.max(0, portraits.offsetWidth * 0.35 - lengthOf([home.cell!.origin, points[0]])) : 0);
const flash = (age: number, time: number) => (age < 0 ? 0 : Math.max(0, 1 - age / time) ** 2);

/** Light in the letters of a word, this far from its left. */
function shine(element: HTMLElement | undefined, x: number, strength = 1) {
  element?.style.setProperty("--pulse", `${x.toFixed(1)}px`);
  element?.style.setProperty("--glow", `${(strength * 100).toFixed(1)}%`);
}
const dull = (element?: HTMLElement) => ["--pulse", "--glow"].forEach((name) => element?.style.removeProperty(name));

const charge = (trace: Trace, now: number, speed: number, strength = 0.7, oldest = coolTime): Charge => ({ started: now - startOf(trace) / speed, speed, strength, oldest });
/** Someone points at something: light comes in, and more follows for as long as they do. */
function energize(trace: Trace, element: HTMLElement) {
  const now = performance.now();
  const known = links.get(trace);
  if (known?.on) return;
  links.set(trace, { tone: toneOf(element), element, on: true, charges: [...(known?.charges ?? []), charge(trace, now, rush, 0.7, connected)], next: now + flow.every });
}
function release(trace: Trace) {
  const link = links.get(trace);
  if (!link?.on) return;
  link.on = false;
  const now = performance.now();
  for (const charge of link.charges.filter(({ left }) => left === undefined)) {
    charge.left = now;
    charge.stopped = (now - charge.started) * charge.speed < (trace.pads?.[0] ?? lengthOf(trace.points));
  }
}

function disconnect() {
  for (const { element } of links.values()) dull(element);
  links.clear();
}

function send(now: number) {
  const { traces } = current.cell!;
  const first = Math.floor(Math.random() * traces.length);
  // Light only goes to something that is pointed at, and in a short trace it would only blink.
  const stray = (trace?: Trace) => trace && !trace.pads && (current === home || trace.loose);
  if (!stray(traces[first]) || lengthOf(traces[first].points) < weight * 60) return;
  const count = Math.random() < 0.7 ? 1 : 2 + Math.floor(Math.random() * 2);
  const speed = 0.31 + Math.random() * 0.13;
  const inward = Math.random() < 0.4;
  for (let i = 0; i < count && traces[first + i]?.bundle === traces[first].bundle && stray(traces[first + i]); i++) {
    sent.push({ trace: traces[first + i], started: now + i * 95, speed: speed * (1 - 0.045 * i), inward });
  }
}

const zero = { x: 0, y: 0 };

function draw(now: number) {
  if (!scene || !current.cell) return;
  last = now;
  const scroll = trip ? 0 : stage.scrollTop;
  canvas.style.transform = `translateY(${scroll - margin}px)`;
  const pose: Pose = trip ? trip.flight.pose(trip.at) : { x: 0, y: scroll };
  // Traces brighten as light goes by.
  const lamp = trip && trip.at < trip.flight.arrival ? trip.flight.at(trip.at) : undefined;
  scene.begin(pose, weight, current.tone);

  const shown = trip?.from ?? current;
  const base = (station: Station, offset: Point, mesh = station.mesh!, evenly = true) => {
    const dark = station.element.classList.contains("unseen");
    const spreading = wave && !wave.intro && station === current;
    scene!.rest(mesh, offset, 1, lamp && { x: lamp.x - offset.x, y: lamp.y - offset.y }, dark ? 0.5 : 1, spreading ? wave!.wave : dark ? asleep : undefined, spreading ? (now - wave!.start) / wave!.pace : -1e6, evenly);
  };
  if (!trip) base(shown, zero);
  else {
    const { from, to, distance, views, land } = trip;
    scene.frame(views[0]);
    base(from, zero);
    scene.frame(views[1]);
    base(to, distance);
    scene.frame();
    // Closer to a board that hasn't been on yet, the land gets as dim as that.
    base(to, distance, land, false);
  }

  // Light in the board that it is on, and nowhere else.
  const inside = trip?.views;
  if (wave) {
    scene.frame(inside?.[1]);
    const elapsed = (now - wave.start) / wave.pace;
    const { wave: spreading, intro } = wave;
    const offset = trip ? trip.distance : zero;
    if (intro && elapsed < Wave.travel) {
      scene.cover(spreading, elapsed);
      // The text lies on top of that dark, and appears by itself.
      introduction.style.setProperty("--front", `${spreading.front(elapsed).toFixed(1)}px`);
    }
    const quiet = intro ? Math.min(1, Math.max(0, (elapsed - 800) / 700)) : 1;
    if (elapsed > 0) {
      const { calm } = current.cell;
      const seen = (point: Point) => 1 - quiet + quiet * calm(point);
      scene.wave(current.mesh!, offset, spreading, elapsed, intro ? 0.85 : 0.7, quiet, intro);
      if (intro) scene.spark(spreading.origin, offset, portraits.offsetWidth * 1.15, 0.75 * flash(elapsed, 950));
      showing(current).forEach((trace, i) => {
        const radius = spreading.front(elapsed) - (spreading.spread * trace.delay) / 4;
        if (radius <= 0) return;
        const point = pointOnCircle(trace.points, spreading.origin, radius);
        if (point) {
          if (!within(point, trace.gap)) scene!.spark(point, offset, weight * (intro ? 7 : 5.5), 0.9 * seen(point));
        } else if (trace.via && lengthOf([spreading.origin, trace.points[trace.points.length - 1]]) < radius) {
          if (!wave!.heads.has(i)) wave!.heads.set(i, elapsed);
          const end = trace.points[trace.points.length - 1];
          scene!.spark(end, offset, weight * 9, 0.9 * flash(elapsed - wave!.heads.get(i)!, 1100) * seen(end));
        }
      });
    }
    scene.flush(intro);
    scene.frame();
    if (elapsed > Wave.time) wave = undefined;
  }

  const mesh = shown.mesh!;
  const cell = shown.cell!;
  const numberOf = (trace: Trace) => cell.traces.indexOf(trace);
  sent = sent.filter(({ trace, started, speed, inward }) => {
    const { points, via, gap } = trace;
    const length = lengthOf(points);
    const run = (now - started) * speed;
    const head = inward ? length - run : run;
    if (run > 0) {
      scene!.pulse(mesh, numberOf(trace), zero, head, speed, 0.6, { direction: inward ? -1 : 1 });
      const point = pointAt(points, head);
      if (point && !within(point, gap)) scene!.spark(point, zero, weight * 7, 0.84 * cell.calm(point));
      const age = inward ? run / speed : (run - length) / speed;
      const end = points[points.length - 1];
      if (via) scene!.spark(end, zero, weight * 9, 0.6 * flash(age, 900) * cell.calm(end));
    }
    return run < length + coolTime * speed;
  });

  scene.frame(inside?.[0]);
  for (const [trace, link] of links) {
    const { points, via, gap, pads } = trace;
    const number = numberOf(trace);
    const color = glowOf(link.tone);
    const length = lengthOf(points);
    if (link.on && !trip && now > link.next) {
      link.next = now + flow.every;
      link.charges.push(charge(trace, now, flow.speed));
    }
    // On the way it lights the ring beside the name that it comes from, those around a word, and the via at its end.
    const stops = [...(trace.starts ? [0] : []), ...(pads ? pads.slice(trace.open ? 1 : 0) : via ? [length] : [])];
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
      scene.pulse(mesh, number, zero, stopped ? tip + since * speed : tip, pace, power, { oldest: oldest + since, quiet: shown === home ? 0 : 1, span: [renewed, tip], tint: [link.tone, link.tone, [0, 1]] });
      charge.cold = stopped ? since >= coolTime : Math.min((tip - length) / pace, oldest + since) >= coolTime;
      if (tip < renewed) continue;
      if (oldest < coolTime) renewed = Math.max(renewed, tip);
      const visible = stopped ? flash(now - left!, 260) : 1;
      const point = pointAt(points, tip);
      if (point && !within(point, gap)) scene.spark(point, zero, weight * (speed === rush ? 9 : 7), visible, color);
      if (pads && tip > pads[0] - 40 && tip < pads[1] + 200 && visible > (glint?.[1] ?? 0)) {
        // The word may be passed from either side.
        const word = shown.words[cell.lanes.indexOf(trace) + 1];
        const [a, b] = pads.map((pad) => pointAt(points, Math.max(0, pad - 0.01))!.x);
        glint = [a + (tip - pads[0]) * Math.sign(b - a) - word.left, visible];
      }
      stops.forEach((stop, i) => {
        if (tip >= stop) flashes[i] = Math.max(flashes[i], flash(now - started - stop / speed, 500) * (speed === rush ? 1 : 0.6));
      });
    }
    if (glint) shine(link.element, ...glint);
    else dull(link.element);
    // They stay lit for as long, and flash when light gets to them.
    const left = Math.max(...link.charges.map((charge) => charge.left ?? now));
    const held = link.on ? 0.75 : 0.75 * flash(now - left, 1300);
    flashes.forEach((fresh, i) => {
      const end = pointAt(points, Math.max(0, stops[i] - 0.01))!;
      scene!.spark(end, zero, weight * (8 + 9 * fresh), Math.max(held, fresh), color);
    });

    link.charges = link.charges.filter(({ cold }) => !cold);
    if (!link.charges.length) links.delete(trace);
  }

  // Where you are stays connected, up to its name, until you leave.
  const title = current.cell.titles[current.side];
  const connected = trip && !trip.arrived ? Math.max(0, 1 - trip.at / 300) : Math.min(1, (now - lit) / 500);
  if (title && connected) {
    scene.frame(inside?.[trip!.arrived ? 1 : 0]);
    scene.pulse(current.mesh!, current.cell.traces.indexOf(title), trip?.arrived ? trip.distance : zero, 1e6, 1, 0.55 * connected, { oldest: 420, span: [1, 1e6] });
  }
  scene.frame();

  if (trip) {
    const { flight, tones: [before, after], word } = trip;
    scene.pulse(trip.way, 0, zero, trip.at, 1, 1, { tint: [before, after, turning(flight)] });
    if (lamp) {
      const [start, end] = turning(flight);
      const color = blend(glowOf(before), glowOf(after), Math.min(1, Math.max(0, (trip.at - start) / (end - start))));
      if (word && Math.abs(lamp.y - word.gap.y) < 1 && lamp.x > word.gap.left - 60 && lamp.x < word.gap.right + 60) shine(word.element, lamp.x - word.left);
      const visible = word && within(lamp, word.gap) ? 0 : 1;
      scene.spark(lamp, zero, 24 + weight * 9, visible, color);
      scene.spark(lamp, zero, 90 + weight * 20, 0.35 * visible, color);
    }
  } else if (trail) {
    trail.at += Math.min(50, now - trailed);
    scene.pulse(trail.mesh, 0, trail.offset, trail.at, 1, 1, { tint: trail.tint });
    if (trail.at > trail.tint[2][1] + coolTime + 1500) dropTrail();
  }
  trailed = now;
  scene.flush();
}
let trailed = 0;
/** Between these times on a trip, the light takes on the color of where it is going. */
const turning = ({ duration }: Flight) => [duration * 0.28, duration * 0.62];

function dropTrail() {
  if (trail) scene?.drop(trail.mesh);
  trail = undefined;
}

const busy = () => Boolean(trip || wave || trail || sent.length || links.size || performance.now() - lit < 520);

function tick(now: number) {
  if (trip) move(now);
  if (now >= nextSent && !trip && ![...links.values()].some(({ on }) => on)) {
    send(now);
    nextSent = now + 1500 + Math.random() * 2000;
  }
  draw(now);
  if (busy()) frame = requestAnimationFrame(tick);
  else {
    frame = 0;
    // Nothing moves until the next stray pulse.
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
  trail = undefined;
  for (const station of stations.values()) station.cell = station.mesh = undefined;
  light();
  rebuild();
});
stage.addEventListener("scroll", () => {
  root.classList.toggle("moved", stage.scrollTop > 8);
  run();
}, { passive: true });

/* ---------- Camera ---------- */

/** Puts a board where the camera sees it. */
function put({ element }: Station, pose?: Pose, { x, y } = zero) {
  element.style.transform = pose ? `translate(${x - pose.x}px, ${y - pose.y}px)` : "";
}

/** Whether a board opens from a line over the right edge of the one that it belongs to. */
const opensFrom = (parent: Station, child: Station) => child.parent === parent.path && Boolean(door(parent.cell!, linkTo(parent, child.path), "right", width, parent.height));
/** Whether the way to another board is up or down. */
function wayTo(from: Station, to: Station): Side {
  // The order of the headings is the one from the top down.
  const order = places().map(({ path }) => path);
  const [a, b] = [from, to].map(({ path, parent }) => order.indexOf(parent ?? path));
  const link = from.links[linkTo(from, to.path)];
  return (b - a || (to.parent === from.path ? 1 : from.parent === to.path ? -1 : link ? sideOf(from, link) : to.spot.y - from.spot.y)) > 0 ? "bottom" : "top";
}

/** The last stretch of a line that is seen, up to where it leaves the screen. */
function stretch(points: Point[], { left, top, right, bottom }: Box): Point[] | undefined {
  const seen: Point[] = [];
  for (let i = points.length - 1; i > 0; i--) {
    const [a, b] = [points[i - 1], points[i]];
    let [enter, leave] = [0, 1];
    for (const [at, by, low, high] of [[a.x, b.x - a.x, left, right], [a.y, b.y - a.y, top, bottom]]) {
      if (!by) {
        if (at < low || at > high) leave = -1;
        continue;
      }
      const [near, far] = [(low - at) / by, (high - at) / by].sort((p, q) => p - q);
      enter = Math.max(enter, near);
      leave = Math.min(leave, far);
    }
    if (enter >= leave) {
      if (seen.length) break;
      continue;
    }
    const at = (share: number) => (share === 0 ? a : share === 1 ? b : { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share });
    if (!seen.length) seen.push(at(leave));
    seen.unshift(at(enter));
    if (enter) break;
  }
  return seen.length ? seen : undefined;
}

/** The way of the light on a board, from a word or a part to the edge of what is seen of it. */
function wayOut(station: Station, link: number, side: Side, scroll: number) {
  const cell = station.cell!;
  const trace = door(cell, link, side, width, station.height)!;
  const view = { left: 0, top: scroll, right: width, bottom: scroll + height };
  const seen = (points: Point[]) => {
    const part = stretch(points, view);
    if (part) return part;
    // It starts further away: then the light comes along the rail next to the headings.
    const { x, y } = tip((cell.titles[side] ?? trace).points);
    const [from, middle] = [{ left: 0, right: width, top: x, bottom: x }[side], scroll + height / 2];
    return side === "left" || side === "right" ? [{ x: width / 2, y: clampTo(y, scroll, scroll + height) }, { x: from, y: clampTo(y, scroll, scroll + height) }] : [{ x, y: middle }, { x, y: side === "top" ? scroll : scroll + height }];
  };
  return { trace, view, seen };
}
/** A long board fades out a bit further than it is seen, instead of reaching over the next one. */
function fade({ element, height: whole }: Station, scroll: number) {
  if (whole <= height) return;
  const edge = 110;
  element.style.maskImage = `linear-gradient(#0000 ${scroll - edge}px, #000 ${scroll}px ${scroll + height}px, #0000 ${scroll + height + edge}px)`;
}
const tip = (points: Point[]) => points[points.length - 1];
const clampTo = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function fly(to: Station, animate: boolean) {
  return new Promise<void>((done) => {
    const from = current;
    const down = from.parent === to.path ? to.scroll : 0;
    from.scroll = stage.scrollTop;
    sent = [];
    wave = undefined;
    dropTrail();
    for (const trace of links.keys()) release(trace);

    if (!animate || still.matches || !scene) {
      disconnect();
      ready(to);
      arrive(to);
      ground(to, down);
      if (animate) stage.animate([{ opacity: 0 }, { opacity: 1 }], 180);
      to.element.classList.remove("unseen");
      settleAt(from);
      run();
      return done();
    }

    const [a, b] = [ready(from), ready(to)];
    // At its beginning, or where what comes back was opened.
    const opened = to.links[linkTo(to, from.path)];
    turn(to, opened && to.pages?.contains(opened) ? pageWith(to, opened) : 0, false);
    // Back from a board is the same way as to it.
    const [opens, closes] = [opensFrom(from, to), opensFrom(to, from)];
    const side = opens ? "right" : closes ? "top" : wayTo(from, to);
    const into = opens ? "top" : closes ? "right" : opposite[side];
    const chosen = [to.path, to.parent, `/${to.path.split("/")[1]}/`].reduce((found, path) => (found < 0 && path ? linkTo(from, path) : found), -1);
    const entry = closes ? linkTo(to, from.path) : to === home ? linkTo(home, from.parent ?? from.path) : -1;
    if (!closes) reachedFrom(to, into);
    const [exit, entrance] = [wayOut(from, chosen, side, from.scroll), wayOut(to, entry, into, down)];
    const link = exit.trace === a.titles[side] ? -1 : chosen;
    const out = exit.seen(after(exit.trace));
    const inward = entrance.seen(entrance.trace.points);
    // How far the camera goes. Nothing is ever in the way between two boards, so it always goes straight.
    const pitch = pitchOn();
    const [last, first] = [tip(out), tip(inward)];
    const beside = opens ? besides(width, height, last.y - from.scroll) : besides(width, height, first.y - down);
    const x = clampTo((to.spot.x - from.spot.x) * 0.7, -1, 1) * 0.4 * width;
    const y = height + gapFor(height, x, pitch);
    const [across, along] = opens ? [beside.x, beside.y] : closes ? [-beside.x, -beside.y] : [x, side === "top" ? -y : y];
    const distance = { x: across, y: along + from.scroll - down };
    const shift = ({ x, y }: Point) => ({ x: x + distance.x, y: y + distance.y });
    const inside = inward.slice().reverse().map(shift);
    const seenOf = ({ left, top, right, bottom }: Box, move: Point): Box => ({ left: left + move.x, top: top + move.y, right: right + move.x, bottom: bottom + move.y });
    const views: [Box, Box] = [exit.view, seenOf(entrance.view, distance)];
    const shores: Shore[] = [{ traces: showing(from), view: views[0], move: zero, light: last }, { traces: showing(to), view: views[1], move: distance, light: inside[0] }];
    const up = side === "top";
    if (up) shores.reverse();
    const { traces, way } = (opens || closes ? corner : join)(shores[0], shores[1], pitch);
    if (up) way.reverse();
    const path = [...out, ...way.slice(1, -1), ...inside].filter((p, i, points) => !i || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 0.01);
    const flight = new Flight(path, { x: 0, y: from.scroll }, { x: distance.x, y: distance.y + down }, width, height, entry >= 0);
    // The light goes into the name of a board and stays there: the ring on the other side of it is dark.
    const { trace } = entrance;
    const open = trace === b.titles[into];
    const gap = trace.gap && inside.some(({ y }) => Math.abs(y - trace.gap!.y - distance.y) < 1) ? { left: trace.gap.left + distance.x, right: trace.gap.right + distance.x + (open ? 20 : 0), y: trace.gap.y + distance.y } : undefined;
    const named = entry < 0 ? to.title : to.links[entry];
    const tones: [Tone, Tone] = [link < 0 ? from.tone : toneOf(from.links[link]), to.tone];
    // Each trace has the color of the board that it is close to.
    const between = (point: Point) => {
      const sides = views.map(({ left, top, right, bottom }) => {
        const edge = { x: clampTo(point.x, left, right), y: clampTo(point.y, top, bottom) };
        return { edge, away: Math.hypot(point.x - edge.x, point.y - edge.y) };
      });
      return { edges: sides.map(({ edge }) => edge), share: sides[0].away / (sides[0].away + sides[1].away || 1) };
    };
    const back = ({ x, y }: Point) => ({ x: x - distance.x, y: y - distance.y });
    const mixed = (point: Point) => {
      const { edges, share } = between(shift(point));
      const [near, far] = [a.shade(edges[0]), b.shade(back(edges[1]))];
      return near.map((value, i) => value + (far[i] - value) * share) as [number, number, number, number];
    };
    trip = {
      flight, from, to, distance, scroll: [from.scroll, down], tones, link, views,
      land: scene.mesh(traces.map((trace) => ({ ...trace, points: trace.points.map(back), bundle: 0, delay: 0 })), mixed, (point) => between(shift(point)).share, pitch),
      // Only the light in it is drawn, by when it gets where.
      way: scene.mesh([{ points: path, via: false, bundle: 0, delay: 0, gap, pads: gap && [0, 0], open }], () => [0, 0, 0, 0], () => 1, pitch, (length) => flight.when(length)),
      word: gap && { element: named, gap, left: to.words[entry + 1].left + distance.x },
      landed: flight.when(flight.length - lengthOf(inside) + (gap ? 40 : 0)),
      at: 0, rate: 1, back: false, arrived: false, done,
    };
    if (link >= 0) {
      // What was chosen lights up, also when nothing pointed at it.
      from.links[link].classList.add("on");
      if (a.lanes[link]) links.set(a.lanes[link], { tone: tones[0], element: from.links[link], on: false, charges: [{ started: -1e6, speed: rush, strength: 0.7, oldest: 40, left: performance.now() }], next: Infinity });
    }
    for (const { element } of stations.values()) element.inert = true;
    root.classList.add("flying");
    root.style.setProperty("--trip", `${Math.round(flight.duration)}ms`);
    from.ground.classList.remove("on");
    to.ground.classList.add("on");
    from.element.classList.remove("settled");
    for (const { element } of [from, to]) element.classList.add("near");
    put(from, { x: 0, y: from.scroll });
    put(to, { x: 0, y: from.scroll }, distance);
    fade(from, from.scroll);
    fade(to, down);
    stage.scrollTop = 0;
    under.style.height = `${height}px`;
    if (from === home) flare();
    run();
  });
}

function move(now: number) {
  const { flight, from, to, distance, scroll, done } = trip!;
  // After a stall the camera carries on from where it was instead of jumping ahead.
  const passed = Math.min(34, now - last);
  trip!.rate += ((trip!.back ? -1 : 1) - trip!.rate) * (1 - Math.exp(-passed / 80));
  trip!.at += passed * trip!.rate;
  const { at, back, tones } = trip!;
  if (back ? at <= 0 : at >= flight.duration) {
    const { land, way } = trip!;
    trip = undefined;
    scene!.drop(land);
    disconnect();
    if (back) scene!.drop(way);
    else trail = { mesh: way, offset: { x: -distance.x, y: -distance.y }, at, tint: [...tones, turning(flight)] };
    if (wave && back) wave = undefined;
    if (back) arrive(from);
    ground(current, scroll[back ? 0 : 1], from, to);
    settleAt(back ? to : from);
    return done();
  }
  const pose = flight.pose(at);
  put(from, pose);
  put(to, pose, distance);
  if (!back && !trip!.arrived && at >= trip!.landed) {
    trip!.arrived = true;
    arrive(to);
    reveal(distance);
  }
}

/** The camera stands still at a board, which can be scrolled now. */
function ground(station: Station, down: number, ...both: Station[]) {
  root.classList.remove("flying");
  for (const other of both) {
    put(other);
    other.element.classList.remove("near");
    other.element.style.maskImage = "";
    dull(other.title);
    for (const link of other.links) link.classList.remove("on");
  }
  for (const { element, ground } of stations.values()) {
    element.classList.toggle("settled", element === station.element);
    ground.classList.toggle("on", ground === station.ground);
  }
  under.style.height = `${station.height}px`;
  root.classList.toggle("fits", !wide.matches && station.height <= height);
  stage.scrollTop = down;
  header.dataset.tone = station.element.dataset.tone;
}

/** The current is at a board now: that is the one to use and see. */
function arrive(to: Station) {
  current = to;
  lit = performance.now();
  for (const { element } of stations.values()) element.classList.toggle("here", element === to.element);
  if (to === home) flare();
}

/** Only the board on the screen can be used. Keys go to it when someone just came `from` another. */
function settleAt(from?: Station) {
  for (const { element } of stations.values()) element.inert = element !== current.element;
  nextSent = still.matches ? Infinity : performance.now() + 1400;
  if (!from) return;
  // Coming back, what you opened is where you left it.
  const back = linkTo(current, from.path);
  const item = current === home || from.parent === current.path ? current.links[back] : undefined;
  (item ?? current.element).focus({ preventScroll: true });
}

const pieces = ":is(.pane > :not(.chips, .modules, .ways, .brink), .chips > li, .modules > li, .ways > li)";
let revealing: { element: HTMLElement; animations: Animation[] } | undefined;

function revealed() {
  if (!revealing) return;
  const { element, animations } = revealing;
  revealing = undefined;
  element.classList.remove("unseen");
  for (const animation of animations) animation.cancel();
}

/** The first time at a board, light spreads out over all of it, and things come on as it gets to them. */
function reveal(away = zero) {
  const { element } = current;
  if (!element.classList.contains("unseen")) return;
  if (still.matches || !scene) return element.classList.remove("unseen");
  const { origin } = current.cell!;
  const spreading = new Wave(origin, Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y)));
  const pace = 0.32;
  wave = { wave: spreading, start: performance.now(), pace, heads: new Map() };
  const pose = trip?.flight.pose(trip.at) ?? zero;
  const animations = all(pieces, element).map((piece) => {
    const { left, top, width: wide, height: tall } = piece.getBoundingClientRect();
    const at = {
      x: left + pose.x - away.x,
      y: top + pose.y - away.y,
    };
    // Measured to the middle of it, or to its start when it's a long line of text.
    const far = Math.hypot(at.x + Math.min(wide / 2, 150) - origin.x, at.y + Math.min(tall / 2, 120) - origin.y);
    return piece.animate([{ opacity: 0.001 }, { opacity: 1 }], { duration: 340, delay: Math.min(900, spreading.when(far) * pace), easing: "ease-out", fill: "both" });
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
  const { from, to, land, way, scroll, done } = trip;
  trip = undefined;
  for (const mesh of [land, way]) scene?.drop(mesh);
  disconnect();
  if (current !== to) arrive(to);
  ground(to, scroll[1], from, to);
  settleAt(from);
  done();
}

// Current passing through the processor lights up the portraits.
function flare() {
  if (still.matches) return;
  portraits.animate([{ filter: "brightness(1)" }, { filter: "brightness(1.4)", offset: 0.3 }, { filter: "brightness(1)" }], { duration: 520 });
}

/* ---------- Addresses ---------- */

let wanted = "";

async function go(path: string, { push = true, animate = true } = {}) {
  const again = wanted === path;
  wanted = path;
  if (push && path !== location.pathname) history.pushState(null, "", path);
  if (again) return;
  try {
    let to = stations.get(path);
    if (!to) {
      const element = await load(path);
      to = stations.get(path) ?? settle(element);
      if (scene && !still.matches) element.classList.add("unseen");
    }
    if (wanted !== path) return;
    describe(to.element);
    await travel(to, animate);
  } catch {
    // Without the board, let the browser try, and show what it finds.
    if (wanted === path) location.assign(path);
  }
}

// On the way, turning back is quick. Anywhere else, one trip follows the other.
let landing: Promise<void> | undefined;
async function travel(to: Station, animate: boolean): Promise<void> {
  if (trip) {
    trip.back = to === trip.from;
    await landing;
    if (wanted !== to.path) return;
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

const inside = (link: HTMLAnchorElement | null) => link && !link.target && link.origin === location.origin && link.pathname.endsWith("/") && stations.has(`/${link.pathname.split("/")[1]}/`.replace("//", "/")) && !link.hash;

document.addEventListener("click", (event) => {
  const link = (event.target as Element).closest("a");
  if (event.defaultPrevented || !inside(link) || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(link!.pathname);
});
addEventListener("popstate", () => go(location.pathname, { push: false }));

// Fetch a board when someone heads for it.
for (const type of ["pointerover", "focusin", "touchstart"]) {
  document.addEventListener(type, (event) => {
    const link = (event.target as Element).closest?.("a") ?? null;
    if (inside(link) && !stations.has(link!.pathname)) load(link!.pathname).catch(() => {});
  }, { passive: true });
}

/* ---------- Scroll, swipe and keys ---------- */

const step = (by: number) => {
  const order = places();
  const at = order.indexOf(current);
  const next = at < 0 ? undefined : order[at + by];
  if (next) go(next.path);
};
/** From one page of the same kind to the next. */
const beside = (by: number) => {
  const words = current.links.filter((link): link is HTMLAnchorElement => link.matches(".menu a"));
  const next = by < 0 ? words.filter((link) => sideOf(current, link) < 0).pop() : words.find((link) => sideOf(current, link) > 0);
  if (next) go(next.pathname);
};
const canScroll = (by: number) => (by > 0 ? stage.scrollTop + stage.clientHeight < stage.scrollHeight - 2 : stage.scrollTop > 1);
let lastWheel = 0;
let lastMove = 0;
let pushed = 0;
let spent = false;

addEventListener("wheel", (event) => {
  if (event.ctrlKey) return;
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

/** A finger goes on to the next board, or turns the page along with it. */
let touch: { x: number; y: number; up: boolean; down: boolean; from: number; turns?: boolean } | undefined;
addEventListener("touchstart", ({ touches }) => {
  const [{ clientX: x, clientY: y }] = touches;
  touch = touches.length === 1 && !trip ? { x, y, up: !canScroll(-1), down: !canScroll(1), from: current.pages?.scrollLeft ?? 0 } : undefined;
}, { passive: true });
addEventListener("touchmove", ({ touches }) => {
  if (!touch) return;
  const [x, y] = [touches[0].clientX - touch.x, touches[0].clientY - touch.y];
  if (!touch.turns && Math.abs(y) > 44 && Math.abs(y) > Math.abs(x) * 1.3) {
    const by = y < 0 ? 1 : -1;
    const free = by > 0 ? touch.down : touch.up;
    touch = undefined;
    if (free) current.parent ? beside(by) : step(by);
  } else if (touch.turns || (pagesOf(current) > 1 && Math.abs(x) > 10 && Math.abs(x) > Math.abs(y) * 1.3)) {
    touch.turns = true;
    current.pages!.scrollLeft = touch.from - x;
  }
}, { passive: true });
for (const type of ["touchend", "touchcancel"] as const) {
  addEventListener(type, ({ changedTouches }) => {
    if (touch?.turns) {
      const x = changedTouches[0].clientX - touch.x;
      turn(current, Math.round(touch.from / width) + (Math.abs(x) > 36 ? -Math.sign(x) : 0));
    }
    touch = undefined;
  }, { passive: true });
}

const directions: Record<string, Point> = { ArrowDown: { x: 0, y: 1 }, ArrowUp: { x: 0, y: -1 }, ArrowRight: { x: 1, y: 0 }, ArrowLeft: { x: -1, y: 0 } };

// The closest item in a direction, or the first one of the content when none is chosen yet.
function neighbour({ x, y }: Point) {
  const items = all("[data-item]", current.element);
  const active = document.activeElement as HTMLElement;
  if (!items.includes(active)) return x + y > 0 ? items.find((item) => current === home || item.closest(".pane")) : undefined;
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
  if (event.key === "Escape") return void go((trip?.to ?? current).parent ?? "/");
  if (trip) return;
  const page = { PageDown: 1, PageUp: -1 }[event.key];
  if (page) return void (canScroll(page) || step(page));
  const direction = directions[event.key];
  if (!direction) return;
  const next = neighbour(direction);
  const by = direction.x + direction.y;
  // Off the end of a board, a long one scrolls first and then the next one comes.
  if (!next && direction.y && canScroll(by)) return;
  event.preventDefault();
  if (!next) return step(by);
  next.focus({ preventScroll: true });
  next.scrollIntoView({ block: "nearest" });
});

/* ---------- Pointing at things ---------- */

function connectAll(station: Station) {
  station.links.forEach((element, i) => {
    const set = (on: boolean) => {
      element.classList.toggle("on", on);
      if (station !== current || trip || root.classList.contains("powering")) return;
      const trace = ready(station).lanes[i];
      if (!trace) return;
      // Light of its own would only distract from this.
      nextSent = Math.max(nextSent, performance.now() + 900);
      if (still.matches) {
        if (on) links.set(trace, { tone: toneOf(element), element, on, charges: [{ started: -1e6, speed: rush, strength: 0.7, oldest: connected }], next: Infinity });
        else links.delete(trace);
      } else if (on) energize(trace, element);
      else release(trace);
      if (on) show(station, element, still.matches ? 0 : lengthOf(trace.points) / rush);
      run();
    };
    element.addEventListener("pointerenter", () => set(true));
    element.addEventListener("pointerleave", () => set(false));
    element.addEventListener("focus", () => { if (element.matches(":focus-visible")) set(true); });
    element.addEventListener("blur", () => { if (!element.matches(":hover")) set(false); });
  });
}

/** What a part is about comes on the display, when the light from it gets there. */
function show({ element }: Station, part: HTMLElement, after: number) {
  if (!part.matches(".chip")) return;
  const path = part.getAttribute("href");
  clearTimeout(display);
  display = window.setTimeout(() => tune(element, path), after);
}
function tune(element: HTMLElement, path: string | null) {
  for (const shot of all(".shot", element)) shot.classList.toggle("live", shot.getAttribute("href") === path);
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
  const { origin } = home.cell!;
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
  for (const link of all("[data-item]:hover", current.element)) link.dispatchEvent(new PointerEvent("pointerenter"));
  warmUp();
}

let warming = 0;
/** One at a time, so that nothing on the screen has to wait. */
function warmUp() {
  clearTimeout(warming);
  warming = window.setTimeout(() => {
    if (trip || revealing) return warmUp();
    const next = places().find((station) => !station.cell);
    if (!next) return;
    next.element.classList.add("warm");
    ready(next);
    warmUp();
  }, 90);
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
  const now = [stage.clientWidth, stage.clientHeight, devicePixelRatio, language(), current.element.offsetHeight].join();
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
  if (!first) warmUp();
}

light();
for (const element of all(".place")) settle(element);
home = stations.get("/")!;
current = stations.get(location.pathname) ?? home;
wanted = location.pathname;
for (const { element } of stations.values()) {
  element.classList.toggle("here", element === current.element);
  // Home is where the light comes from.
  if (element !== home.element && !still.matches && scene) element.classList.add("unseen");
}
if (current.parent) current.element.classList.remove("unseen");
describe(current.element);
measure();
ground(current, 0);
settleAt();
const booting = root.classList.contains("booting") && !still.matches && Boolean(scene);
if (booting && current === home) await powerOn();
else {
  lightsUp();
  reveal();
}

const watch = new ResizeObserver(measure);
watch.observe(stage);
for (const { element } of stations.values()) watch.observe(element);
// Words change length with the language, and their traces with them.
new MutationObserver(measure).observe(root, { attributeFilter: ["lang"] });
still.addEventListener("change", () => {
  endEntrance();
  endTrip();
  nextSent = still.matches ? Infinity : performance.now() + 1000;
  run();
});
