import { createSignal, onCleanup } from "solid-js";
import { Icon } from "./icons";

export const installCommand =
  "npm install @argix/describe @argix/parse @argix/terminal @argix/runner valibot";
export const parserInstall = "npm install @argix/describe @argix/parse";

export function QuickStart() {
  const [copied, setCopied] = createSignal("");
  const [manual, setManual] = createSignal("");
  let field!: HTMLInputElement;
  let reset: number;
  onCleanup(() => clearTimeout(reset));
  async function copy(agent: boolean) {
    const text = agent
      ? `Build a TypeScript CLI for this project using [Argix](${new URL("/SKILL.md", location.href)})`
      : parserInstall;
    setManual("");
    try {
      await navigator.clipboard.writeText(text);
      clearTimeout(reset);
      setCopied(agent ? "Agent prompt" : "Install command");
      reset = window.setTimeout(() => setCopied(""), 2200);
    } catch {
      setManual(text);
      requestAnimationFrame(() => field.select());
    }
  }
  return (
    <section aria-label="Quick start" class="quick-start">
      <div class="install-line">
        <span class="number" aria-hidden="true">
          $
        </span>
        <code>{parserInstall}</code>
        <button
          class="icon"
          type="button"
          title="Copy install command"
          aria-label="Copy install command"
          onClick={() => copy(false)}
        >
          <Icon name={copied() === "Install command" ? "apply" : "copy"} />
        </button>
      </div>
      <div class="actions">
        <button type="button" onClick={() => copy(true)}>
          <Icon name={copied() === "Agent prompt" ? "apply" : "copy"} />
          Copy agent prompt
        </button>
        <a href="/SKILL.md" download="SKILL.md">
          Download SKILL.md
        </a>
      </div>
      <span role="status" class="sr-only">
        {copied() && `${copied()} copied`}
      </span>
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
    </section>
  );
}
