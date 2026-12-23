# Argix

Argix is a TypeScript CLI toolkit with four ESM packages. `@argix/describe` declares a CLI, `@argix/parse` interprets argv, `@argix/terminal` handles presentation and prompts, and `@argix/runner` coordinates execution. Applications own command dispatch. See the [project plan](PLAN.md).

## Example

Build the workspace before running these examples. All four packages are available locally and unpublished.

```ts
import { command, flag, inspect, meta } from "@argix/describe";

const cli = command({
  ...meta({ name: "aegeus" }),
  quiet: flag({ alias: "q" }),
});

const description = inspect(cli);
if (
  description.name !== "aegeus" ||
  description.options[0]?.aliases[0] !== "q"
) {
  throw new Error("CLI description did not preserve its name and alias");
}
```

## Parse arguments

Install `@argix/describe` alongside `@argix/parse`. The parser uses it as a peer dependency so both packages share the same symbols.

`@argix/parse` accepts an explicit argument vector. Pass environment variables or configuration values as options when needed. For example, with Valibot:

```ts
import { command, count, option } from "@argix/describe";
import { parse } from "@argix/parse";
import * as v from "valibot";

const port = v.pipe(
  v.string(),
  v.toNumber(),
  v.integer(),
  v.minValue(1),
  v.maxValue(65535),
);
const cli = command({
  port: option(v.optional(port, "3000"), { alias: "p", env: "PORT" }),
  verbose: count({ alias: "v" }),
});

const { data, sources, warnings } = await parse(cli, ["-vvp8080"], {
  env: { PORT: "9000" },
});
```

Here `data` is `{ port: 8080, verbose: 2 }` and both sources are `"cli"`. Values are selected in order: CLI, injected environment, injected configuration by member key, then the schema or switch default. A default has source `"absent"`. Invalid input fails at the selected source.

Commands resolve to their canonical space-separated path in `data.command`. For example, `inspect coupling` returns the leaf values alongside inherited options. By default, put command-specific options after the command name. An implicit default command accepts its own options directly. Lazy commands load only on selection.

By default, Argix ignores unknown option tokens. Use `--` to end option parsing. A `rest()` member captures all remaining tokens verbatim; otherwise they count as positional arguments. `parse()` throws `UsageError` for invalid input. `safeParse()` returns a discriminated result with `success` and either `data` and `sources` or `error`. Both paths expose `warnings`.

### Option policies

Use `parser()` from `@argix/describe` to change how a command reads options. These settings are independent.

```ts
const cli = command({
  ...parser({
    unknownOptions: "reject",
    optionPlacement: "anywhere",
    optionValues: "next",
  }),
  serve: command({ port: option(port) }),
});
```

- `unknownOptions` defaults to `"ignore"`. Use `"reject"` to report typos and options outside the selected command.
- `optionPlacement` defaults to `"scoped"`. With `"anywhere"`, `--port 8080 serve` selects `serve` and binds its port. Argix can look ahead through eagerly declared commands. Use a lazy command's name before its local options so the parser can load its definition.
- `optionValues` defaults to `"safe"`. With `"next"`, a value-taking option consumes the next token even when it looks like a switch. For example, `--ref -odd` sets `ref` to `-odd`. In either mode, `--ref=-odd` makes the value explicit.

## Cross-field validation

Import the `validate` symbol from `@argix/describe` to check values together. The symbol lets you use `validate` as an ordinary option name as well.

```ts
import { command, flag, option, validate } from "@argix/describe";
import * as v from "valibot";

const cli = command({
  database: option(v.optional(v.string())),
  noCache: flag(),
  [validate]({ database, noCache }) {
    if (database !== undefined && noCache) {
      throw new Error("--database conflicts with --no-cache");
    }
  },
});
```

After all value schemas succeed, the parser runs the selected commands' checks from root to leaf. A parent sees the command path relative to itself. Checks can be asynchronous. Throwing an error produces a validation issue at that command's path.

## Standard Schema

`schema(cli, options?)` from `@argix/parse` adapts a description to [Standard Schema V1](https://standardschema.dev/). Its input is a string array. On success it returns the typed command data. Use `parse` or `safeParse` when you also need warnings or input sources.

## Run a CLI

```ts
import { command, flag, meta, version } from "@argix/describe";
import { run } from "@argix/runner";
import { bold, text } from "@argix/terminal";
import { terminal } from "@argix/terminal/bun";

await run({
  cli: command({
    ...meta({ name: "greet" }),
    ...version("1.0.0"),
    quiet: flag({ alias: "q", description: "Skip the greeting" }),
  }),
  terminal: terminal(),
  execute(data, { terminal }) {
    if (!data.quiet) terminal.line(text`Hello, ${bold("world")}!`);
  },
});
```

The runner uses all three other packages as peers. Choose `@argix/terminal/node`, `/bun`, `/deno` or `/memory` explicitly. The process adapters share Node-compatible streams. Deno 2 uses `Deno.args` and reads the environment only with full environment permission. Pass `terminal({ env })` to provide selected variables directly.

Try [the interactive example](examples/greet.ts) after building:

```sh
bun examples/greet.ts --help
bun examples/greet.ts --name Ana --json
bun examples/greet.ts
```

`run({ cli, terminal, execute, argv?, env?, config?, signal?, help? })` calls `execute` once after successful validation. The context includes `terminal`, `signal`, `sources` and `warnings`. The runner displays warnings automatically. Pass `signal` on to cancellable work. A supplied `argv` or `env` replaces the adapter default. The application loads configuration.

`run` returns a numeric status and sets the adapter's exit code after cleanup. It never calls `process.exit()`. Return an exit code, an interaction result or nothing. Success and Escape map to 0, execution errors and unavailable prompts to 1, invalid usage to 2 and interruption to 130.

### Help and version

`parseRequest` in `@argix/parse` returns `kind: "help" | "version" | "data"`. Help is enabled by default (`-h`, `--help`). Declare `...version("1.0.0")` to enable `-V` and `--version`. Ordinary `parse` and `safeParse` leave these switches to the application.

Import `help` and `version` from `@argix/describe` to change the built-ins:

```ts
const cli = command({
  ...meta({ name: "aegeus", defaultCommand: "analyze" }),
  ...help({ alias: ["h", "?"], description: "Show command usage" }),
  ...version("1.0.0", { alias: "v" }),
  analyze: command({}),
});
```

`help(false)` disables automatic help. `hidden: true` hides a built-in from listings. Explicitly declared switches take precedence. Commands inherit built-ins unless they override them. A version request includes the effective `version` string. Built-ins add no fields to parsed data.

Pass `help: { depth: 2 }` to `run` to list nested commands. For custom output, pass `help: (command, context) => ...`. The runner also exports the renderers `help(cli, path?)`, `version(cli)` and `diagnostic(issue)`. Await `help` to resolve a lazy command path.

Set `required`, `description` and `defaultDescription` on schema-backed declarations to document them. Standard Schema handles validation, transforms and defaults. Argix never calls a validator to produce help.

## Terminal output and interaction

`@argix/terminal` works independently. Compose styled text using `text(...)` or tagged templates, then call `term.write` or `term.line` for stdout. `render(value)` produces plain text and `render(value, { colors: true })` emits ANSI styles. Use `width`, `wrap`, `truncate`, `indent`, `table`, `list`, `box` and `divider` for formatting.

`info`, `success`, `warn`, `error`, prompts and progress use stderr. The adapter accepts stream overrides, `colors`, `unicode`, `motion` and a partial `theme` of style functions (`accent`, `muted`, `success`, `warning`, `error`). Try `terminal({ theme: { accent: magenta }, motion: false })`. Redirected streams default to plain text. CI and dumb terminals disable interactive prompts and animation.

```ts
import { terminal } from "@argix/terminal/memory";

const term = terminal({ keys: ["A", "n", "a", "\r", "y", "\r"] });
const result = await term.group(async (group) => {
  group.intro("Profile");
  const name = await group.input("Name");
  const save = await group.confirm("Save?");
  group.outro(save ? "Saved" : "Skipped");
  return { name, save };
});

if (result.success) term.line(result.data.name);
```

- Standalone `input`, `password`, `confirm`, `select` and `multiselect` resolve to `{ success: true, data }` or `{ success: false, reason }`. Reasons are `"cancelled"`, `"interrupted"` and `"unavailable"`. Inside `group`, prompts return values directly and cancellation stops the callback. Return the result to the runner to propagate its status.
- Pass a Standard Schema as `schema` on any prompt. `validateOn` defaults to `"adaptive"`: submit first, then recheck edits after a failure. `"submit"` and `"change"` are also available. With `multiline: true`, Enter creates a line and Ctrl+D submits.
- Choices use `options: [{ value, label, hint?, disabled?, selected? }]` or a provider `(query, signal) => Promise<...>`. Providers are searchable by default. Static choices support `searchable: true` or a predicate `(query, option) => boolean`. Arrow keys move, Space toggles a multiselect item, Enter submits and Escape cancels. `input` accepts string-valued suggestions and free text.
- `await term.task(label, operation, { success, duration })` returns the operation's result. Quick tasks stay quiet unless a summary is requested. For manual progress use `term.spinner(label)` with `update`, `success`, `error` or `stop`, or `term.progress(label, { total })` with `update`, `finish` or `stop`. Finish each live interaction before starting another.

## Workspace development

Bun manages workspace dependencies and scripts:

```sh
bun install --frozen-lockfile
bun run lint
bun run format
bun run typecheck
bun run test
bun run build
bun run test:consumer
```

With Node.js and Deno installed, `bun run test:packed` checks the published file layout and runs the same consumer on Bun, Node.js and Deno.
