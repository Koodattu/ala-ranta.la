import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://ala-ranta.la",
  output: "static",
  trailingSlash: "always",
  // Pages render both languages and show the preferred one (Finnish by default), so there is no locale routing.
  redirects: {
    "/fi/": "/?lang=fi",
  },
  integrations: [sitemap()],
});
