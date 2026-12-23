import { localize } from "../language";

export async function page(path: string) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return new DOMParser().parseFromString(await response.text(), "text/html");
}

const boards = new Map<string, Promise<HTMLElement>>();

/** The board of a page, fetched once. */
export function load(path: string) {
  let board = boards.get(path);
  if (!board) {
    board = page(path).then((source) => {
      const element = document.adoptNode(source.querySelector<HTMLElement>(".place.here")!);
      localize(element);
      element.classList.remove("here");
      return element;
    });
    board.catch(() => boards.delete(path));
    boards.set(path, board);
  }
  return board;
}
