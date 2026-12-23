// The circuitry of the board. Every place has a chip that traces fan out from,
// and those that run off a place carry on through the streets into its
// neighbours, so the whole board is one circuit.
import { routeBoard, Wave, type Lit, type Point } from "../circuit";

export type Place = { path: string; element: HTMLElement; x: number; y: number };
export type Wiring = {
  route: (from: number, to: number) => Point[];
  /** Where the processor is, and how much of the board the portraits cover. */
  processor: Point & { radius: number };
  menu: SVGElement[][];
  gold: SVGElement[];
  chips: SVGElement[];
  /** How far that light can get past the edges of the place. */
  street: number;
  /** The light spreading out from the chip of a place, in the place's own coordinates. */
  wave: (place: number) => Wave;
  weight: number;
};

// A trace from a chip to the edge of its place, and how it goes on through the street.
type Exit = { place: number; points: Point[]; onward?: Point[] };
type Net = [Exit, Exit];

const find = <T extends Element>(selector: string, from: ParentNode = document) => from.querySelector<T>(selector)!;
const all = <T extends Element>(selector: string, from: ParentNode = document) => [...from.querySelectorAll<T>(selector)];
const tip = (points: Point[]) => points[points.length - 1];

const node = (name: string, parent: Element, attributes: Record<string, string | number>) => {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name) as SVGElement;
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return parent.appendChild(element);
};
const line = (points: Point[]) => points.map(({ x, y }, i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
const ring = ({ x, y }: Point, r: number) => `M${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}`;
const noise = (seed: number) => {
  const value = Math.sin((seed + 1) * 12.9898) * 43758.5453;
  return value - Math.floor(value);
};
const lengthOf = (points: Point[]) => points.reduce((sum, { x, y }, i) => (i ? sum + Math.hypot(x - points[i - 1].x, y - points[i - 1].y) : 0), 0);

// Straight segments with their corners cut at 45°.
function wire(points: Point[], corner = 16): Point[] {
  const path = points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 0.5);
  return path.flatMap((p, i) => {
    const [a, b] = [path[i - 1], path[i + 1]];
    if (!a || !b) return [p];
    const [before, after] = [Math.hypot(p.x - a.x, p.y - a.y), Math.hypot(b.x - p.x, b.y - p.y)];
    const cut = Math.min(before / 2, after / 2, corner);
    return [
      { x: p.x + ((a.x - p.x) / before) * cut, y: p.y + ((a.y - p.y) / before) * cut },
      { x: p.x + ((b.x - p.x) / after) * cut, y: p.y + ((b.y - p.y) / after) * cut },
    ];
  });
}

// Pairs up two rows of exits in order, so that nothing has to cross, with as little sideways travel as possible.
function match(a: Exit[], b: Exit[], along: (exit: Exit) => number): Net[] {
  if (a.length > b.length) return match(b, a, along).map(([x, y]) => [y, x]);
  const cost = a.map(() => b.map(() => Infinity));
  a.forEach((from, i) => b.forEach((to, j) => {
    const before = !i ? 0 : j ? cost[i - 1][j - 1] : Infinity;
    cost[i][j] = Math.min(j ? cost[i][j - 1] : Infinity, before + Math.abs(along(from) - along(to)));
  }));
  const nets: Net[] = [];
  for (let i = a.length - 1, j = b.length - 1; i >= 0 && j >= 0; j--) {
    if (j && cost[i][j] === cost[i][j - 1]) continue;
    nets.unshift([a[i--], b[j]]);
  }
  return nets;
}

export function draw(world: HTMLElement, places: Place[], traces: Point[][], weight: number): Wiring {
  const wires = find<SVGSVGElement>(".wires", world);
  const home = places[0].element;
  const origin = world.getBoundingClientRect();
  // Where something is on the board, whatever its place is scrolled to.
  const box = (element: Element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return new DOMRect(left - origin.left, top - origin.top + (element.closest(".scroll")?.scrollTop ?? 0), width, height);
  };

  const { clientWidth: width, clientHeight: height } = world;
  const across = places.find(({ x, y }) => x === 1 && !y)!.element.offsetLeft;
  const downward = places.find(({ y }) => y === 1)!.element.offsetTop;
  const street = across - width;
  const last = places.length - 1;
  const photo = box(find(".photo-stack", home));
  const processor = { x: photo.x + photo.width / 2, y: photo.y + photo.height * 0.63, radius: photo.width * 0.42 };
  const menuItems = all<HTMLElement>(".menu a", home);
  const above = photo.bottom < box(menuItems[0]).top;

  // The chips stand in the left margin, next to the headings.
  const headings = places.map(({ element }) => box(find(".title", element)));
  const margin = headings[1].left - across;
  const half = margin < 100 ? Math.min(18, margin / 2 - 9) : Math.min(44, margin / 2 - 26);
  const small = half < 30;
  const pitch = small ? 5 : 7;
  const fine = pitch * 0.3;
  const corners = places.map(({ x, y }) => ({ x: x * across, y: y * downward }));
  const chips = places.map((_, i): Point => (i ? { x: margin - half - (small ? 12 : 26), y: headings[i].y + headings[i].height / 2 - corners[i].y } : processor));
  const radius = Math.max(3.5, weight * 1.5);

  wires.replaceChildren();

  /* From the chips to the edges of their places */

  const contacts = all<HTMLElement>(".pin", places[last].element).map(box);
  const bus = contacts[0].top - (small ? 64 : 100);
  const shade = node("defs", wires, {});
  const boards = places.map((_, i) => {
    if (!i) return undefined;
    // Straight down is where the rails go. The edge of the board has traces of its own.
    const room = i === last ? bus - 12 - corners[i].y : height;
    return routeBoard(width, room, chips[i], { band: small ? 17 : 30, pitch, lanes: small ? 3 : 5, chip: half, skip: [1] });
  });
  const exits: Exit[] = [];
  for (const points of traces) exits.push({ place: 0, points });
  boards.forEach((board, i) => {
    if (!board) return;
    const { x, y } = corners[i];
    const [cx, cy] = [chips[i].x + x, chips[i].y + y];
    const light = node("radialGradient", shade, { id: `light-${i}`, gradientUnits: "userSpaceOnUse", cx: cx - x, cy: cy - y, r: Math.min(width, height) * 1.1 });
    for (const [offset, opacity] of [[0, 0.58], [0.35, 0.24], [1, 0.12]]) node("stop", light, { offset, "stop-color": "#3f9fe0", "stop-opacity": opacity });
    const group = node("g", wires, { transform: `translate(${x} ${y})`, "stroke-width": fine.toFixed(2), stroke: `url(#light-${i})` });
    node("path", group, { d: board.drawing });
    node("path", group, { d: board.pads });
    for (const trace of board.traces) {
      if (!trace.via) exits.push({ place: i, points: [{ x: cx, y: cy }, ...trace.points.map((point) => ({ x: point.x + x, y: point.y + y }))] });
    }
  });
  // The corners of the board without a place have chips of their own.
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    const room = across / 2 - street / 2;
    const corner = { x: x < 0 ? -across : across + width - room, y: y * downward };
    const at = { x: room / 2, y: height * (0.5 - y * 0.08) };
    const board = routeBoard(room, height, at, { band: small ? 17 : 30, pitch, lanes: small ? 3 : 5, chip: half * 1.3 });
    const group = node("g", wires, { class: "stub", transform: `translate(${corner.x} ${corner.y})`, "stroke-width": fine.toFixed(2) });
    node("path", group, { d: board.drawing + board.pads });
    chip(half * 1.3, corner.x + at.x, corner.y + at.y);
  }
  // Down the margin, with a branch to everything that is plugged in.
  const lane = Math.min(pitch, half / 4);
  const rails = [0.5, 1.5, 2.5].map((k) => k * lane);
  let railing = "";
  places.forEach(({ element }, i) => {
    if (!i || i === last) return;
    const [cx, cy] = [chips[i].x + corners[i].x, chips[i].y + corners[i].y];
    for (const k of rails) {
      const points = [{ x: cx, y: cy }, { x: cx + k, y: cy + half }, { x: cx + k, y: corners[i].y + height }];
      exits.push({ place: i, points });
      railing += line(points.slice(1));
    }
    const top = element.offsetTop + (find<HTMLElement>(".scroll", element)?.offsetTop ?? 0);
    spurs(element, chips[i].x, cy + half - top, all(".slot", element).map((slot) => {
      const { x: left, bottom, width: wide } = box(slot);
      return { x: left - corners[i].x + wide / 2, y: bottom - top };
    }));
  });
  node("path", wires, { class: "rail", "stroke-width": fine.toFixed(2), d: railing });

  /* Through the streets */

  const side = (place: number, on: (point: Point) => boolean, along: "x" | "y") =>
    exits.filter((exit) => exit.place === place && on(tip(exit.points))).sort((a, b) => tip(a.points)[along] - tip(b.points)[along]);
  const right = (i: number) => side(i, ({ x }) => x > corners[i].x + width - 1, "y");
  const left = (i: number) => side(i, ({ x }) => x < corners[i].x + 1, "y");
  const top = (i: number) => side(i, ({ y }) => y < corners[i].y + 1, "x");
  const bottom = (i: number) => side(i, ({ y }) => y > corners[i].y + height - 1, "x");
  const at = (x: number, y: number) => places.findIndex((place) => place.x === x && place.y === y);

  const links = new Map<string, Point[]>();
  let joined = "";
  // Lanes side by side: those that go the furthest in one direction turn first, so none has to cross.
  const channel = (nets: Net[], from: number, along: "x" | "y") => {
    const through = along === "y" ? "x" : "y";
    const spans = nets.map(([a, b]) => [tip(a.points)[along], tip(b.points)[along]]);
    const level = nets.map(() => 0);
    for (const forward of [true, false]) {
      const order = nets.map((_, i) => i).filter((i) => spans[i][1] > spans[i][0] === forward);
      if (forward) order.reverse();
      order.forEach((i, n) => {
        for (const j of order.slice(0, n)) {
          const [low, high] = [Math.max(Math.min(...spans[i]), Math.min(...spans[j])), Math.min(Math.max(...spans[i]), Math.max(...spans[j]))];
          if (low < high + pitch * 2) level[i] = Math.max(level[i], level[j] + 1);
        }
      });
    }
    const deepest = Math.max(1, ...level);
    const gap = Math.min(pitch * 1.4, (street - 60) / deepest);
    nets.forEach(([a, b], i) => {
      const turn = from + street / 2 + (level[i] - deepest / 2) * gap;
      const [start, end] = [tip(a.points), tip(b.points)];
      const points = wire([start, { ...start, [through]: turn }, { ...end, [through]: turn }, end], 30);
      joined += line(points);
      a.onward = points;
      b.onward = points.toReversed();
      const whole = [...a.points.slice(0, -1), ...points, ...b.points.slice(0, -1).toReversed()];
      const key = `${a.place}-${b.place}`;
      if (!links.has(key) || lengthOf(whole) < lengthOf(links.get(key)!)) links.set(key, whole);
    });
  };

  for (const [a, b] of [[at(-0.5, -1), at(0.5, -1)], [at(-1, 0), 0], [0, at(1, 0)], [at(-0.5, 1), at(0.5, 1)]]) {
    channel(match(right(a), left(b), ({ points }) => tip(points).y), corners[a].x + width, "y");
  }
  // Between rows every place meets two others, half of its exits going to each.
  for (const [upper, lower] of [
    [[at(-0.5, -1), at(0.5, -1)], [at(-1, 0), 0, at(1, 0)]],
    [[at(-1, 0), 0, at(1, 0)], [at(-0.5, 1), at(0.5, 1)]],
  ]) {
    const share = (exits: Exit[], i: number, other: number) => {
      const partners = (upper.includes(i) ? lower : upper).filter((j) => Math.abs(places[j].x - places[i].x) === 0.5);
      const cut = Math.ceil(exits.length / 2);
      return partners.length < 2 ? exits : places[other].x < places[i].x ? exits.slice(0, cut) : exits.slice(cut);
    };
    const nets = upper.flatMap((a) => lower.filter((b) => Math.abs(places[a].x - places[b].x) === 0.5).flatMap((b) =>
      match(share(bottom(a), a, b), share(top(b), b, a), ({ points }) => tip(points).x)));
    channel(nets, corners[upper[0]].y + height, "x");
  }
  // The rest end in the street, or run on where there is nothing next to them.
  let stubs = "";
  exits.forEach((exit, n) => {
    if (exit.onward) return;
    const end = tip(exit.points);
    const { x, y } = corners[exit.place];
    const [dx, dy] = [end.x < x + 1 ? -1 : end.x > x + width - 1 ? 1 : 0, end.y < y + 1 ? -1 : end.y > y + height - 1 ? 1 : 0];
    if (exit.place === last && dy > 0) return;
    const { x: column, y: row } = places[exit.place];
    const open = (dx && Math.abs(column + dx) > 1) || (dy && Math.abs(row + dy) > 1);
    const long = !open ? 12 + noise(n) * 26 : dx && row ? 30 + noise(n) * (street - 70) : 120 + noise(n) * 520;
    const stop = dx ? { x: end.x + dx * long, y: end.y } : { x: end.x, y: end.y + dy * long };
    exit.onward = [end, stop];
    stubs += line(exit.onward) + ring({ x: stop.x + dx * fine * 2, y: stop.y + (dx ? 0 : dy) * fine * 2 }, fine * 2);
  });
  node("path", wires, { class: "stub", "stroke-width": fine.toFixed(2), d: stubs });
  node("path", wires, { class: "net", "stroke-width": fine.toFixed(2), d: joined });

  /* Chips */

  const bodies = places.map((_, i) => {
    if (!i) return node("g", wires, {});
    return chip(half, chips[i].x + corners[i].x, chips[i].y + corners[i].y);
  });
  function chip(half: number, x: number, y: number) {
    const chip = node("g", wires, { class: "chip", transform: `translate(${x} ${y})` });
    node("rect", chip, { class: "chip-body", x: -half, y: -half, width: half * 2, height: half * 2, rx: half * 0.12 });
    node("rect", chip, { class: "chip-die", x: -half * 0.5, y: -half * 0.5, width: half, height: half, rx: half * 0.08 });
    node("circle", chip, { class: "chip-mark", cx: -half * 0.74, cy: -half * 0.74, r: half * 0.07 });
    return chip;
  }

  /* Gold: from the last chip to the contacts at the edge of the board. */

  const from = { x: chips[last].x + corners[last].x, y: chips[last].y + corners[last].y + half };
  const gold = contacts.map((contact, k) => {
    const x = from.x + (k + 0.5) * lane * 1.1;
    const level = bus + (contacts.length - 1 - k) * Math.max(lane, 4.5);
    const pin = contact.x + contact.width / 2;
    return node("path", wires, { class: "gold", "stroke-width": weight.toFixed(2), d: line(wire([{ x, y: from.y }, { x, y: level }, { x: pin, y: level }, { x: pin, y: contact.top }], small ? 8 : 16)) });
  });

  /* From the processor to the menu */

  const spread = photo.width / 50;
  const feeds = menuItems.map((item, i) => {
    const { right, y, height: tall } = box(item);
    const end = { x: right + 20, y: y + tall / 2 };
    const offset = (i - (menuItems.length - 1) / 2) * spread;
    if (above) {
      const x = processor.x + offset;
      const aside = { x: width - 32 + i * 5, y: photo.bottom - i * 5 };
      return wire([{ x, y: processor.y }, { x, y: aside.y }, aside, { x: aside.x, y: end.y }, end], 8);
    }
    const from = processor.y + offset;
    const bend = photo.x - 6;
    return [{ x: processor.x, y: from }, { x: bend, y: from }, { x: Math.max(end.x + 10, bend - Math.abs(end.y - from)), y: end.y }, end];
  });
  const menu = feeds.map((points) => {
    const { x, y } = tip(points);
    points[points.length - 1] = { x: x + radius, y };
    return [
      node("path", wires, { class: "feed", "stroke-width": weight.toFixed(2), d: line(points) }),
      node("circle", wires, { class: "dot", "stroke-width": weight.toFixed(2), cx: x, cy: y, r: radius }),
    ];
  });

  // The last bit inside a place, which scrolls along with it.
  function spurs(element: HTMLElement, x: number, y: number, slots: Point[]) {
    const svg = find<SVGSVGElement>(".spurs", element);
    svg.replaceChildren();
    svg.setAttribute("stroke-width", fine.toFixed(2));
    const paths: Point[][] = [];
    // Each row of slots takes the light on from the row before it.
    let from = y;
    for (const row of new Set(slots.map((slot) => Math.round(slot.y)))) {
      const group = slots.filter((slot) => Math.round(slot.y) === row);
      group.forEach((slot, k) => {
        const under = slot.y + (small ? 12 : 22) + k * lane;
        const start = x + rails[Math.max(0, rails.length - 1 - k)];
        paths.push(wire([{ x: start, y: from }, { x: start, y: under }, { x: slot.x, y: under }, slot], small ? 7 : 14));
      });
      from = row;
    }
    for (const points of paths) node("path", svg, { class: "spur", d: line(points) });
    for (const points of paths) {
      const lit = node("path", svg, { class: "lit", d: line(points), pathLength: 1 });
      lit.style.setProperty("--wait", `${Math.min(500, Math.max(0, (points[0].y - y) * 0.35))}ms`);
    }
  }

  // Neighbours have a trace between them. Everything else goes through the processor.
  function link(from: number, to: number): Point[] {
    const points = links.get(`${from}-${to}`) ?? links.get(`${to}-${from}`)?.toReversed();
    if (points) return points;
    if (from && to) return [...link(from, 0), ...link(0, to)];
    const [a, b] = [from, to].map((i) => ({ x: chips[i].x + corners[i].x, y: chips[i].y + corners[i].y }));
    return wire([a, { x: a.x, y: (a.y + b.y) / 2 }, { x: b.x, y: (a.y + b.y) / 2 }, b]);
  }

  return {
    menu,
    gold,
    chips: bodies,
    weight,
    street,
    processor,
    route: (from, to) => (from ? link(from, to) : [...feeds[to - 1].toReversed(), ...link(0, to)]),
    wave(place) {
      const { x, y } = chips[place];
      const { x: left, y: top } = corners[place];
      const lit: Lit[] = boards[place]!.traces.filter(({ via }) => via);
      exits.forEach((exit, n) => {
        if (exit.place !== place) return;
        const points = [...exit.points.slice(1, -1), ...(exit.onward ?? [tip(exit.points)])].map((point) => ({ x: point.x - left, y: point.y - top }));
        lit.push({ points, path: new Path2D(line(points)), delay: n % 5 });
      });
      return new Wave({ x, y }, lit, Math.hypot(Math.max(x, width - x), Math.max(y, height - y)), fine * 1.15);
    },
  };
}
