import { Link } from "@tanstack/solid-router";
import { createSignal, onSettled } from "solid-js";
import { firstResult, frames, transcript } from "../recording";
import { Logo } from "./icons";
import { Landscape } from "./Landscape";
import { QuickStart } from "./QuickStart";
import { Tabs } from "./Tabs";

function Recording() {
  const [paused, setPaused] = createSignal(false);
  const [text, setText] = createSignal(frames[firstResult].text);
  let screen!: HTMLPreElement;
  let update = () => {};
  onSettled(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let timer: number;
    let index = firstResult;
    function schedule() {
      window.clearTimeout(timer);
      if (!visible || document.hidden || paused()) return;
      timer = window.setTimeout(() => {
        index = (index + 1) % frames.length;
        setText(frames[index].text);
        schedule();
      }, frames[index].delay);
    }
    function reduce() {
      if (motion.matches) {
        setPaused(true);
        index = firstResult;
        setText(frames[index].text);
      }
      if (motion.matches) window.clearTimeout(timer);
      else schedule();
    }
    update = schedule;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    });
    observer.observe(screen);
    motion.addEventListener("change", reduce);
    document.addEventListener("visibilitychange", schedule);
    reduce();
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      motion.removeEventListener("change", reduce);
      document.removeEventListener("visibilitychange", schedule);
    };
  });
  return (
    <>
      <button
        type="button"
        class="playback"
        onClick={() => {
          setPaused(!paused());
          onSettled(update);
        }}
      >
        {paused() ? "Resume" : "Pause"}
      </button>
      <pre
        ref={(el) => {
          screen = el;
        }}
        aria-hidden="true"
      >
        {text()
          .split(/(\$ |--watch|--verbose|--help|_$)/g)
          .map((part, i) =>
            i % 2 ? <span class="number">{part}</span> : part,
          )}
      </pre>
      <span class="sr-only">{transcript}</span>
    </>
  );
}
export function Hero() {
  const [active, select] = createSignal(0);
  return (
    <div class="hero">
      <div>
        <h1>
          <span class="sr-only">Argix: </span>
          <Logo />
          Command-line tools
          <br />
          with types built in.
        </h1>
        <p>
          Define your CLI in TypeScript. Argix parses arguments, checks input
          and generates help.
        </p>
        <div class="hero-links">
          <Link to="/$/" params={{ _splat: "docs/start" }}>
            Get started{" "}
            <svg class="ico" viewBox="0 0 16 16" aria-hidden="true">
              <path
                fill-rule="evenodd"
                d="M1 7h10V5H9V3h2v2h2v2h2v2h-2v2h-2v2H9v-2h2V9H1z"
              />
            </svg>
          </Link>
          <Link to="/$/" params={{ _splat: "play" }}>
            <svg class="ico" viewBox="0 0 16 16" aria-hidden="true">
              <path
                fill-rule="evenodd"
                d="M1 3h3v2h2v2h2v2H6v2H4v2H1v-2h2V9h2V7H3V5H1zM8 11h7v2H8z"
              />
            </svg>{" "}
            Try the playground
          </Link>
        </div>
        <QuickStart />
      </div>
      <div class="preview">
        <Landscape />
        <Tabs
          name="preview"
          label="Hero preview"
          options={["Recording", "Example"]}
          active={active()}
          select={select}
        />
        <div
          id="preview"
          role="tabpanel"
          aria-labelledby={`preview-tab-${active()}`}
        >
          {active() === 0 ? (
            <Recording />
          ) : (
            <pre class="example">
              <span>const</span>
              {" cli = "}
              <b>command</b>
              {"({\n  watch: "}
              <b>flag</b>
              {"(),\n  verbose: "}
              <b>count</b>
              {"({ alias: "}
              <em>{'"v"'}</em>
              {" }),\n});"}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
