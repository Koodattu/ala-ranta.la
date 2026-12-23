// What makes each board a different one: the few lines around what is on it.
import type { Plan, Run } from "./strays";
import type { Side } from "./routes";

const run = (from: Side, at: number, to: Side, until: number, lanes: number): Run => ({ from: [from, at], to: [to, until], lanes });

const plans: Record<string, Partial<Plan>> = {
  "/projects/": { runs: [run("top", 0.95, "bottom", 0.95, 3)], lanes: 2, through: 0.6 },
  "/work/": { runs: [run("top", 0.64, "right", 0.16, 2), run("bottom", 0.58, "right", 0.9, 3)], lanes: 2, through: 0.3 },
  "/education/": { runs: [run("bottom", 0.36, "right", 0.84, 3), run("top", 0.42, "right", 0.2, 2)], lanes: 2, through: 0.5 },
  "/about/": { runs: [run("top", 0.965, "bottom", 0.965, 2)], lanes: 2, through: 0.35 },
  "/blog/": { runs: [run("top", 0.4, "right", 0.18, 3), run("bottom", 0.3, "right", 0.88, 2)], lanes: 1, through: 0.4 },
  "/contact/": { runs: [run("top", 0.3, "right", 0.1, 2), run("bottom", 0.2, "bottom", 0.72, 3)], lanes: 2, through: 0.3 },
};

/** The same one on every visit. */
export function planOf(path: string): Plan {
  const seed = [...path].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7);
  return { runs: [], lanes: 1 + (seed % 3), through: 0.25 + (seed % 7) * 0.07, seed, ...plans[path] };
}
