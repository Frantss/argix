# Argix

Build type-safe command-line tools in TypeScript for Node.js and Bun. Argix accepts any [Standard Schema](https://standardschema.dev/) validator.

```sh
npm install @argix/describe @argix/parse @argix/terminal @argix/runner
```

Save this as `greet.ts`:

```ts
import { command, flag, meta } from "@argix/describe";
import { run } from "@argix/runner";
import { terminal } from "@argix/terminal/bun";

const cli = command({
  ...meta({ name: "greet" }),
  shout: flag({ alias: "s" }),
});

await run({
  cli,
  terminal: terminal(),
  execute({ shout }, { terminal }) {
    terminal.line(shout ? "HELLO!" : "Hello!");
  },
});
```

```sh
bun greet.ts --shout
bun greet.ts --help
```

For Node.js, import `terminal` from `@argix/terminal/node` and run `node greet.ts --shout` on Node.js 24 or later.

## Packages

| Package                              | Purpose                                        | Argix dependencies |
| ------------------------------------ | ---------------------------------------------- | ------------------ |
| [@argix/describe](packages/describe) | Describe commands and their inputs.            | None               |
| [@argix/parse](packages/parse)       | Parse and validate arguments.                  | `describe`         |
| [@argix/terminal](packages/terminal) | Style output, show prompts and track progress. | None               |
| [@argix/runner](packages/runner)     | Coordinate execution, help and diagnostics.    | All three          |

## Documentation

See the [interactive greeting example](examples/greet.ts). For local docs, run `pnpm install` and `pnpm run docs:dev`, then open the [playground](http://localhost:3077/play/).
