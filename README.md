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

## Documentation and playground

After installing dependencies, run `pnpm run docs:dev` and open [Argix](http://localhost:3077/). Use the header to open the documentation, cookbook or playground. The six lessons are linked from their corresponding documentation topics. Press / to search the documentation.

Try [the release manager](http://localhost:3077/play/). Run `rel notes` to choose a tag, `rel bump --pre alpha` to compute the next version or `rel check` to diagnose the sample commits. Edit the history and rerun a command to see how the output changes. The cookbook runs the TypeScript programs in `site/programs/`; its source buttons copy standalone versions.

Open [the flag reference](http://localhost:3077/docs/describe/flag/) and choose Run example to try `greet --shout`. Enter `greet` to compare the output. Escape returns to the topic. Switch examples with ← and → or select a command name above the code. Each has its own URL and draft. Edit the base examples in `site/examples.ts`, additional commands in `site/recipes.ts` and topic groups in `site/docs.ts`.

The site uses TanStack Start, Solid 2 and Tailwind CSS. Run `pnpm run docs:build` to prerender the site or `pnpm run check:types` to build and type-check the site and all four packages. Serve `site/dist/client/` at the web root with directory indexes enabled.

[Examples](examples)
