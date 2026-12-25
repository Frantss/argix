import { Link, useCanGoBack, useRouter } from "@tanstack/solid-router";
import { createSignal, onSettled } from "solid-js";
import {
  groups,
  original,
  pageFromUrl,
  parentOf,
  programName,
  routes,
  samples,
  sectionName,
  sourceFor,
  topics,
} from "../docs";
import { guides, sections } from "../guides";
import { stream } from "../stream";
import { fullSource, programs } from "./books";
import { Hero } from "./Hero";
import { Github, Icon, Logo } from "./icons";
import { Learn } from "./landing";

const paths = new Map([...routes].map(([path, id]) => [id, path.slice(1)]));
function entries(id: string, query: string) {
  const entry = (topic: string, title: string, detail = "") => ({
    topic,
    title,
    detail,
  });

  if (id === "docs" && query)
    return [...topics, ...programs]
      .filter(([key, item]) =>
        `${key} ${item.title} ${item.hint} ${item.keywords ?? ""}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      )
      .map(([key, item]) =>
        entry(key, item.title, programName(item.commands[0])),
      );
  if (guides[id])
    return guides[id].links.map((key) => {
      const lesson = topics.get(key) ?? programs.get(key);
      return entry(
        key,
        lesson?.title ??
          guides[key]?.title ??
          sections[key as keyof typeof sections] ??
          key,
        lesson?.commands[0] ?? "",
      );
    });
  if (id === "examples")
    return samples.map((item) =>
      entry(
        item.topic,
        item.title,
        groups
          .get(item.topic)
          ?.map((option) => option.label)
          .join(" · "),
      ),
    );
  return [];
}
let previousIndex: number | undefined;
const locations = new Map<string, number>();
export function Page(props: { id: string }) {
  const page = props.id;
  const entering = previousIndex !== undefined;
  const router = useRouter();
  const canGoBack = useCanGoBack();

  const home = page === "home";
  const standalone = Object.hasOwn(sections, page);
  const item =
    page === "play"
      ? programs.get("book.rel")
      : (programs.get(page) ?? topics.get(page));
  const group = groups.get(item?.topic ?? "") ?? [];
  const [query, setQuery] = createSignal("");
  const [theme, setTheme] = createSignal("dark");
  const [open, setOpen] = createSignal(false);
  const [mode, setMode] = createSignal("read");
  const [modifier, setModifier] = createSignal("Ctrl");
  const list = () => entries(page, query());
  let closeSession: (() => void) | undefined;
  function go(id: string) {
    const path = paths.get(id);
    if (path)
      void router.navigate({
        to: "/$/",
        params: { _splat: path },
        replace: true,
      });
    else void router.navigate({ to: "/", replace: true });
  }
  function back() {
    if (mode() !== "read") closeSession?.();
    else if (!home) {
      if (canGoBack()) router.history.back();
      else go(parentOf(item?.topic ?? page));
    }
  }
  function choose(value: string) {
    setTheme(value);
    document.documentElement.dataset.theme = value;
    setOpen(false);
    document.getElementById("theme")?.focus();
    try {
      localStorage.setItem("argix.theme", value);
    } catch {
      return;
    }
  }
  function toggle() {
    setOpen(!open());
    onSettled(() => {
      if (open())
        document
          .querySelector<HTMLButtonElement>('#themes [aria-pressed="true"]')
          ?.focus();
    });
  }
  onSettled(() => {
    const url = new URL(window.location.href);
    const anchor = pageFromUrl(url);
    if (url.hash && anchor !== page && paths.has(anchor)) {
      go(anchor);
      return;
    }
    setTheme(document.documentElement.dataset.theme ?? "dark");
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setModifier("⌘");
    if (page === "docs") setQuery(url.searchParams.get("q") ?? "");
    const controller = new AbortController();
    const { signal } = controller;
    const index = router.state.location.state.__TSR_index;
    const duration =
      previousIndex === undefined ? 0 : index < previousIndex ? 220 : 400;
    previousIndex = index;
    const screen = document.getElementById("screen");
    function reveal() {
      if (!screen) return;
      screen.removeAttribute("data-entering");
      if (!duration) return;
      const stop = stream(screen, duration);
      if (stop) signal.addEventListener("abort", stop);
    }
    if (!item) reveal();
    let cleanup: (() => void) | undefined;
    if (item)
      void import("../playground").then(({ mount }) => {
        if (signal.aborted) return;
        const session = mount(
          item,
          setMode,
          page === "play" || Boolean(item.book && url.searchParams.has("argv")),
        );
        reveal();
        closeSession = session.back;
        cleanup = () => session.destroy();
      });
    const rows = () =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          open()
            ? "#themes button"
            : home
              ? ".site-header nav a, .homepage :is(button,a)"
              : "#menu :is(a,button)",
        ),
      ).filter((element) => element.getClientRects().length);
    if (page === "docs" && url.hash === "#search")
      document.getElementById("search")?.focus();
    else if (!item && !home)
      (rows()[locations.get(page) ?? 0] ?? rows()[0])?.focus({
        preventScroll: true,
      });
    function outside(e: Event) {
      if (e.target instanceof Element && !e.target.closest(".theme"))
        setOpen(false);
    }
    document.addEventListener("pointerdown", outside, { signal });
    document.addEventListener("focusin", outside, { signal });
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
        if (
          e.target instanceof HTMLTextAreaElement ||
          (e.target instanceof HTMLInputElement && e.target.id !== "command") ||
          e.target === document.getElementById("search")
        ) {
          if (
            e.key === "Escape" ||
            (e.key === "ArrowDown" && e.target instanceof HTMLInputElement)
          ) {
            e.preventDefault();
            rows()[0]?.focus();
          }
          return;
        }
        if (!open() && mode() === "read" && e.key === "/") {
          e.preventDefault();
          if (page === "docs") document.getElementById("search")?.focus();
          else
            void router.navigate({
              to: "/$/",
              params: { _splat: "docs" },
              hash: "search",
            });
          return;
        }

        if (home && !open() && e.key === "Escape") {
          e.preventDefault();
          rows()[0]?.focus();
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          if (open()) {
            setOpen(false);
            document.getElementById("theme")?.focus();
          } else back();
          return;
        }
        if (!open() && mode() === "edit") return;
        if (
          !open() &&
          mode() === "read" &&
          group.length &&
          (e.key === "ArrowLeft" || e.key === "ArrowRight")
        ) {
          e.preventDefault();
          const current = group.findIndex((option) => option.id === page);
          go(
            group[
              (current + group.length + (e.key === "ArrowLeft" ? -1 : 1)) %
                group.length
            ].id,
          );
          return;
        }
        const options = rows();
        if (!options.length) return;
        if (!home && !open() && /^[1-9]$/.test(e.key)) {
          e.preventDefault();
          options[Number(e.key) - 1]?.click();
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const focused = document.activeElement;
          const index =
            focused instanceof HTMLElement ? options.indexOf(focused) : -1;
          options[
            index < 0
              ? e.key === "ArrowUp"
                ? options.length - 1
                : 0
              : (index + options.length + (e.key === "ArrowUp" ? -1 : 1)) %
                options.length
          ].focus();
        }
      },
      { signal },
    );
    return () => {
      controller.abort();
      cleanup?.();
    };
  });
  const title =
    page === "docs"
      ? "Documentation"
      : page === "examples"
        ? "Examples"
        : (guides[page]?.title ?? page);
  const label = () => `Change theme (current: ${theme()})`;
  return (
    <>
      <main>
        <section
          id="screen"
          data-entering={entering ? "" : undefined}
          aria-label="Argix terminal"
          class={home ? "flex flex-col" : ""}
        >
          <div
            class={
              home
                ? "homepage"
                : standalone
                  ? "mx-auto w-full max-w-6xl pb-12"
                  : "min-w-0"
            }
          >
            {home ? (
              <Hero />
            ) : item || standalone ? null : (
              <>
                <h2>{title}</h2>
                <p>{guides[page]?.hint}</p>
              </>
            )}
            {page === "docs" && (
              <input
                id="search"
                type="search"
                aria-label="Search documentation"
                placeholder="Search topics and commands"
                value={query()}
                onInput={(e) => setQuery(e.currentTarget.value)}
              />
            )}
            {query() && !list().length && <p>No topics match “{query()}”.</p>}
            {item && mode() !== "run" && mode() !== "prompt" && (
              <>
                <div class="path">
                  <Link
                    to="/$/"
                    params={{ _splat: paths.get(parentOf(item.topic)) }}
                  >
                    {sectionName(item)}
                  </Link>
                </div>
                <h2>{item.title}</h2>
              </>
            )}
            {group.length > 0 && mode() === "read" && (
              <nav
                aria-label="Examples for this topic"
                class="examples flex flex-wrap items-center gap-x-4 text-sm"
              >
                {group.map((option) => (
                  <Link
                    to="/$/"
                    replace
                    activeOptions={{ exact: true }}
                    params={{ _splat: paths.get(option.id) }}
                    aria-current={option.id === page ? "page" : undefined}
                  >
                    {option.label}
                  </Link>
                ))}
              </nav>
            )}
            <div id="content">
              {item && (
                <>
                  <p>{item.hint}</p>
                  <pre class="source">
                    {item.book
                      ? fullSource(item.book, original(item))
                      : sourceFor(item)}
                  </pre>
                </>
              )}
            </div>
            {!home && (
              <nav id="menu" aria-label="Navigation">
                {list().map((entry, i) => {
                  const label = (
                    <>
                      <span class="number">[{i + 1}]</span>
                      <span>{entry.title}</span>
                      {entry.detail && <small>{entry.detail}</small>}
                    </>
                  );
                  const focus = () => locations.set(page, i);

                  return (
                    <Link
                      to="/$/"
                      params={{ _splat: paths.get(entry.topic) }}
                      onFocus={focus}
                    >
                      {label}
                    </Link>
                  );
                })}
              </nav>
            )}
            {item?.topic === "terminal.select" && (
              <pre id="selection" class="result mt-4" role="status" hidden />
            )}
            {standalone && <Learn page={page} />}

            {item && (
              <section id="session" hidden>
                <div id="output" role="log" aria-label="Example output" />
                <form id="terminal">
                  <label for="command">$</label>
                  <input
                    id="command"
                    role="combobox"
                    aria-controls="suggestions"
                    aria-expanded="false"
                    aria-autocomplete="list"
                    aria-label="Example command"
                    spellcheck={false}
                    autocomplete="off"
                    autocapitalize="off"
                    enterkeyhint="go"
                  />
                </form>
                <div
                  id="suggestions"
                  role="listbox"
                  aria-label="Completions"
                  hidden
                />
                <div id="presets" />
              </section>
            )}
          </div>
          {home && (
            <nav class="home-links" aria-label="Footer">
              <Link to="/" aria-label="Argix home">
                <Logo />
              </Link>
              <Link to="/$/" params={{ _splat: "docs" }}>
                Documentation
              </Link>
              <Link to="/$/" params={{ _splat: "cookbook" }}>
                Cookbook
              </Link>
              <Link to="/$/" params={{ _splat: "play" }}>
                Playground
              </Link>
              <a href="https://github.com/Frantss/argix">GitHub</a>
            </nav>
          )}
        </section>
      </main>
      <footer>
        <button
          type="button"
          id="back"
          hidden={home || mode() === "edit"}
          onClick={back}
        >
          <kbd>Esc</kbd>{" "}
          <span>
            {mode() === "run" || mode() === "prompt" ? "Topic" : "Back"}
          </span>
        </button>
        <span id="keys">
          {mode() === "edit" ? (
            <>
              <span>
                <kbd>{modifier()}</kbd>
                <kbd>Enter</kbd>Apply
              </span>
              <span>
                <kbd>Esc</kbd>Cancel
              </span>
            </>
          ) : mode() === "run" && !item?.prompt ? (
            <>
              <span>
                <kbd>Tab</kbd>Complete
              </span>
              <span>
                <kbd>↑</kbd>
                <kbd>↓</kbd>History
              </span>
            </>
          ) : (
            <>
              {group.length > 0 && mode() === "read" && (
                <span>
                  <kbd>←</kbd>
                  <kbd>→</kbd>Examples
                </span>
              )}
              <span>
                <kbd>↑</kbd>
                <kbd>↓</kbd>Navigate
              </span>
              <span>
                <kbd>Enter</kbd>Select
              </span>
            </>
          )}
        </span>
        <div class="theme">
          <button
            type="button"
            class="icon"
            id="theme"
            title={label()}
            aria-label={label()}
            aria-expanded={open() ? "true" : "false"}
            aria-controls="themes"
            onClick={toggle}
          >
            <Icon name={theme()} />
          </button>
          <fieldset id="themes" aria-label="Theme" hidden={!open()}>
            {["Dark", "Light", "System"].map((name) => (
              <button
                type="button"
                value={name.toLowerCase()}
                aria-pressed={theme() === name.toLowerCase() ? "true" : "false"}
                onClick={() => choose(name.toLowerCase())}
              >
                {name}
              </button>
            ))}
          </fieldset>
        </div>
        <Github />
      </footer>
    </>
  );
}
