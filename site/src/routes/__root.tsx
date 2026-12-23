import type { JSX } from "@solidjs/web";
import {
  createRootRoute,
  HeadContent,
  Link,
  Scripts,
} from "@tanstack/solid-router";
import styles from "../../style.css?url";
import { Logo, Symbols } from "../icons";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width,initial-scale=1" },
      { title: "Argix | TypeScript CLI toolkit" },
      {
        name: "description",
        content:
          "Define command-line tools in TypeScript with Argix. Learn how to parse arguments, prompt users and run commands with examples in your browser.",
      },
    ],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "icon", type: "image/svg+xml", href: "/argix.svg" },
    ],
    scripts: [
      {
        children: `try { const theme = localStorage.getItem("argix.theme"); if(theme==="light"||theme==="system") document.documentElement.dataset.theme=theme; } catch {}`,
      },
    ],
  }),
  shellComponent: Document,
  notFoundComponent: () => (
    <main>
      <section id="screen">
        <h1>Page not found</h1>
        <a href="/">Return to Argix</a>
      </section>
    </main>
  ),
});
function Document(props: { children: JSX.Element }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <Symbols />
        <header class="site-header">
          <Link
            to="/"
            class="brand"
            aria-label="Argix home"
            activeOptions={{ exact: true }}
          >
            <Logo />
          </Link>
          <a
            class="release"
            href="https://www.npmjs.com/package/@argix/runner"
            aria-label="Argix runner 0.1.0 on npm"
          >
            v0.1.0
          </a>
          <nav aria-label="Main">
            <Link to="/$/" params={{ _splat: "docs" }}>
              Docs
            </Link>
            <Link to="/$/" params={{ _splat: "cookbook" }}>
              Cookbook
            </Link>
            <Link to="/$/" params={{ _splat: "play" }} aria-label="Playground">
              Play<span>ground</span>
            </Link>
            <Link to="/$/" params={{ _splat: "install" }}>
              Install
            </Link>
          </nav>
        </header>
        {props.children}
        <Scripts />
      </body>
    </html>
  );
}
