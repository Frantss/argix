# Argix

Argix provides two TypeScript ESM libraries: `@argix/describe` declares a CLI and `@argix/parse` interprets its arguments. Applications own command execution and effects. See the [project plan](PLAN.md) for scope and sequencing.

## Example

Build the workspace before running these examples. Both packages are available locally and unpublished.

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

Commands resolve to their canonical space-separated path in `data.command`. For example, `inspect coupling` returns the leaf values alongside inherited options. Put command-specific options after the command name. An implicit default command accepts its own options directly. Lazy commands load only on selection.

Unknown option tokens are ignored. Use `--` to end option parsing. A `rest()` member captures all remaining tokens verbatim; otherwise they count as positional arguments. `parse()` throws `UsageError` for invalid input. `safeParse()` returns a discriminated result with `success` and either `data` and `sources` or `error`. Both paths expose `warnings`.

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
