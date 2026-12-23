// A page that opens on top of the board carries only its own content. The
// board behind it comes from the home page; until then its links work as usual.
import { localize } from "../language";
import { page } from "./pages";

if (!document.querySelector(".stage")) {
  const stage = document.adoptNode((await page("/")).querySelector(".stage")!);
  localize(stage);
  document.querySelector("main")!.prepend(stage);
}
await import("./main");
