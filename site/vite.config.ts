import solid from "@solidjs/vite-plugin";
import tailwind from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/solid-start/plugin/vite";
import { defineConfig } from "vite";
import { routes } from "./docs.ts";

export default defineConfig({
  server: { port: 3077, strictPort: true },
  plugins: [
    tailwind(),
    tanstackStart({
      pages: ["/", ...routes.keys()].map((path) => ({ path })),
      prerender: {
        enabled: true,
        autoStaticPathsDiscovery: false,
        crawlLinks: false,
        autoSubfolderIndex: true,
        failOnError: true,
      },
      sitemap: { enabled: false },
    }),
    solid({ ssr: true }),
  ],
});
