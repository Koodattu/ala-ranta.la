// A page that is opened from one of the places carries only its own board. The
// rest of them come from the home page; until then its links work as usual.
import { localize } from "../language";
import { page } from "./pages";

if (!document.querySelector(".stage")) {
  const own = document.querySelector(".place")!;
  const stage = document.adoptNode((await page("/")).querySelector(".stage")!);
  stage.querySelector(".here")!.classList.remove("here");
  localize(stage);
  own.replaceWith(stage);
  stage.append(own);
}
await import("./main");
