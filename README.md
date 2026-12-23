# Argix

A minimal, type-safe CLI toolkit for TypeScript.

Four composable packages. Use what you need, or bring them together to build a complete CLI.

Works with Node.js, Bun and Deno. Supports any [Standard Schema](https://standardschema.dev/) validator.

```sh
npm install @argix/describe @argix/parse @argix/terminal @argix/runner
```

Save this as `forge.ts`. The simulated build runs for three seconds. Press Ctrl+C to cancel.

```ts
import { setTimeout as delay } from "node:timers/promises";
import { command, flag, meta, version } from "@argix/describe";
import { run } from "@argix/runner";
import { terminal } from "@argix/terminal/bun";

const cli = command({
  ...meta({ name: "forge" }),
  ...version("1.0.0"),

  build: command({
    release: flag({ alias: "r" }),
  }),
  clean: command({}),
});

await run({
  cli,
  terminal: terminal(),
  async execute(data, { terminal, signal }) {
    switch (data.command) {
      case "build":
        await terminal.task(
          data.release ? "Building for release" : "Building for development",
          () => delay(3000, undefined, { signal }),
          { success: "Build complete" },
        );
        break;
      case "clean":
        terminal.line("Cleaning…");
        break;
    }
  },
});
```

```sh
bun forge.ts build --release
bun forge.ts clean
bun forge.ts --help
bun forge.ts --version
```

## Packages

| Package                              | Purpose                                        | Argix dependencies |
| ------------------------------------ | ---------------------------------------------- | ------------------ |
| [@argix/describe](packages/describe) | Describe commands and their inputs.            | None               |
| [@argix/parse](packages/parse)       | Parse and validate arguments.                  | `describe`         |
| [@argix/terminal](packages/terminal) | Style output, show prompts and track progress. | None               |
| [@argix/runner](packages/runner)     | Coordinate execution, help and diagnostics.    | All three          |

Already have a CLI? Use `terminal` for interactive prompts. Need typed arguments? Combine `describe` and `parse`. Building from scratch? `runner` brings everything together.

[Examples](examples)
