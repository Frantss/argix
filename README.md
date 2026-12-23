# Argix

Argix is a TypeScript ESM CLI toolkit. The workspace currently contains `@argix/description`, which declares and inspects CLI structure. The parser consumes declarations; applications own command execution and effects. See the [project plan](PLAN.md) for scope and sequencing.

## Example

After building the workspace, `@argix/description` is available from the workspace. It is not published yet.

```ts
import { command, flag, inspect, meta } from "@argix/description";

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

## Workspace development

Bun manages workspace dependencies and scripts:

```sh
bun install --frozen-lockfile
bun run lint
bun run format
bun run typecheck
bun run test
bun run build
```
