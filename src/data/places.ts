import { homeCopy as copy, type Locale } from "./home";
import { profile } from "./profile";

type Localized = Record<Locale, string>;
/** Where a board is, in screens from the first one: to the right and down. */
export type Spot = [number, number];
export type Place = { path: string; name: Localized; title: Localized; description: string; spot: Spot };

// The boards of the site, in the order that scrolling goes through them. Each is further down than
// the one before it: the trace of a heading then leaves the board on the side that it leads to.
type Listed = Omit<Place, "title"> & Partial<Place>;
export const places: Place[] = ([
  {
    path: "/",
    spot: [0, 0],
    name: { en: profile.name, fi: profile.name },
    title: { en: `${profile.name} - Software engineer and CTO`, fi: `${profile.name} - Ohjelmistokehittäjä ja teknologiajohtaja` },
    description: profile.description,
  },
  {
    path: "/projects/",
    spot: [1, 0.75],
    name: copy.projects.title,
    description: "A collection of software projects by Juha Ala-Rantala, including full-stack apps, AI experiments, desktop tools, mobile apps, and static websites.",
  },
  {
    path: "/work/",
    spot: [-0.55, 1.25],
    name: copy.work.title,
    description: "Juha Ala-Rantala's work history: Clevoy, Tampere University, and Prima Power.",
  },
  {
    path: "/education/",
    spot: [0.55, 2],
    name: copy.studies.title,
    description: "Juha Ala-Rantala's studies at Tampere University and Seinäjoki University of Applied Sciences.",
  },
  {
    path: "/about/",
    spot: [1.6, 2.55],
    name: copy.about.title,
    description: "How Juha Ala-Rantala works: AI-first software built end to end, next to the people who use it.",
  },
  {
    path: "/blog/",
    spot: [0.1, 3.1],
    name: copy.writing.title,
    description: "Longer-form writing by Juha Ala-Rantala about software projects, product decisions, and lessons learned while building.",
  },
  {
    path: "/contact/",
    spot: [1.35, 3.8],
    name: copy.contact.title,
    description: "Email, LinkedIn, GitHub, and CV of Juha Ala-Rantala, a software engineer in Seinäjoki, Finland.",
  },
] satisfies Listed[]).map((place) => ({ title: place.name, ...place }));

export const placeAt = (path: string) => places.find((place) => place.path === path)!;

// Where the boards of one place are around it, further out than it is itself.
const around: Record<string, Spot[]> = {
  "/projects/": [[1, 0.1], [1, -0.8], [1.05, 0.75], [1.1, -0.35]],
  "/work/": [[1.1, -0.7], [1.2, 0.05], [1.1, 0.8]],
  "/education/": [[1.1, -0.5], [1.1, 0.6]],
  "/blog/": [[1.05, 0.5], [1.1, -0.2], [1, 1]],
};

/** Where the board of a page is, by its number in the list that it is opened from. */
export function spotIn(parent: string, index: number): Spot {
  const spots = around[parent];
  const [x, y] = placeAt(parent).spot;
  const [right, down] = spots[index % spots.length];
  return [x + right, y + down];
}
