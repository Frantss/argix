import { createSignal, onCleanup } from "solid-js";
import { Icon } from "./icons";
import { Tabs } from "./Tabs";

export const installCommand =
  "npm install @argix/describe @argix/parse @argix/terminal @argix/runner valibot";
export const parserInstall = "npm i @argix/describe @argix/parse";
const options = ["Command", "Agent prompt"];

export function QuickStart() {
  const [active, setActive] = createSignal(0);
  const [copied, setCopied] = createSignal(false);
  const [manual, setManual] = createSignal("");
  let field!: HTMLInputElement;
  let reset: number;
  onCleanup(() => clearTimeout(reset));
  function select(index: number) {
    setActive(index);
    setManual("");
    setCopied(false);
  }
  async function copy() {
    const index = active();
    const text =
      index === 0
        ? parserInstall
        : `Build a TypeScript CLI for this project using [Argix](${new URL("/SKILL.md", location.href)})`;
    try {
      await navigator.clipboard.writeText(text);
      if (index !== active()) return;
      clearTimeout(reset);
      setCopied(true);
      reset = window.setTimeout(() => setCopied(false), 2400);
    } catch {
      if (index !== active()) return;
      setManual(text);
      requestAnimationFrame(() => field.select());
    }
  }
  return (
    <section aria-label="Quick start" class="quick-start">
      <Tabs
        name="setup"
        label="Quick start"
        options={options}
        active={active()}
        select={select}
      />
      <div id="setup" role="tabpanel" aria-labelledby={`setup-tab-${active()}`}>
        {active() === 0 ? (
          <>
            <span class="number" aria-hidden="true">
              $
            </span>
            <code>{parserInstall}</code>
          </>
        ) : (
          <span>
            Build a TypeScript CLI for this project using{" "}
            <a href="/SKILL.md" download="SKILL.md" title="Download SKILL.md">
              Argix
            </a>
          </span>
        )}
        <button
          type="button"
          class="icon"
          aria-label={
            active() === 0 ? "Copy install command" : "Copy agent prompt"
          }
          onClick={copy}
        >
          <Icon name={copied() ? "apply" : "copy"} />
        </button>
        <span class="sr-only" role="status">
          {copied() && `${options[active()]} copied`}
        </span>
      </div>
      <label hidden={!manual()}>
        Copy manually
        <input
          readonly
          ref={(el) => {
            field = el;
          }}
          value={manual()}
          onBlur={() => setManual("")}
          onFocus={(e) => e.currentTarget.select()}
        />
      </label>
      <noscript>
        <a href="/SKILL.md" download="SKILL.md">
          Download SKILL.md
        </a>
      </noscript>
    </section>
  );
}
