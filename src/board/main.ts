// The site is one map of boards, seen through a camera. Every address has a board
// of its own, and going there sends light along the traces between them.
import { chosenLanguage, language, setLanguage } from "../language";
import { Flight } from "./flight";
import { ends, gapFor, join, type Shore } from "./land";
import { load } from "./pages";
import { planOf } from "./plans";
import { after, door, lengthOf, opposite, pass, routeBoard, routeFront, within, type Board, type Box, type Cell, type Gap, type Point, type Side, type Trace } from "./routes";
import { rail, routeMenu, routeSmall } from "./small";
import { blend, coolTime, createScene, glowOf, lineWeight, pointAt, pointOnCircle, Wave, type Color, type Fill, type Look, type Mesh, type Pose, type Tone } from "./scene";
import { behind, partsOn, shapesOf, type Behind } from "./surface";

const root = document.documentElement;
const find = <T extends Element = HTMLElement>(selector: string, from: ParentNode = document) => from.querySelector<T>(selector)!;
const all = <T extends Element = HTMLElement>(selector: string, from: ParentNode = document) => [...from.querySelectorAll<T>(selector)];

const stage = find(".stage");
const under = find(".under");
const canvas = find<HTMLCanvasElement>(".circuit");
const header = find(".site-header");
const portraits = find(".photo-stack");
const button = find(".menu-button");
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
  /** Where it was scrolled to. */
  scroll: number;
  /** The side that light came in from. */
  side: Side;
  /** Measured and drawn when it is needed. */
  height: number;
  words: Box[];
  /** Where its display is. */
  display?: number;
  /** Where it ends on the right, when that is in sight. */
  brink?: number;
  cell?: Cell;
  mesh?: Mesh;
  /** What goes on along the other side, and the parts on this one. */
  behind?: { lines: Behind[]; mesh: Mesh };
  parts?: Fill;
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
    const [spark, ember, wire, ground] = ["--spark", "--ember", "--wire", "--bg"].map((color) => colorOf(style.getPropertyValue(color)));
    tones.set(name, { spark, ember, wire, ground });
  }
  return tones.get(name)!;
}

const stations = new Map<string, Station>();
/** What is known of a board before it is measured. */
const boardOf = (element: HTMLElement, ground: HTMLElement): Omit<Station, "path" | "spot" | "title"> => ({
  element, ground, tone: toneOf(element), links: all("[data-item]", element), scroll: 0, side: "top", height: 0, words: [],
});
function settle(element: HTMLElement): Station {
  const { place: path = "/", spot = "0,0", parent, tone } = element.dataset;
  const [x, y] = spot.split(",").map(Number);
  const ground = document.createElement("div");
  ground.className = "ground";
  ground.dataset.tone = tone;
  stage.prepend(ground);
  if (element.parentElement !== stage) stage.append(element);
  const station: Station = {
    ...boardOf(element, ground), path, spot: { x, y }, parent, title: find(".title", element), side: parent ? "left" : "top",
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
/** On a small screen all the headings are on a board of their own, to the right of the current one. */
let menu: Station;
/** What the menu is connected to on the current board. */
let joined: Trace | undefined;
/** How far the camera is over to the menu. */
let slid = 0;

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

/** Whether a line leads to nothing. */
const isStray = (station: Station, trace?: Trace) => Boolean(trace && !trace.pads && (station === home || trace.loose));

/** The other boards have room for wider lines than there are around small portraits. */
const weightOf = (station: Station) => Math.max(pitchOf() * lineWeight, station === home ? 0 : 2.6);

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
  if (station === menu) {
    const edge = width - reach();
    const { left, right, top, bottom } = { left: 0, right: width, top: stage.scrollTop, bottom: stage.scrollTop + height };
    ready(current);
    const words = station.words.slice(1);
    const at = links.indexOf(title);
    const over = ends(showing(current), { left, right, top, bottom }, zero).right.map(({ y, loose, trace }) => ({ x: edge, y: y - top, loose, trace }));
    // Home has no line for this, but the closest one that comes over from the portraits.
    const { y } = pass(words[at]).gap;
    const closest = over.length ? over.reduce((best, end) => (Math.abs(end.y - y) < Math.abs(best.y - y) ? end : best)) : undefined;
    const own = current.cell!.over;
    joined = own ?? closest?.trace;
    const from = own ? own.points[0].y - top : closest?.y ?? y;
    station.cell = routeMenu({ height, words, at, edge, from, ends: over.filter(({ trace }) => trace !== joined), wire: station.tone.wire });
  } else if (station === home) {
    const core = boxOf(portraits);
    station.cell = routeFront({
      width, height, band: portraits.offsetWidth / 10, pitch, lanes: lanesAround(),
      rows: station.words,
      core,
      stacked: core.bottom < station.words[1].top,
      copy: boxOf(introduction),
      // Without room for the buttons the headings are the last.
      below: Math.max(boxOf(find(".hero-actions", element)).bottom, tip(station.words).bottom),
    });
    const { left, top, right, bottom } = core;
    station.ground.style.setProperty("--at", `calc(var(--beyond) + ${(left + right) / 2}px) calc(var(--beyond) + ${(top + bottom) / 2 + (bottom - top) * 0.07}px)`);
    station.ground.style.setProperty("--size", `${portraits.offsetWidth * 1.08}px ${portraits.offsetWidth * 0.57}px`);
  } else {
    const [monitor, dock, brink] = [".rack", "[data-dock]", ".brink"].map((part) => element.querySelector(part));
    const back = links.findIndex((link) => link.closest(".menu") && link instanceof HTMLAnchorElement && link.pathname === station.parent);
    const isHidden = (link: HTMLElement) => !link.getClientRects().length || (!wide.matches && link.matches(".focus-card"));
    // Where the display is before it stays behind.
    element.classList.add("measured");
    const board: Board = {
      width, height: station.height, view: height, pitch: pitchOn(),
      title: station.words[0],
      ways: links.filter((link) => link.closest(".menu")).map((link) => sideOf(station, link)),
      links: links.map((link, i) => {
        const box = station.words[i + 1];
        const mark = link.querySelector(".mark");
        const opens = link instanceof HTMLAnchorElement && link.origin === location.origin && link.pathname.startsWith(station.path) && !station.parent;
        return { box, mark: mark ? boxOf(mark) : undefined, opens, kind: isHidden(link) ? "hidden" : link.closest(".menu") ? "word" : "way" in link.dataset ? "way" : link.matches(".button") ? "button" : mark || link.matches(".cart, .proof a") ? "part" : "text" };
      }),
      // The header lies on top of every board.
      solids: all("*", header).filter((part) => part.parentElement === header && part.offsetHeight).map((part): Box => spanOf(part)).concat(all("[data-solid]", element).filter((part) => part.offsetHeight).map((part) => {
        const box = part.matches(".part, .blog-intro, .contact-intro, .source") ? wordsOf(part) : boxOf(part);
        // Right next to a heading a line would look like it belongs to it.
        return part.matches(".part") ? { ...box, top: box.top - 12, bottom: box.bottom + 18 } : box;
      })),
      plan: planOf(station.path),
      monitor: monitor ? boxOf(find(".monitor", element)) : undefined,
      dock: dock ? boxOf(dock) : undefined,
      brink: brink ? boxOf(brink).left : undefined,
      back: back < 0 ? undefined : back,
      wire: station.tone.wire,
    };
    element.classList.remove("measured");
    station.display = board.monitor?.top;
    station.brink = board.brink;
    station.cell = (wide.matches ? routeBoard : routeSmall)(board);
  }
  const { traces, shade, calm } = station.cell;
  const between = station === home ? pitch : pitchOn();
  station.mesh = scene?.mesh(traces, shade, calm, between);
  if (scene && station !== menu) {
    const others = traces.filter((trace) => isStray(station, trace));
    const boxes = [header, ...(station === home ? [portraits, introduction, ...all(".hero-actions", element)] : all("[data-solid], .monitor", element))].filter((part) => part.offsetHeight).map(boxOf).concat(station.words);
    const lines = behind(others, traces, boxes, width, station.height, between);
    station.behind = { lines, mesh: scene.mesh(lines, (point) => [...station.tone.wire, 0.085 * calm(point)], calm, between) };
    station.parts = scene.shapes(shapesOf(partsOn(others, [...traces, ...lines], boxes, width, station.height, between), station.tone));
  }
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
  const [first, count] = ranges[others - 1] ?? [0, 0];
  mesh.parts = [[0, first + count], ...(title ? [ranges[traces.indexOf(title)]] : [])];
}

function forget(station: Station) {
  if (station === shown()) {
    // There may still be light in its traces.
    disconnect();
    sent = [];
  }
  if (station.mesh) scene?.drop(station.mesh);
  if (station.behind) scene?.drop(station.behind.mesh);
  if (station.parts) scene?.dropShapes(station.parts);
  station.cell = station.mesh = station.behind = station.parts = undefined;
}

/** Measures everything again, after the screen or the words on it have changed. */
function rebuild() {
  width = stage.clientWidth;
  height = stage.clientHeight;
  root.style.setProperty("--pitch", `${pitchOn()}px`);
  // More than this can't be told apart, and costs time on large screens.
  scene?.resize(width, height, Math.min(devicePixelRatio, 2), margin);
  canvas.style.height = `${height + margin * 2}px`;
  stations.forEach(forget);
  forget(menu);
  if (wide.matches && slid) {
    sliding = undefined;
    slid = 0;
    use(false);
  }
  ready(current);
  if (slid) prepare();
  slide(slid && reach());
  under.style.height = `${current.height}px`;
  draw(performance.now());
}

/* ---------- The menu ---------- */

/** As much of the other board stays in sight as a finger needs. */
const reach = () => Math.min(width * 0.86, 440);
/** The board that can be used. */
const shown = () => (slid ? menu : current);
let sliding: { from: number; to: number; start: number; done?: () => void } | undefined;

/** Lays it out next to the current board. */
function prepare() {
  const { element, tone, ground, spot, path, parent } = current;
  menu.element.dataset.tone = element.dataset.tone;
  menu.title = menu.links[linkTo(menu, parent ?? path)];
  for (const link of menu.links) link.toggleAttribute("data-now", link === menu.title);
  Object.assign(menu, { tone, ground, spot });
  forget(menu);
  ready(menu);
}

/** Moves the camera over to the menu, or back from it. */
function slide(to: number) {
  slid = to;
  const share = to / reach();
  current.element.style.transform = to ? `translateX(${-to}px)` : "";
  current.element.style.opacity = to ? `${1 - share * 0.6}` : "";
  menu.element.style.transform = `translateX(${reach() - to}px)`;
  current.ground.style.transform = to ? `translateX(${-to}px)` : "";
  root.classList.toggle("menu-open", to > 0);
}

/** Only one of the two can be used at a time. */
function use(opened: boolean) {
  button.setAttribute("aria-expanded", String(opened));
  menu.element.inert = !opened;
  current.element.inert = opened;
}

function slideTo(to: number) {
  sliding?.done?.();
  return new Promise<void>((done) => {
    use(to > 0);
    sliding = { from: slid, to, start: performance.now(), done };
    if (still.matches) glide(Infinity);
    run();
  });
}
function glide(now: number) {
  const { from, to, start, done } = sliding!;
  const share = Math.min(1, Math.max(0, now - start) / 340);
  if (share === 1) sliding = undefined;
  if (share === 1 && !to) disconnect();
  slide(from + (to - from) * (1 - (1 - share) ** 3));
  if (share === 1) done?.();
}

/** It is there from the first move on. */
function reachFor() {
  if (slid) return;
  endEntrance();
  disconnect();
  sent = [];
  for (const link of current.links) link.classList.remove("on");
  prepare();
}
async function openMenu(byKey = false) {
  if (trip) return;
  reachFor();
  slid ||= 0.01;
  const opened = slideTo(reach());
  if (byKey) menu.title.focus({ preventScroll: true });
  await opened;
}
async function closeMenu(focus = false) {
  if (!slid) return;
  await slideTo(0);
  if (focus) button.focus({ preventScroll: true });
}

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
  /** From where the board is that the trip goes to: what is on both of them outside of the screen, and their edges. */
  joint: Mesh;
  edges: Mesh;
  way: Mesh;
  /** What is seen of each board. The joint is all around that. */
  views: [Box, Box];
  /** The board that is left. When it is left from the menu, that is next to it, this far away. */
  source: Station;
  beside?: Point;
  /** The word that the light goes in through. */
  word?: { element: HTMLElement; gap: Gap; left: number };
  link: number;
  /** When the light is there, and between which times it takes on the color of that board. */
  landed: number;
  turns: [number, number];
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
const startOf = ({ points }: Trace) => (shown() === home ? Math.max(0, portraits.offsetWidth * 0.35 - lengthOf([home.cell!.origin, points[0]])) : 0);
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
  if (!isStray(current, traces[first]) || lengthOf(traces[first].points) < weight * 60) return;
  const count = Math.random() < 0.7 ? 1 : 2 + Math.floor(Math.random() * 2);
  const speed = 0.31 + Math.random() * 0.13;
  const inward = Math.random() < 0.4;
  for (let i = 0; i < count && traces[first + i]?.bundle === traces[first].bundle && isStray(current, traces[first + i]); i++) {
    sent.push({ trace: traces[first + i], started: now + i * 95, speed: speed * (1 - 0.045 * i), inward });
  }
}

const zero = { x: 0, y: 0 };

function draw(now: number) {
  if (!scene || !current.cell) return;
  last = now;
  const scroll = trip ? 0 : stage.scrollTop;
  canvas.style.transform = `translateY(${scroll - margin}px)`;
  weight = weightOf(!trip ? shown() : trip.to === home ? trip.from : trip.to);
  const pose: Pose = trip ? trip.flight.pose(trip.at) : { x: slid, y: scroll };
  // Traces brighten as light goes by.
  const lamp = trip && trip.at < trip.flight.arrival ? trip.flight.at(trip.at) : undefined;
  scene.begin(pose, weight, current.tone);

  const active = trip?.from ?? shown();
  // The menu is next to the board that it was opened from.
  const [open, atMenu] = [active === menu, { x: reach(), y: scroll }];
  const place = open && !trip ? atMenu : zero;
  /** Light goes through the parts, and not over them. */
  const tops: (() => void)[] = [];
  /** The `view` is what is seen of a board. */
  const base = (station: Station, offset: Point, { mesh = station.mesh!, evenly = true, strength = 1, view }: { mesh?: Mesh; evenly?: boolean; strength?: number; view?: Box } = {}) => {
    const dark = station.element.classList.contains("unseen");
    const spreading = wave && !wave.intro && station === current;
    const rest = (mesh: Mesh, look?: Look, share = 1, by = zero) => scene!.rest(mesh, { x: offset.x + by.x, y: offset.y + by.y }, strength * share, lamp && { x: lamp.x - offset.x, y: lamp.y - offset.y }, dark ? 0.5 : 1, spreading ? wave!.wave : dark ? asleep : undefined, spreading ? (now - wave!.start) / wave!.pace : -1e6, evenly, look);
    const own = mesh === station.mesh;
    const wide = weightOf(station) / weight;
    // Seen through the board, so a bit less sharp.
    scene!.frame(view);
    if (own && station.behind) rest(station.behind.mesh, { wide: wide * 1.1, sharp: 0.7 });
    // They lie on the board, so there is a bit of shadow below them. Thin enough that lines side by side keep the board between them.
    rest(mesh, { wide: wide * 1.3, sharp: 0.6, moat: [0, 0, 0] }, 0.5, { x: 0.5, y: 1.4 });
    rest(mesh, { wide });
    const settle = () => own && station.parts && scene!.fill(station.parts, offset, strength * (dark ? 0.6 : 1));
    if (trip || wave) settle();
    else tops.push(settle);
  };
  if (!trip) {
    base(current, zero, { strength: 1 - (slid / reach()) * 0.6 });
    if (open) base(menu, atMenu);
  } else {
    const { from, to, distance, views, joint, edges, beside } = trip;
    if (beside) base(trip.source, beside, { strength: 0.4, view: { left: beside.x, right: beside.x + width, top: 0, bottom: height } });
    base(from, zero, { view: views[0] });
    base(to, distance, { view: views[1] });
    // On the edge of a board that hasn't been on yet it is as dim as on that.
    base(to, distance, { mesh: joint, evenly: false });
    scene.rest(edges, distance, 1, undefined, 1, undefined, 0, true, { wide: 0.4 });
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
      if (trip) {
        // Up to its edge.
        scene.frame();
        scene.wave(trip.joint, offset, spreading, elapsed, 0.7);
        scene.frame(inside?.[1]);
      }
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

  const mesh = active.mesh!;
  const cell = active.cell!;
  const numberOf = (trace: Trace) => cell.traces.indexOf(trace);
  sent = sent.filter(({ trace, started, speed, inward }) => {
    const { points, via, gap } = trace;
    const length = lengthOf(points);
    const beyond = inward ? -1 : (active.behind?.lines.findIndex(({ from }) => from === trace) ?? -1);
    const run = (now - started) * speed;
    const head = inward ? length - run : run;
    if (run > 0) {
      scene!.pulse(mesh, numberOf(trace), place, head, speed, 0.6, { direction: inward ? -1 : 1 });
      const point = pointAt(points, head);
      if (point && !within(point, gap)) scene!.spark(point, place, weight * 7, 0.84 * cell.calm(point));
      const age = inward ? run / speed : (run - length) / speed;
      const end = points[points.length - 1];
      if (via) scene!.spark(end, place, weight * 9, 0.6 * flash(age, 900) * cell.calm(end));
      // Through the via it goes on along the other side.
      if (beyond >= 0 && run > length) scene!.pulse(active.behind!.mesh, beyond, place, run - length, speed, 0.22);
    }
    return run < length + (beyond < 0 ? 0 : width) + coolTime * speed;
  });
  for (const settle of tops) settle();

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
      scene.pulse(mesh, number, place, stopped ? tip + since * speed : tip, pace, power, { oldest: oldest + since, quiet: active === home ? 0 : 1, span: [renewed, tip], tint: [link.tone, link.tone, [0, 1]] });
      charge.cold = stopped ? since >= coolTime : Math.min((tip - length) / pace, oldest + since) >= coolTime;
      if (tip < renewed) continue;
      if (oldest < coolTime) renewed = Math.max(renewed, tip);
      const visible = stopped ? flash(now - left!, 260) : 1;
      const point = pointAt(points, tip);
      if (point && !within(point, gap)) scene.spark(point, place, weight * (speed === rush ? 9 : 7), visible, color);
      if (pads && tip > pads[0] - 40 && tip < pads[1] + 200 && visible > (glint?.[1] ?? 0)) {
        // The word may be passed from either side.
        const word = active.words[cell.lanes.indexOf(trace) + 1];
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
      scene!.spark(end, place, weight * (8 + 9 * fresh), Math.max(held, fresh), color);
    });

    link.charges = link.charges.filter(({ cold }) => !cold);
    if (!link.charges.length) links.delete(trace);
  }

  // Where you are stays connected, up to its name, until you leave.
  const title = current.cell.titles[current.side];
  const connected = trip && !trip.arrived ? Math.max(0, 1 - trip.at / 300) : Math.min(1, (now - lit) / 500);
  if (open && !trip?.arrived) {
    const strength = 0.7 * (trip ? connected : slid / reach());
    const source = trip?.source ?? current;
    if (joined) scene.pulse(source.mesh!, source.cell!.traces.indexOf(joined), trip?.beside ?? zero, 1e6, 1, strength, { oldest: 420, span: [0, 1e6] });
    scene.pulse(menu.mesh!, menu.links.indexOf(menu.title), place, 1e6, 1, strength, { oldest: 420, span: [0, 1e6] });
  } else if (title && connected) {
    scene.frame(inside?.[trip!.arrived ? 1 : 0]);
    scene.pulse(current.mesh!, current.cell.traces.indexOf(title), trip?.arrived ? trip.distance : zero, 1e6, 1, 0.55 * connected, { oldest: 420, span: [1, 1e6] });
  }
  scene.frame();

  if (trip) {
    const { turns, tones: [before, after], word } = trip;
    scene.pulse(trip.way, 0, zero, trip.at, 1, 1, { tint: [before, after, turns] });
    if (lamp) {
      const [start, end] = turns;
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

function dropTrail() {
  if (trail) scene?.drop(trail.mesh);
  trail = undefined;
}

const busy = () => Boolean(sliding || trip || wave || trail || sent.length || links.size || performance.now() - lit < 520);

function tick(now: number) {
  if (sliding) glide(now);
  if (trip) move(now);
  if (now >= nextSent && !trip && !slid && ![...links.values()].some(({ on }) => on)) {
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
  for (const station of [menu, ...stations.values()]) station.cell = station.mesh = station.behind = station.parts = undefined;
  light();
  rebuild();
});
stage.addEventListener("scroll", () => {
  root.classList.toggle("moved", stage.scrollTop > 8);
  passing ||= window.setTimeout(follow, 140);
  run();
}, { passive: true });

let passing = 0;
let passed: HTMLElement | undefined;
let rest = 0;
/** On a small screen the parts are scrolled under the display, which shows them from the first to the last. */
function follow() {
  passing = 0;
  // Coming back, it still shows what was opened.
  if (current.display === undefined || wide.matches || trip || slid || Math.abs(stage.scrollTop - current.scroll) < 4) return;
  const parts = current.links.filter((link) => link.matches(".cart"));
  const at = Math.round((stage.scrollTop / (current.height - height)) * (parts.length - 1));
  const part = parts[clampTo(at, 0, parts.length - 1)];
  const leave = () => {
    passed?.dispatchEvent(new PointerEvent("pointerleave"));
    passed = undefined;
  };
  clearTimeout(rest);
  rest = window.setTimeout(leave, 1200);
  if (part === passed) return;
  leave();
  passed = part;
  part.dispatchEvent(new PointerEvent("pointerenter"));
  // The next ones are there in time.
  for (const next of parts.slice(Math.max(0, at - 4), at + 5)) find<HTMLImageElement>(`.shot[href="${next.getAttribute("href")}"] img`, current.element).loading = "eager";
}

/* ---------- Camera ---------- */

/** Puts a board where the camera sees it. The menu lies on that of the board that it was opened from. */
function put(station: Station, pose?: Pose, { x, y } = zero) {
  const transform = pose ? `translate(${x - pose.x}px, ${y - pose.y}px)` : "";
  station.element.style.transform = transform;
  if (station !== menu) station.ground.style.transform = transform;
}
/** Cuts out the sheet of a board while its `edges` are in sight. The ground is where the screen is on the board. */
function cutOut({ ground }: Station, edges?: Point[], offset = zero, scroll = 0) {
  ground.classList.toggle("cut", Boolean(edges));
  ground.style.top = `${scroll}px`;
  ground.style.clipPath = edges ? `polygon(${edges.map(({ x, y }) => `${(x - offset.x).toFixed(1)}px ${(y - offset.y - scroll).toFixed(1)}px`)})` : "";
}

/** Whether a board opens from a line over the right edge of the one that it belongs to. */
const opensFrom = (parent: Station, child: Station) => child.parent === parent.path && Boolean(door(parent.cell!, linkTo(parent, child.path), "right", width, parent.height));
/** Whether the way to another board is up or down. */
function wayTo(from: Station, to: Station): Side {
  if (from === menu) return sideOf(menu, menu.links[linkTo(menu, to.path)]) < 0 ? "top" : "bottom";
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
  let trace = door(cell, link, side, width, station.height)!;
  // The display has come along with the scrolling.
  if (trace === cell.exits[link]) trace = { ...trace, points: trace.points.map(({ x, y }) => ({ x, y: y + stuckAt(station, scroll) })) };
  const view = { left: 0, top: scroll, right: width, bottom: scroll + height };
  const seen = (points: Point[]) => {
    const part = stretch(points, view);
    if (part) return part;
    // It starts further away: then the light comes along the rail next to the headings.
    const { x: at, y } = tip((cell.titles[side] ?? trace).points);
    const x = !wide.matches && cell.titles[side] ? rail : at;
    const [from, middle] = [{ left: 0, right: width, top: x, bottom: x }[side], scroll + height / 2];
    return side === "left" || side === "right" ? [{ x: width / 2, y: clampTo(y, scroll, scroll + height) }, { x: from, y: clampTo(y, scroll, scroll + height) }] : [{ x, y: middle }, { x, y: side === "top" ? scroll : scroll + height }];
  };
  return { trace, view, seen };
}
/** How far the display on a board is from its place, when it stays on the screen while the rest is scrolled. */
const stuckAt = ({ display }: Station, scroll: number) => (display === undefined || wide.matches ? 0 : Math.max(0, scroll - display + stickAt()));
const stickAt = () => header.offsetHeight + 10;
/** What is on a long board fades out before the lines that go on from it on a trip. */
function fade({ element, height: whole }: Station, scroll: number) {
  if (whole <= height) return;
  const edge = 20;
  element.style.maskImage = `linear-gradient(#0000 ${scroll - edge}px, #000 ${scroll}px ${scroll + height}px, #0000 ${scroll + height + edge}px)`;
}
/** The display is where scrolling has it, while the camera moves the board instead of that. */
function hold(station: Station, scroll?: number) {
  const display = station.element.querySelector<HTMLElement>(".monitor");
  const by = scroll === undefined ? 0 : stuckAt(station, scroll);
  if (display) display.style.translate = by ? `0 ${by}px` : "";
}
const tip = <T>(items: T[]) => items[items.length - 1];
const clampTo = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function fly(to: Station, animate: boolean) {
  return new Promise<void>((done) => {
    if (sliding) glide(Infinity);
    const source = current;
    const from = shown();
    const beside = from === menu ? { x: -reach(), y: -stage.scrollTop } : undefined;
    if (beside) use(false);
    const down = from.parent === to.path ? to.scroll : 0;
    source.scroll = stage.scrollTop;
    sent = [];
    wave = undefined;
    dropTrail();
    for (const trace of links.keys()) release(trace);

    if (!animate || still.matches || !scene) {
      disconnect();
      ready(to);
      arrive(to);
      ground(to, down, source);
      if (animate) stage.animate([{ opacity: 0 }, { opacity: 1 }], 180);
      to.element.classList.remove("unseen");
      settleAt(from);
      run();
      return done();
    }

    const [a, b] = [ready(from), ready(to)];
    // Back from a board is the same way as to it.
    const [opens, closes] = [opensFrom(from, to), opensFrom(to, from)];
    const side = opens ? "right" : closes ? "left" : wayTo(from, to);
    const into = opposite[side];
    const chosen = [to.path, to.parent, `/${to.path.split("/")[1]}/`].reduce((found, path) => (found < 0 && path ? linkTo(from, path) : found), -1);
    const entry = closes ? linkTo(to, from.path) : to === home ? linkTo(home, source.parent ?? source.path) : -1;
    if (!closes) reachedFrom(to, into);
    const [exit, entrance] = [wayOut(from, chosen, side, from.scroll), wayOut(to, entry, into, down)];
    const link = exit.trace === a.titles[side] ? -1 : chosen;
    const out = exit.seen(after(exit.trace));
    const inward = entrance.seen(entrance.trace.points);
    // The boards lie next to each other and a bit aside, wherever they are on the map. The camera goes straight from
    // the one to the other, and the light bends in between.
    const pitch = pitchOn();
    const back = side === "left" || side === "top";
    const level = side === "left" || side === "right";
    const [last, first] = [tip(out), tip(inward)];
    const between = { x: first.x - last.x, y: first.y - down - (last.y - from.scroll) };
    const aside = level ? clampTo(between.y, -width * 0.2, width * 0.2) - between.y : clampTo((to.spot.x - from.spot.x) * 0.7, -1, 1) * (0.12 + clampTo((width - 800) / 600, 0, 1) * 0.18) * width;
    const far = (level ? width : height) + gapFor(level ? width : height, aside + (level ? between.y : between.x), pitch);
    // On whole pixels, so that nothing moves when the camera gets there.
    const [across, along] = (level ? [back ? -far : far, aside] : [aside, back ? -far : far]).map((value) => Math.round(value * devicePixelRatio) / devicePixelRatio);
    const distance = { x: across, y: along + from.scroll - down };
    const shift = ({ x, y }: Point) => ({ x: x + distance.x, y: y + distance.y });
    const inside = inward.slice().reverse().map(shift);
    const seenOf = ({ left, top, right, bottom }: Box, move: Point): Box => ({ left: left + move.x, top: top + move.y, right: right + move.x, bottom: bottom + move.y });
    const views: [Box, Box] = [exit.view, seenOf(entrance.view, distance)];
    // The menu and the board next to it are one.
    const shores: Shore[] = [
      { ends: ends(showing(from), views[0], zero), view: beside ? { ...views[0], left: beside.x } : views[0], light: last, right: from.brink },
      { ends: ends(showing(to), views[1], distance), view: views[1], light: inside[0], right: to.brink && to.brink + distance.x },
    ];
    if (beside) {
      const { top, bottom } = ends(showing(source), { ...views[0], left: beside.x, right: width - reach() }, beside);
      shores[0].ends.left = [];
      shores[0].ends.top.unshift(...top);
      shores[0].ends.bottom.unshift(...bottom);
    }
    if (back) shores.reverse();
    const joint = join(shores[0], shores[1], level ? "right" : "bottom", pitch);
    if (back) {
      joint.way.reverse();
      joint.sheets.reverse();
    }
    const path = [...out, ...joint.way.slice(1, -1), ...inside].filter((p, i, points) => !i || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 0.01);
    const flight = new Flight(path, { x: 0, y: from.scroll }, { x: distance.x, y: distance.y + down }, width, height, entry >= 0);
    // The light goes into the name of a board and stays there: the ring on the other side of it is dark.
    const { trace } = entrance;
    const open = trace === b.titles[into];
    const gap = trace.gap && inside.some(({ y }) => Math.abs(y - trace.gap!.y - distance.y) < 1) ? { left: trace.gap.left + distance.x, right: trace.gap.right + distance.x + (open && !trace.open ? 20 : 0), y: trace.gap.y + distance.y } : undefined;
    const named = entry < 0 ? to.title : to.links[entry];
    const tones: [Tone, Tone] = [link < 0 ? from.tone : toneOf(from.links[link]), to.tone];
    const unshift = ({ x, y }: Point) => ({ x: x - distance.x, y: y - distance.y });
    // Each trace has the color of the board that it is on.
    const share = (point: Point) => {
      const over = joint.over(shift(point));
      return back ? 1 - over : over;
    };
    const edgeOf = ({ left, top, right, bottom }: Box, { x, y }: Point) => ({ x: clampTo(x, left, right), y: clampTo(y, top, bottom) });
    const mixed = (point: Point) => {
      const [near, far] = [a.shade(edgeOf(views[0], shift(point))), b.shade(edgeOf(entrance.view, point))];
      return near.map((value, i) => value + (far[i] - value) * share(point)) as [number, number, number, number];
    };
    // Where the light goes over the seam.
    const seam = lengthOf(out) + (back ? lengthOf(joint.way) - joint.before : joint.before);
    trip = {
      flight, from, to, source, beside, distance, scroll: [from.scroll, down], tones, link, views,
      joint: scene.mesh(joint.traces.map((trace) => ({ ...trace, points: trace.points.map(unshift), bundle: 0, delay: 0 })), mixed, share, pitch),
      edges: scene.mesh(joint.sheets.map((points) => ({ points: [...points, points[0]].map(unshift), via: false, bundle: 0, delay: 0 })), (point) => [...blend(from.tone.wire, to.tone.wire, share(point)), 0.55], () => 1, pitch),
      // Only the light in it is drawn, by when it gets where.
      way: scene.mesh([{ points: path, via: false, bundle: 0, delay: 0, gap, pads: gap && [0, 0], open }], () => [0, 0, 0, 0], () => 1, pitch, (length) => flight.when(length)),
      word: gap && { element: named, gap, left: to.words[entry + 1].left + distance.x },
      landed: flight.when(flight.length - lengthOf(inside) + (gap ? 40 : 0)),
      turns: [flight.when(seam - 20), flight.when(seam + 40)],
      at: 0, rate: 1, back: false, arrived: false, done,
    };
    if (link >= 0) {
      // What was chosen lights up, also when nothing pointed at it.
      from.links[link].classList.add("on");
      if (a.lanes[link]) links.set(a.lanes[link], { tone: tones[0], element: from.links[link], on: false, charges: [{ started: -1e6, speed: rush, strength: 0.7, oldest: 40, left: performance.now() }], next: Infinity });
    }
    for (const { element } of stations.values()) element.inert = true;
    root.classList.add("flying");
    if (beside) {
      slid = 0;
      root.classList.remove("menu-open");
    }
    source.element.classList.remove("settled");
    for (const { element } of [from, to, source]) element.classList.add("near");
    if (beside) put(source, zero, beside);
    put(from, { x: 0, y: from.scroll });
    put(to, { x: 0, y: from.scroll }, distance);
    fade(source, source.scroll);
    fade(to, down);
    hold(source, source.scroll);
    hold(to, down);
    // A ground is as large as the screen, wherever on its board that is.
    cutOut(source, joint.sheets[0], beside ?? zero, source.scroll);
    cutOut(to, joint.sheets[1], distance, down);
    stage.scrollTop = 0;
    under.style.height = `${height}px`;
    if (from === home) flare();
    run();
  });
}

function move(now: number) {
  const { flight, from, to, source, beside, distance, scroll, done } = trip!;
  // After a stall the camera carries on from where it was instead of jumping ahead.
  const passed = Math.min(34, now - last);
  trip!.rate += ((trip!.back ? -1 : 1) - trip!.rate) * (1 - Math.exp(-passed / 80));
  trip!.at += passed * trip!.rate;
  const { at, back, tones } = trip!;
  if (back ? at <= 0 : at >= flight.duration) {
    const { joint, edges, way, turns } = trip!;
    trip = undefined;
    for (const mesh of [joint, edges]) scene!.drop(mesh);
    disconnect();
    if (back) scene!.drop(way);
    else trail = { mesh: way, offset: { x: -distance.x, y: -distance.y }, at, tint: [...tones, turns] };
    if (wave && back) wave = undefined;
    if (back) arrive(from);
    ground(current, scroll[back ? 0 : 1], source, from, to);
    settleAt(back ? to : source);
    return done();
  }
  const pose = flight.pose(at);
  if (beside) put(source, pose, beside);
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
    cutOut(other);
    other.element.classList.remove("near");
    other.element.style.maskImage = "";
    hold(other);
    other.element.style.opacity = "";
    dull(other.title);
    for (const link of other.links) link.classList.remove("on");
  }
  for (const { element, ground } of stations.values()) {
    element.classList.toggle("settled", element === station.element);
    ground.classList.toggle("on", ground === station.ground);
  }
  under.style.height = `${station.height}px`;
  slide(0);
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

const pieces = ":is(.pane > :not(.rack, .modules, .ways, .brink), .rack > li, .modules > li, .ways > li)";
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
  const { from, to, source, joint, edges, way, scroll, done } = trip;
  trip = undefined;
  for (const mesh of [joint, edges, way]) scene?.drop(mesh);
  disconnect();
  if (current !== to) arrive(to);
  ground(to, scroll[1], source, from, to);
  settleAt(source);
  done();
}

// Current passing through the processor lights up the portraits.
function flare() {
  if (still.matches) return;
  portraits.animate([{ filter: "brightness(1)" }, { filter: "brightness(1.4)", offset: 0.3 }, { filter: "brightness(1)" }], { duration: 520 });
}

/* ---------- Addresses ---------- */

let wanted = "";

/** The board on a page that was just loaded. */
function settled(element: HTMLElement, path: string) {
  const known = stations.get(path);
  if (known) return known;
  if (scene && !still.matches) element.classList.add("unseen");
  return settle(element);
}

async function go(path: string, { push = true, animate = true } = {}) {
  const again = wanted === path;
  wanted = path;
  if (push && path !== location.pathname) history.pushState(null, "", path);
  if (again) return void closeMenu();
  try {
    const to = stations.get(path) ?? settled(await load(path), path);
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
  // From the menu there is a way to all of the others, but not to where it is opened from.
  const link = menu.links[linkTo(menu, to.path)];
  if (!link || link === menu.title) await closeMenu();
  if (wanted === to.path && to !== current) await (landing = fly(to, animate));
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
  for (const link of all<HTMLAnchorElement>("[data-language-choice]")) {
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

// Fetch a board when someone heads for it, and once they stay there, find out where its lines run. A finger may only be scrolling.
let headed: HTMLAnchorElement | null = null;
for (const type of ["pointerover", "focusin", "touchstart"]) {
  document.addEventListener(type, async (event) => {
    const link = (event.target as Element).closest?.("a") ?? null;
    if (link === headed) return;
    headed = link;
    if (!link || !inside(link) || stations.get(link.pathname)?.cell) return;
    const touched = type === "touchstart" || (event as PointerEvent).pointerType === "touch";
    const [element] = await Promise.all([load(link.pathname).catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 60))]);
    if (element && link === headed && !touched && !trip && !revealing) rehearse(settled(element, link.pathname));
  }, { passive: true });
}

/* ---------- Scroll, swipe and keys ---------- */

const step = (by: number) => {
  // Without the headings in sight nobody would know why.
  if (!wide.matches) return;
  const order = places();
  const at = order.indexOf(current);
  const next = at < 0 ? undefined : order[at + by];
  if (next) go(next.path);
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

/** A finger that goes sideways takes the camera to the menu, or back. */
let touch: { x: number; y: number; from: number; moves: { x: number; at: number }[]; slides?: boolean } | undefined;
addEventListener("touchstart", ({ touches, target }) => {
  const [{ clientX: x, clientY: y }] = touches;
  const own = (target as Element).closest?.("pre, table");
  const free = !wide.matches && !trip && !root.classList.contains("powering") && !(own && own.scrollWidth > own.clientWidth);
  touch = touches.length === 1 && free ? { x, y, from: slid, moves: [] } : undefined;
}, { passive: true });
addEventListener("touchmove", ({ touches }) => {
  if (!touch) return;
  const [x, y] = [touches[0].clientX - touch.x, touches[0].clientY - touch.y];
  if (!touch.slides) {
    if (Math.hypot(x, y) < 12) return;
    // Up and down is for reading, and there is nothing further left or right.
    if (Math.abs(x) < Math.abs(y) * 1.6 || (x < 0) === slid > 0) return void (touch = undefined);
    reachFor();
    sliding = undefined;
    // From here on, without a jump.
    touch.x += x;
    touch.slides = true;
  }
  const { clientX } = touches[0];
  touch.moves.push({ x: clientX, at: performance.now() });
  slide(clampTo(touch.from - (clientX - touch.x), 0.01, reach()));
  run();
}, { passive: true });
for (const type of ["touchend", "touchcancel"] as const) {
  addEventListener(type, () => {
    if (touch?.slides) {
      // Fast enough, or far enough.
      const late = touch.moves.filter(({ at }) => at > performance.now() - 90);
      const speed = late.length > 1 ? (late[0].x - late[late.length - 1].x) / (late[late.length - 1].at - late[0].at || 1) : 0;
      const enough = Math.min(100, reach() * 0.3);
      const opens = Math.abs(speed) > 0.35 ? speed > 0 : slid > (touch.from ? reach() - enough : enough);
      slideTo(opens ? reach() : 0);
    }
    touch = undefined;
  }, { passive: true });
}
button.addEventListener("click", ({ detail }) => (slid ? closeMenu() : openMenu(!detail)));
// What is still seen of the board takes you back to it.
document.addEventListener("click", (event) => {
  if (slid && !trip && !(event.target as Element).closest("a, button")) closeMenu();
});

const directions: Record<string, Point> = { ArrowDown: { x: 0, y: 1 }, ArrowUp: { x: 0, y: -1 }, ArrowRight: { x: 1, y: 0 }, ArrowLeft: { x: -1, y: 0 } };

// The closest item in a direction, or the first one of the content when none is chosen yet.
function neighbour({ x, y }: Point) {
  const items = all("[data-item]", shown().element);
  const active = document.activeElement as HTMLElement;
  if (!items.includes(active)) return x + y > 0 ? items.find((item) => shown() !== current || current === home || item.closest(".pane")) : undefined;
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
  if (event.key === "Escape" && slid) return void closeMenu(true);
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
      if (station !== shown() || trip || root.classList.contains("powering")) return;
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

let display = 0;
/** What a part is about comes on the display, when the light from it gets there. */
function show({ element }: Station, part: HTMLElement, after: number) {
  if (!part.matches(".cart")) return;
  const path = part.getAttribute("href");
  clearTimeout(display);
  const turn = display = window.setTimeout(async () => {
    const image = find<HTMLImageElement>(`.shot[href="${path}"] img`, element);
    image.loading = "eager";
    // The one before stays until this can be shown.
    await image.decode().catch(() => {});
    if (turn === display) for (const link of all(".shot, .cart", element)) link.classList.toggle("live", link.getAttribute("href") === path);
  }, after);
}

/* ---------- Start ---------- */

let entrance: Animation[] = [];

/** The portraits land one after the other, and the last one switches the power on. */
async function powerOn() {
  // From here on nothing else shows the page: it would be seen for a moment, and then again without the portraits.
  root.classList.add("waiting");
  const images = all<HTMLImageElement>("img", portraits);
  // The first time they may take a while. Without them it starts late rather than never.
  await Promise.race([Promise.allSettled(images.map((image) => image.decode())), new Promise((resolve) => setTimeout(resolve, Math.max(300, 4000 - performance.now())))]);
  const drop = 620;
  const delays = [0, 130, 70];
  const contact = 0.7;
  const impact = delays[1] + drop * contact;
  root.classList.add("powering");
  root.classList.remove("booting", "waiting");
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
    rehearse(next).then(warmUp);
  }, 90);
}
/** Draws a board out of sight, so that a trip there can start at once. */
function rehearse(station: Station) {
  const { classList } = station.element;
  classList.add("warm");
  ready(station);
  classList.add("rehearsing");
  return new Promise<void>((done) => setTimeout(() => {
    classList.remove("rehearsing");
    done();
  }, 90));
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
const headings = find(".drawer");
headings.dataset.tone = home.element.dataset.tone;
stage.append(headings);
menu = { ...boardOf(headings, home.ground), path: "", spot: home.spot, title: headings };
connectAll(menu);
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
// Browsers load pages ahead, or in a tab behind another one. What happens first is for someone to see.
if (document.hidden) await new Promise((resolve) => document.addEventListener("visibilitychange", resolve, { once: true }));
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
