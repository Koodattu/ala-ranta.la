export type Language = "en" | "fi";

const root = document.documentElement;
const isLanguage = (value: unknown): value is Language => value === "en" || value === "fi";

export const language = (): Language => (root.dataset.preferredLanguage === "en" ? "en" : "fi");

/** What the visitor chose, which a page written in one language may differ from. */
export function chosenLanguage(): Language {
  try {
    const saved = localStorage.getItem("preferredLanguage");
    if (isLanguage(saved)) return saved;
  } catch {
    // Storage can be unavailable; Finnish is the default.
  }
  return "fi";
}

/** Labels and links that differ by language. Text is rendered in both, and CSS shows one. */
export function localize(from: ParentNode = document) {
  for (const element of from.querySelectorAll(`[data-language-aria-${language()}]`)) {
    element.setAttribute("aria-label", element.getAttribute(`data-language-aria-${language()}`)!);
  }
  for (const element of from.querySelectorAll(`[data-language-href-${language()}]`)) {
    element.setAttribute("href", element.getAttribute(`data-language-href-${language()}`)!);
  }
}

export function setLanguage(value: Language) {
  root.dataset.preferredLanguage = value;
  if (root.lang !== value) root.lang = value;
  const title = document.querySelector("title")?.getAttribute(`data-title-${value}`);
  if (title) document.title = title;
  for (const link of document.querySelectorAll("[data-language-choice]")) {
    if (link.getAttribute("data-language-choice") === value) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  }
  localize();
}

setLanguage(language());

for (const link of document.querySelectorAll<HTMLAnchorElement>("[data-language-choice]")) {
  link.addEventListener("click", (event) => {
    const choice = link.dataset.languageChoice as Language;
    try {
      localStorage.setItem("preferredLanguage", choice);
    } catch {
      // Without storage the choice lasts until the next page load.
    }
    // Pages that render both languages switch in place; single-language pages follow the link.
    if (!("languageInPlace" in link.dataset)) return;
    event.preventDefault();
    setLanguage(choice);
  });
}
