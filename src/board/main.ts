// One board, seen through a camera. Going somewhere sends a pulse along the
// trace that leads there, and pages open on top of the place they belong to.
import { powerOn, Wave, type Point } from "../circuit";
import { chosenLanguage, language, setLanguage } from "../language";
import { Flight, type Pose } from "./flight";
import { keep, load } from "./pages";
import { draw, type Place, type Wiring } from "./wiring";

const root = document.documentElement;
const find = <T extends Element = HTMLElement>(selector: string, from: ParentNode = document) => from.querySelector<T>(selector)!;
const all = <T extends Element = HTMLElement>(selector: string, from: ParentNode = document) => [...from.querySelectorAll<T>(selector)];

const world = find(".world");
const ground = find(".view-ground") ?? document.createElement("div");
const header = find(".site-header");
const portraits = find(".photo-stack");
const comet = find<HTMLCanvasElement>(".comet").getContext("2d")!;
const under = find<HTMLCanvasElement>(".surge").getContext("2d")!;
const still = matchMedia("(prefers-reduced-motion: reduce)");
const places: Place[] = all(".place").map((element) => ({
  path: element.dataset.place!,
  element,
  x: Number(element.style.getPropertyValue("--x")),
  y: Number(element.style.getPropertyValue("--y")),
}));
const menu = all<HTMLAnchorElement>(".menu a");
const pins = all<HTMLAnchorElement>(".place .pin");

if (!ground.isConnected) {
  ground.className = "view-ground";
  find("main").append(ground);
}

let wiring: Wiring;
let current = 0;
let opened: { path: string; view: HTMLElement } | undefined;

const placeOf = (path: string) => places.findIndex((place) => place.path === (path === "/" ? "/" : `/${path.split("/")[1]}/`));
const scrollerOf = (place: number) => places[place].element.querySelector<HTMLElement>(".scroll");

/* ---------- Camera ---------- */

type Trip = { flight: Flight; from: number; start: number; time: number; arrived: boolean; land: () => void };
let trip: Trip | undefined;
let glow: { flight: Flight; start: number } | undefined;
let surge: { wave: Wave; start: number } | undefined;
let frame = 0;
// How fast current spreads out over a place, compared to the intro.
const pace = 0.36;

const poseOf = (place: number): Pose => ({
  x: places[place].element.offsetLeft + world.clientWidth / 2,
  y: places[place].element.offsetTop + world.clientHeight / 2,
  zoom: 1,
});
const flightTo = (to: number, path: Point[], from: Pose) => new Flight(path, from, poseOf(to), Math.hypot(world.clientWidth, world.clientHeight));
const look = ({ x, y, zoom }: Pose) => {
  world.style.transform = `translate(${world.clientWidth / 2 - x * zoom}px, ${world.clientHeight / 2 - y * zoom}px) scale(${zoom})`;
};
const rest = () => look(poseOf(current));

// Resolves once the camera is there. A trip that is cut short never does.
function fly(to: number, animate: boolean) {
  return new Promise<void>((land) => {
    const from = current;
    current = to;
    lights?.wake(false);
    places.forEach(({ element }, i) => { element.inert = i !== to; });
    const scroller = scrollerOf(to);
    if (animate && scroller) scroller.scrollTop = 0;

    if (!animate || still.matches || !wiring) {
      endTrip();
      rest();
      if (animate) world.animate([{ opacity: 0 }, { opacity: 1 }], 180);
      arrive(from);
      lights?.wake(!to);
      return land();
    }

    // On a new course mid-flight, the pulse carries on along the traces from where it is.
    const running = trip?.flight;
    const reached = running?.reached(trip!.time) ?? 0;
    const path = !running
      ? wiring.route(from, to)
      : to === trip!.from
        ? running.between(0, reached).reverse()
        : [...running.between(reached, running.length), ...wiring.route(from, to)];
    trip = { flight: flightTo(to, path, running?.pose(trip!.time) ?? poseOf(from)), from, start: 0, time: 0, arrived: false, land };
    glow = surge = undefined;
    root.classList.add("flying");
    places[from].element.classList.remove("here");
    if (!from) flare();
    run();
  });
}

function run() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(tick);
}

/* Drawing a part of the board for the first time takes long enough to stall a
   flight. So the camera makes the rounds once beforehand, behind a still picture
   of the screen, when nobody is doing anything. */
let rehearsal: ViewTransition | undefined;
let rehearsed = still.matches || !document.startViewTransition;
let touched = 0;
for (const type of ["pointermove", "pointerdown", "wheel", "touchstart", "keydown"]) {
  addEventListener(type, () => {
    touched = performance.now();
    endRehearsal();
  }, { passive: true, capture: true });
}

function rehearse() {
  if (rehearsed) return;
  if (opened || trip || document.hidden || performance.now() - touched < 500) return void setTimeout(rehearse, 300);
  rehearsed = true;
  root.classList.add("rehearsing");
  const picture = (rehearsal = document.startViewTransition(() => {}));
  picture.finished.finally(() => root.classList.remove("rehearsing"));
  const flights = places.flatMap((_, i) => (i === current ? [] : [flightTo(i, wiring.route(current, i), poseOf(current))]));
  const poses = flights.flatMap((flight) => [0.3, 0.55, 1].map((share) => flight.pose(flight.duration * share)));
  const next = () => {
    if (rehearsal !== picture) return;
    const pose = poses.shift();
    if (!pose) return endRehearsal();
    look(pose);
    requestAnimationFrame(next);
  };
  picture.ready.then(next, endRehearsal);
}

function endRehearsal() {
  if (!rehearsal) return;
  rehearsal.skipTransition();
  rehearsal = undefined;
  rest();
}

function arrive(from: number) {
  places.forEach(({ element }, i) => {
    element.classList.toggle("here", i === current);
    wiring?.chips[i].classList.toggle("on", i === current);
  });
  if (!current) flare();
  if (opened) return;
  reveal();
  // Coming home, the menu remembers where you were.
  if (!current) menu[from - 1]?.focus({ preventScroll: true });
  else (scrollerOf(current) ?? places[current].element).focus({ preventScroll: true });
}

const pieces = ".hero-copy > :not(nav), .menu li, .title, .bays > li, .shelf-intro, .rows > li, .blog-intro, .about-top > *, .part, .focus-grid > *, .career-thread > *, .approach-list > *, .contact > *, .edge";

// Current spreads out from the chip over the whole place, and things come on as it gets to them.
function reveal() {
  if (still.matches || !wiring || !lights) return;
  const { element } = places[current];
  if (current) {
    surge = { wave: wiring.wave(current), start: performance.now() };
    under.canvas.style.translate = `${element.offsetLeft - wiring.street}px ${element.offsetTop - wiring.street}px`;
  } else {
    lights.wake(true);
  }
  const wave = surge?.wave ?? lights.surge(pace);
  const { left, top } = element.getBoundingClientRect();
  const scale = trip?.flight.pose(trip.time).zoom ?? 1;
  for (const piece of all(pieces, element)) {
    const box = piece.getBoundingClientRect();
    const away = { x: (box.left - left) / scale - wave.origin.x, y: (box.top - top) / scale - wave.origin.y };
    if (away.y + wave.origin.y > world.clientHeight) continue;
    // Measured to the middle of the piece, or its start when it's a long line of text.
    const distance = Math.hypot(away.x + Math.min(box.width / scale / 2, 180), away.y + box.height / scale / 2);
    piece.animate([{ opacity: 0, filter: "brightness(2.2)" }, { opacity: 1, filter: "brightness(1.5)", offset: 0.35 }, { opacity: 1, filter: "brightness(1)" }], {
      duration: 380,
      delay: wave.when(distance) * pace,
      easing: "ease-out",
      fill: "backwards",
    });
  }
  run();
}

function endTrip() {
  if (trip && !trip.arrived) arrive(trip.from);
  trip = glow = surge = undefined;
  cancelAnimationFrame(frame);
  root.classList.remove("flying");
  clear();
}

function clear() {
  for (const context of [comet, under]) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  }
}

// Current passing through the processor lights up the portraits.
function flare() {
  if (still.matches) return;
  portraits.animate([{ filter: "brightness(1)" }, { filter: "brightness(1.45)", offset: 0.3 }, { filter: "brightness(1)" }], { duration: 420, delay: current ? 90 : 0 });
}

function tick(now: number) {
  clear();
  let pose = poseOf(current);
  if (trip) {
    trip.start ||= now - 8;
    trip.time = now - trip.start;
    const { flight, time, from, land } = trip;
    pose = flight.pose(time);
    look(pose);
    if (!trip.arrived && time >= flight.arrival) {
      trip.arrived = true;
      glow = { flight, start: trip.start };
      arrive(from);
    }
    if (time >= flight.duration) {
      trip = undefined;
      rest();
      root.classList.remove("flying");
      lights?.wake(!current);
      land();
    }
  }
  const density = comet.canvas.width / world.clientWidth;
  if (surge) {
    const elapsed = Math.max(0, now - surge.start) / pace;
    under.setTransform(density, 0, 0, density, wiring.street * density, wiring.street * density);
    if (elapsed > Wave.time) surge = undefined;
    else surge.wave.draw(under, elapsed, 190);
  }
  // The pulse is drawn in the coordinates of the board, right on top of its trace.
  const scale = density * pose.zoom;
  comet.setTransform(scale, 0, 0, scale, comet.canvas.width / 2 - pose.x * scale, comet.canvas.height / 2 - pose.y * scale);
  if (trip && !trip.arrived) drawPulse(trip.flight, trip.time);
  else if (glow) {
    const time = now - glow.start;
    if (time > glow.flight.arrival + 620) glow = undefined;
    else drawPulse(glow.flight, time);
  }
  if (trip || glow || surge) frame = requestAnimationFrame(tick);
}

// A round glow, drawn once and stamped where the light is.
const spark = document.createElement("canvas");
spark.width = spark.height = 128;
{
  const context = spark.getContext("2d")!;
  const fade = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, color] of [[0, "#ffffff"], [0.1, "#f2fdff"], [0.2, "#8deeffc0"], [0.45, "#1fb4ff4a"], [1, "#1684ff00"]] as const) fade.addColorStop(at, color);
  context.fillStyle = fade;
  context.fillRect(0, 0, 128, 128);
}

function drawPulse(flight: Flight, time: number) {
  const { processor, weight } = wiring;
  const head = flight.reached(time);
  const tail = Math.min(flight.reached(time - 170), head - 60);
  comet.globalCompositeOperation = "lighter";
  comet.lineJoin = "round";

  const stroke = (points: Point[], width: number, color: string, alpha: number) => {
    comet.beginPath();
    for (const { x, y } of points) comet.lineTo(x, y);
    comet.lineWidth = width;
    comet.strokeStyle = color;
    comet.globalAlpha = alpha;
    comet.stroke();
  };
  // Light behind the portraits doesn't show.
  const bare = ({ x, y }: Point) => Math.min(1, Math.max(0, Math.hypot(x - processor.x, y - processor.y) / processor.radius - 0.7));

  // The trace stays warm for a moment, so the way you came can be seen.
  const fading = Math.max(0, 1 - Math.max(0, time - flight.arrival) / 620);
  const parts = 28;
  for (let i = 0; i < parts; i++) {
    const [a, b] = [(head * i) / parts, (head * (i + 1)) / parts];
    if (b - a < 1) continue;
    const share = bare(flight.at((a + b) / 2));
    const points = flight.between(a, b);
    stroke(points, weight * 1.1, "#2fb8ff", 0.6 * share * fading);
    stroke(points, weight * 4, "#1684ff", 0.16 * share * fading);
  }
  if (time < flight.arrival) {
    for (let i = 0; i < 12; i++) {
      const [a, b] = [i, i + 1].map((n) => Math.max(0, tail + ((head - tail) * n) / 12));
      if (b - a < 0.5) continue;
      const points = flight.between(a, b);
      const share = ((i + 1) / 12) ** 2 * bare(points[0]);
      stroke(points, weight * 7, "#1fb4ff", 0.24 * share);
      stroke(points, weight * 2.6, "#7deeff", 0.75 * share);
      stroke(points, weight * 1.3, "#ffffff", share);
    }
  }
  const lamp = time < flight.arrival ? 1 : Math.max(0, 1 - (time - flight.arrival) / 380);
  const { x, y } = flight.at(head);
  const size = 46 + (1 - lamp) * 70;
  comet.globalAlpha = lamp * bare({ x, y });
  comet.drawImage(spark, x - size, y - size, size * 2, size * 2);
  comet.globalAlpha = 1;
}

/* ---------- Pages ---------- */

let running: Animation[] = [];
const itemOf = (path: string) => all<HTMLAnchorElement>("[data-item]", places[current].element).find((item) => item.getAttribute("href") === path);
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

const partsOf = (view: HTMLElement) => all(".rise, .back-link, .edge", view);

async function open(path: string, view: HTMLElement, animate: boolean) {
  finishRunning();
  surge = undefined;
  const item = itemOf(path);
  const cart = item?.classList.contains("cart") ? item : undefined;
  opened = { path, view };
  places[current].element.inert = true;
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
  if (!animate) return;
  running = [ground.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" })];
  if (still.matches || !target) return void running.push(view.animate([{ opacity: 0 }, { opacity: 1 }], 180));
  const glide = { duration: 400, easing: "cubic-bezier(.3,0,.1,1)" };
  running.push(
    source
      ? target.animate([{ transform: morph(source, target), transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }], glide)
      : target.animate([{ opacity: 0 }, { opacity: 1 }], 220),
    ...partsOf(view).map((part) =>
      part.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: 150, easing: "cubic-bezier(.23,1,.32,1)", fill: "backwards" }),
    ),
  );
  cart?.classList.add("away");
}

function close(animate: boolean) {
  if (!opened) return;
  finishRunning();
  const { path, view } = opened;
  const item = itemOf(path);
  scrolled.set(path, view.scrollTop);
  opened = undefined;
  places[current].element.inert = false;
  const done = () => {
    view.hidden = true;
    root.classList.remove("view-open");
    item?.classList.remove("in", "away");
  };
  if (view.hidden || !animate) return done();
  item?.scrollIntoView({ block: "nearest" });
  const [source, target] = [item?.querySelector("[data-morph]"), view.querySelector("[data-morph]")];
  const fade = { duration: 220, easing: "ease-in", fill: "forwards" } as const;
  running = [ground.animate([{ opacity: 1 }, { opacity: 0 }], fade)];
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
  endRehearsal();
  const to = placeOf(path);
  const isPlace = places[to].path === path;
  const again = wanted === path;
  wanted = path;
  if (push && path !== location.pathname) history.pushState(null, "", path);
  if (again) return;
  if (push) scrolled.delete(path);
  const coming = isPlace ? undefined : load(path);
  if (opened) close(animate && to === current && isPlace);
  describe(places[to].element, to);
  const flown = to === current && !trip ? undefined : to === current ? landing : (landing = fly(to, animate));
  if (!coming) return;
  try {
    const view = await coming;
    if (wanted !== path) return;
    describe(view, to);
    await flown;
    if (wanted === path) await open(path, view, animate);
  } catch {
    // Without the page's content, let the browser try, and show what it finds.
    if (wanted === path) location.assign(path);
  }
}
let landing: Promise<void> | undefined;

// The title, language and links in the header, for what is on the screen.
function describe(element: HTMLElement, place: number) {
  const { titleEn, titleFi, lang, hrefEn, hrefFi } = element.dataset;
  const title = find("title");
  const named = (value: string) => (value.includes("Juha Ala-Rantala") ? value : `${value} - Ala-Ranta.la`);
  title.setAttribute("data-title-en", named(titleEn!));
  title.setAttribute("data-title-fi", named(titleFi!));
  find<HTMLLinkElement>('link[rel="canonical"]').href = new URL(wanted, find<HTMLLinkElement>('link[rel="canonical"]').href).href;
  for (const link of all<HTMLAnchorElement>(".brand, .site-nav a", header)) {
    if (link.getAttribute("href") === places[place].path) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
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
  if (event.ctrlKey || opened) return;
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

// The closest item in a direction, or the first one when none is chosen yet.
function neighbour({ x, y }: Point) {
  const items = all("[data-item]", places[current].element);
  const active = document.activeElement as HTMLElement;
  if (!items.includes(active)) return x + y > 0 ? items[0] : undefined;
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

const light = (link: HTMLElement, nodes: () => Element[]) => {
  const set = (on: boolean) => nodes().forEach((node) => node.classList.toggle("on", on));
  for (const type of ["pointerenter", "focus"]) link.addEventListener(type, () => set(true));
  for (const type of ["pointerleave", "blur"]) link.addEventListener(type, () => set(false));
};
menu.forEach((item, i) => light(item, () => wiring.menu[i]));
pins.forEach((pin, i) => light(pin, () => [wiring.gold[i]]));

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

let traces: Point[][] = [];
let weight = 3;
let lights: Awaited<ReturnType<typeof powerOn>> | undefined;

function redraw() {
  wiring = draw(world, places, traces, weight);
  wiring.chips[current].classList.add("on");
}

function settle() {
  const land = trip?.land;
  endRehearsal();
  endTrip();
  rest();
  land?.();
}

current = placeOf(location.pathname);
wanted = location.pathname;
const direct = document.querySelector<HTMLElement>(".view");
const arriving = root.classList.contains("booting");
places.forEach(({ element }, i) => {
  element.inert = i !== current || Boolean(direct);
  element.classList.toggle("here", i === current);
});
if (direct) {
  keep(wanted, direct);
  opened = { path: wanted, view: direct };
  itemOf(wanted)?.classList.add("in", "away");
}

const measureHeader = () => root.style.setProperty("--bar", `${header.offsetHeight}px`);
// Before the intro, which ends early if the first screen changes size.
measureHeader();
lights = await powerOn({
  settle() {
    settle();
    measureHeader();
    const density = Math.min(devicePixelRatio, 1.5);
    for (const { canvas } of [comet, under]) {
      canvas.width = Math.round(canvas.clientWidth * density);
      canvas.height = Math.round(canvas.clientHeight * density);
    }
  },
  drawn(next, width) {
    [traces, weight] = [next, width];
    redraw();
  },
});
lights.wake(!current);
lights.settled.then(() => {
  if (arriving && current) reveal();
  setTimeout(rehearse, current ? 2400 : 200);
});
// Words change length with the language, and what is next to them moves.
let drawnFor = language();
new MutationObserver(() => {
  if (language() === drawnFor) return;
  drawnFor = language();
  settle();
  redraw();
}).observe(root, { attributeFilter: ["lang"] });
new ResizeObserver(() => {
  if (!wiring) return;
  settle();
  redraw();
}).observe(find(".place .content .bays"));
