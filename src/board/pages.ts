import { localize } from "../language";

export async function page(path: string) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return new DOMParser().parseFromString(await response.text(), "text/html");
}

const views = new Map<string, Promise<HTMLElement>>();

/** The page that opens at an address, fetched once and kept. */
export function load(path: string) {
  let view = views.get(path);
  if (!view) {
    view = page(path).then((source) => {
      const element = document.adoptNode(source.querySelector<HTMLElement>(".view")!);
      localize(element);
      element.hidden = true;
      document.querySelector("main")!.append(element);
      return element;
    });
    view.catch(() => views.delete(path));
    views.set(path, view);
  }
  return view;
}

export const keep = (path: string, view: HTMLElement) => views.set(path, Promise.resolve(view));
