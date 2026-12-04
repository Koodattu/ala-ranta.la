import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://ala-ranta.la",
  output: "static",
  trailingSlash: "always",
  // Pages render both languages and show the preferred one (Finnish by default), so there is no locale routing.
  redirects: {
    "/fi/": "/?lang=fi",
    "/about/": "/",
  },
  // Fetch every link's page once it scrolls into view, so taps on touch screens (no hover) don't wait for the network.
  // Browsers that support speculation rules also render the header pages ahead of time (see BaseLayout).
  prefetch: {
    prefetchAll: true,
    defaultStrategy: "viewport",
  },
  integrations: [sitemap()],
});
