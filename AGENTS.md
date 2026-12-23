# Agents

Follow the [shared instructions of frantss/oss](https://source.tanstack.com/@frantss/oss/blob/main/AGENTS.md) first. In a monorepo checkout they are at `../AGENTS.md`, with the standards in `../standards/`.

## This repository

- Bun is the package manager, test runner and build tool. Biome formats and lints.
- `bun run verify` is the full gate. `bun run check` runs the static checks only. The script names follow the shared tooling standard.
- [PLAN.md](PLAN.md) holds the current package boundaries: describe first, then parse, then terminal (prompts included).
- The libraries are runtime-agnostic. They describe a command-line interface and interpret its input; the application owns execution and effects.
- Prefer breaking changes to compatibility adapters: migrate the consumers and tests directly.
- Do not publish to npm unless asked.
