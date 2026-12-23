import { homeCopy as copy, type Locale } from "./home";
import { profile } from "./profile";

type Localized = Record<Locale, string>;
export type Place = { path: string; x: number; y: number; name: Localized; title: Localized; description: string };

// The stops of the site in travel order: a ring around the home page, so that
// home touches every other place and each place touches the next.
export const places: Place[] = [
  {
    path: "/",
    x: 0,
    y: 0,
    name: { en: profile.name, fi: profile.name },
    title: { en: `${profile.name} - Software engineer and CTO`, fi: `${profile.name} - Ohjelmistokehittäjä ja teknologiajohtaja` },
    description: profile.description,
  },
  {
    path: "/projects/",
    x: 1,
    y: 0,
    name: copy.projects.title,
    description: "A collection of software projects by Juha Ala-Rantala, including full-stack apps, AI experiments, desktop tools, mobile apps, and static websites.",
  },
  {
    path: "/work/",
    x: 0.5,
    y: -1,
    name: copy.work.title,
    description: "Juha Ala-Rantala's work history: Clevoy, Tampere University, and Prima Power.",
  },
  {
    path: "/education/",
    x: -0.5,
    y: -1,
    name: copy.studies.title,
    description: "Juha Ala-Rantala's studies at Tampere University and Seinäjoki University of Applied Sciences.",
  },
  {
    path: "/about/",
    x: -1,
    y: 0,
    name: copy.about.title,
    description: "How Juha Ala-Rantala works: AI-first software built end to end, next to the people who use it.",
  },
  {
    path: "/blog/",
    x: -0.5,
    y: 1,
    name: copy.writing.title,
    description: "Longer-form writing by Juha Ala-Rantala about software projects, product decisions, and lessons learned while building.",
  },
  {
    path: "/contact/",
    x: 0.5,
    y: 1,
    name: copy.contact.title,
    description: "Email, LinkedIn, GitHub, and CV of Juha Ala-Rantala, a software engineer in Seinäjoki, Finland.",
  },
].map((place) => ({ title: place.name, ...place }));

export const placeAt = (path: string) => places.find((place) => place.path === path)!;
