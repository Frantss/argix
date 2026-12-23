---

name: argix
description: Build or extend TypeScript command-line tools with Argix. Use for command declarations, typed arguments, validation, generated help, terminal output and CLI tests.
---

# Build a CLI with Argix

Inspect the repository's package manager, runtime, scripts, and existing CLI entry points. Identify the operation the user wants to expose. If the task is unclear, ask which command they want and what its output should be before editing files.

## Install

Use the project's package manager. For a full CLI with Valibot:

```sh
npm install @argix/describe @argix/parse @argix/terminal @argix/runner valibot
```

For parsing alone, use `@argix/describe` and `@argix/parse`. Reuse the project's Standard Schema validator when available. Argix packages are ESM.

## Implement

Declare inputs with `command`, `argument`, `option`, `flag` and `count` from `@argix/describe`. Describe commands with `meta`. Use schemas to validate and convert strings. Use `parser({ unknownOptions: "reject" })` to catch misspelled options.

Keep the application logic separate from the terminal adapter. Adapt this example to the requested operation:

```ts
import { command, flag, meta, parser } from "@argix/describe";
import { run } from "@argix/runner";
import type { Terminal } from "@argix/terminal";

const cli = command({
  ...meta({ name: "app", description: "Report application status" }),
  ...parser({ unknownOptions: "reject" }),
  json: flag({ alias: "j", description: "Print JSON" }),
});

export function main(term: Terminal) {
  return run({
    cli,
    terminal: term,
    execute({ json }) {
      term.line(json ? JSON.stringify({ status: "ok" }) : "ok");
      return 0;
    },
  });
}
```

In a Node entry point, import `terminal` from `@argix/terminal/node` and set `process.exitCode = await main(terminal())`. Use the matching `/bun` or `/deno` adapter for other runtimes. For embedded parsing, call `await safeParse(cli, argv)` from `@argix/parse` with the arguments after the executable name, and branch on `result.success`.

## Verify

Use `terminal({ argv: ["--json"] })` from `@argix/terminal/memory` in tests. Assert the returned exit code, `term.stdout.text` and `term.stderr.text`. Check valid input, `--help`, and a rejected option (exit 2). Keep machine-readable output on stdout and diagnostics on stderr.

Run the project's type checks and tests. Show the user the exact command to run and its expected output. Consult the installed package types and https://github.com/Frantss/argix for additional APIs.
