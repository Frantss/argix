import { safeParse } from "@argix/parse";
import { help, run } from "@argix/runner";
import { box, render, table } from "@argix/terminal";
import { terminal } from "@argix/terminal/memory";
import { Link } from "@tanstack/solid-router";
import { createSignal } from "solid-js";
import { sections } from "../guides";
import { cli } from "./command";
import source from "./command.ts?raw";
import { Icon, Logo } from "./icons";
import { installCommand, parserInstall } from "./QuickStart";

export function Intro() {
  return (
    <div class="hero">
      <h1>
        <span class="sr-only">Argix: </span>
        <Logo />
        Build CLIs in TypeScript.
      </h1>
      <pre class="example">
        <code>
          <span>import</span>
          {" { command, flag } "}
          <span>from</span>
          {' "@argix/describe";\n'}
          <span>import</span>
          {" { parse } "}
          <span>from</span>
          {' "@argix/parse";\n\n'}
          <span>const</span>
          {" cli = "}
          <b>command</b>
          {"({ watch: "}
          <b>flag</b>
          {"() });\n"}
          <span>const</span>
          {" { data } = "}
          <span>await</span> <b>parse</b>
          {"(cli, "}
          <span class="whitespace-nowrap text-inherit">{'["--watch"]);'}</span>
        </code>
      </pre>
    </div>
  );
}
function Copy(props: { value: string; includeCli?: boolean }) {
  const [message, set] = createSignal("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        props.includeCli ? `${declaration}\n\n${props.value}` : props.value,
      );
      set("Copied");
    } catch {
      set("Select the text to copy it");
    }
  }
  return (
    <div class="source">
      <pre>{props.value}</pre>
      <button
        type="button"
        class="icon"
        aria-label={props.includeCli ? "Copy with command declaration" : "Copy"}
        title={props.includeCli ? "Copy with command declaration" : "Copy"}
        onClick={copy}
      >
        <Icon name="copy" />
      </button>
      <span role="status" class="feedback">
        {message()}
      </span>
    </div>
  );
}
const declaration = source.trim().replace("export const", "const");
const requests = {
  Parse: ["-f", "json"],
  Default: [],
  Help: ["--help"],
  Error: ["--format", "xml"],
};
function Declaration() {
  const [tab, setTab] = createSignal<keyof typeof requests>("Parse");
  const [result, setResult] = createSignal(
    '$ app -f json\n{ "format": "json" }',
  );
  async function choose(name: keyof typeof requests) {
    setTab(name);
    const argv = requests[name];
    const prompt = ["$ app", ...argv].join(" ");
    if (name === "Help") {
      const message = render(await help(cli));
      if (tab() === name) setResult(`${prompt}\n${message}`);
      return;
    }
    const parsed = await safeParse(cli, argv);
    if (tab() === name)
      setResult(
        `${prompt}\n${parsed.success ? JSON.stringify(parsed.data, null, 2) : parsed.error.message}`,
      );
  }
  return (
    <>
      <p>
        Give <code>--format</code> a short name, two allowed values and a
        default. Try each input to see what Argix returns from that declaration.
      </p>
      <div class="grid gap-x-8 lg:grid-cols-2">
        <Copy value={declaration} />
        <div class="min-w-0">
          <div class="actions">
            {(Object.keys(requests) as (keyof typeof requests)[]).map(
              (name) => (
                <button
                  type="button"
                  aria-pressed={name === tab() ? "true" : "false"}
                  onClick={() => choose(name)}
                >
                  {name}
                </button>
              ),
            )}
          </div>
          <pre class="source">
            {tab() === "Help"
              ? 'import { help } from "@argix/runner";\n\nawait help(cli);'
              : `import { safeParse } from "@argix/parse";\n\nawait safeParse(cli, ${JSON.stringify(requests[tab()])});`}
          </pre>
          <pre
            class={tab() === "Error" ? "error" : "result"}
            aria-live="polite"
          >
            {result()}
          </pre>
          <Link to="/$/" params={{ _splat: "docs/declare" }}>
            Declare a command →
          </Link>
        </div>
      </div>
    </>
  );
}
function Types() {
  const [withoutDefault, set] = createSignal(false);
  const [formats, change] = createSignal("text, json");
  const options = () => [
    ...new Set(
      formats()
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  const literals = () => options().map((s) => JSON.stringify(s));
  const hasDefault = () => !withoutDefault() && options().length > 0;
  return (
    <>
      <p>
        Argix infers the type of <code>format</code> from the Valibot schema.
        Edit the choices or remove the default to see when the value can be{" "}
        <code>undefined</code>.
      </p>
      <div class="actions">
        <label>
          Formats{" "}
          <input
            class="format-list"
            aria-label="Allowed formats"
            value={formats()}
            onInput={(e) => change(e.currentTarget.value)}
          />
        </label>
        <button type="button" onClick={() => set(!withoutDefault())}>
          {withoutDefault() ? "Restore default" : "Remove default"}
        </button>
      </div>
      <pre class="source" aria-live="polite">
        {options().length
          ? `format: option(optional(picklist([${literals().join(", ")}])${hasDefault() ? `, ${literals()[0]}` : ""}))\n\ntype Input = {\n  format: ${literals().join(" | ")}${hasDefault() ? "" : " | undefined"};\n}`
          : "Enter at least one format."}
      </pre>
      <Link to="/$/" params={{ _splat: "docs/parse/safeParse" }}>
        Handle invalid input →
      </Link>
    </>
  );
}
const install = {
  "Parse only":
    'import { command, option } from "@argix/describe";\nimport { parse } from "@argix/parse";',
  "Full CLI":
    'import { command } from "@argix/describe";\nimport { run } from "@argix/runner";\nimport { terminal } from "@argix/terminal/node";',
  "Test harness":
    'import { run } from "@argix/runner";\nimport { terminal } from "@argix/terminal/memory";',
};
function Setup() {
  const [choice, setChoice] = createSignal<keyof typeof install>("Parse only");
  return (
    <>
      <p>Choose what you want to build, then install the packages from npm.</p>
      <div class="actions">
        {(Object.keys(install) as (keyof typeof install)[]).map((label) => (
          <button
            type="button"
            aria-pressed={label === choice() ? "true" : "false"}
            onClick={() => setChoice(label)}
          >
            {label}
          </button>
        ))}
      </div>
      <Copy
        value={
          choice() === "Parse only"
            ? `${parserInstall} valibot`
            : installCommand
        }
      />
      <Copy value={install[choice()]} />
      <p>
        {choice() === "Parse only"
          ? "The parser needs @argix/describe as a peer. Add a Standard Schema library such as Valibot to validate values."
          : "The runner needs describe, parse and terminal as peers. Choose /node, /bun or /deno for a process, or /memory for tests."}
      </p>
      <Link to="/$/" params={{ _splat: "docs/start" }}>
        Start a project →
      </Link>
    </>
  );
}
function Demo() {
  const [result, set] = createSignal("");
  async function preview(argv: string[]) {
    const term = terminal({ argv });
    let called = false;
    const code = await run({
      cli,
      terminal: term,
      execute({ format }) {
        called = true;
        term.line(format === "json" ? JSON.stringify({ status: "ok" }) : "ok");
        return 0;
      },
    });
    set(
      `$ app ${argv.join(" ")}\n${term.stdout.text}${term.stderr.text}execute() ${called ? "called" : "skipped"} · exit ${code}`,
    );
  }
  return (
    <>
      <p>
        Argix handles help and validation before calling <code>execute()</code>.
        Your handler decides what to print. Try an invalid format to see where
        execution stops.
      </p>
      <Copy
        includeCli
        value={`import { run } from "@argix/runner";
import { terminal } from "@argix/terminal/node";

const term = terminal();
process.exitCode = await run({
  cli,
  terminal: term,
  execute({ format }) {
    term.line(format === "json" ? JSON.stringify({ status: "ok" }) : "ok");
    return 0;
  },
});`}
      />
      <div class="actions">
        {["--format text", "-f json", "--format xml", "--help"].map((args) => (
          <button type="button" onClick={() => preview(args.split(" "))}>
            app {args}
          </button>
        ))}
      </div>
      <pre role="status" class="result">
        {result()}
      </pre>
      <Link to="/$/" params={{ _splat: "docs/runner/run" }}>
        Explore run() →
      </Link>
    </>
  );
}
function Output() {
  const [boxed, setBoxed] = createSignal(true);
  const rows = [
    ["Option", "--format"],
    ["Alias", "-f"],
    ["Default", "text"],
  ];
  return (
    <>
      <p>
        Build terminal output from smaller pieces. <code>table()</code> aligns
        the columns, <code>box()</code> adds a border and <code>render()</code>{" "}
        returns a string.
      </p>
      <div class="actions">
        <button
          type="button"
          aria-pressed={boxed() ? "true" : "false"}
          onClick={() => setBoxed(!boxed())}
        >
          {boxed() ? "Remove border" : "Add border"}
        </button>
      </div>
      <div class="grid gap-x-8 lg:grid-cols-2">
        <Copy
          value={`import { box, render, table } from "@argix/terminal";

const rows = [
  ["Option", "--format"],
  ["Alias", "-f"],
  ["Default", "text"],
];
console.log(render(${boxed() ? "box(table(rows))" : "table(rows)"}));`}
        />
        <pre class="result" aria-live="polite">
          {render(boxed() ? box(table(rows)) : table(rows))}
        </pre>
      </div>
      <Link to="/$/" params={{ _splat: "docs/terminal/select" }}>
        Try an interactive prompt →
      </Link>
    </>
  );
}
function Testing() {
  const [result, set] = createSignal("");
  const [value, change] = createSignal("xml");
  async function check() {
    const term = terminal({ argv: ["--format", value()] });
    const code = await run({ cli, terminal: term, execute: () => 0 });
    const pass = code === 2 && term.stderr.text.includes("format");
    set(
      `${pass ? "PASS" : "FAIL"} · expected exit 2, received ${code}\nstderr: ${term.stderr.text || "(empty)"}`,
    );
  }
  return (
    <>
      <p>
        Pass arguments to an in-memory terminal and check the exit code and
        error message. Run the test with <code>xml</code>, then switch to{" "}
        <code>json</code> to see why the same assertion fails.
      </p>
      <Copy
        includeCli
        value={`import assert from "node:assert/strict";
import { run } from "@argix/runner";
import { terminal } from "@argix/terminal/memory";

const term = terminal({ argv: ["--format", "${value()}"] });
const code = await run({ cli, terminal: term, execute: () => 0 });

assert.equal(code, 2);
assert.match(term.stderr.text, /format/);`}
      />
      <div class="actions">
        {["xml", "json"].map((format) => (
          <button
            type="button"
            aria-pressed={value() === format ? "true" : "false"}
            onClick={() => {
              change(format);
              set("");
            }}
          >
            --format {format}
          </button>
        ))}
        <button type="button" onClick={check}>
          Run test
        </button>
      </div>
      <pre class="result" role="status">
        {result()}
      </pre>
      <Link to="/$/" params={{ _splat: "cookbook" }}>
        See complete CLI examples →
      </Link>
    </>
  );
}
const components = {
  intro: Declaration,
  types: Types,
  demo: Demo,
  install: Setup,
  output: Output,
  testing: Testing,
};
export function Learn(props: { page: string }) {
  return (
    <div class="learn">
      {(Object.keys(sections) as (keyof typeof sections)[]).map(
        (key, index) => {
          const Body = components[key];
          return (
            props.page === key && (
              <section id={key}>
                <h2>
                  <Link to="/$/" params={{ _splat: key }}>
                    <span class="number">0{index + 1}</span>
                    {sections[key]}
                  </Link>
                </h2>
                <Body />
              </section>
            )
          );
        },
      )}
    </div>
  );
}
