# Argix

Argix is a planned TypeScript ESM CLI toolkit. The project is starting with a CLI description library, followed by a parser and terminal helpers. Applications own command execution and effects. See the [project plan](PLAN.md) for scope, sequencing and open decisions.

## Development

Bun is used for workspace development. The intended workspace commands are:

```sh
bun install
bun run lint
bun run format
bun run build
```

The workspace scripts are part of the planned setup; this repository does not yet provide an installable Argix package.

## API sketch

This shows the approved declaration shape, not runnable code from a published package:

```ts
const cli = command({
  ...meta({ name: "aegeus" }),
  quiet: flag({ alias: "q" }),
});

const description = inspect(cli);
```

The parser will consume declarations such as these. Applications remain responsible for what their commands do.
