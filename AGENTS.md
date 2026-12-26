# Agents

Follow the [shared instructions of frantss/oss](https://source.tanstack.com/@frantss/oss/blob/main/AGENTS.md) first. In a monorepo checkout they are at `../AGENTS.md`, with the standards in `../standards/`.

## This repository

- pnpm is the package manager. vite-plus (`vp`) drives the toolchain: `vp fmt` formats, `vp lint` lints (type-aware), `vp test` runs the tests with vitest on Node, and `vp pack` bundles describe and parse. runner and terminal build with `tsc`. Nothing needs Bun to develop or test.
- `pnpm run verify` is the full gate. `pnpm run check` runs the static checks only (`check:format`, `check:rules`, `check:types`); `pnpm run fix:all` applies the lint fixes and the formatting. The script names follow the shared tooling standard.
- `test:consumer` and `test:packed` check the built packages as a consumer sees them. Use the Node version in `.node-version` with npm. The workspace supplies the Deno CLI for `check:jsr` and tsrs for standalone type checks. The `bench:*` scripts run on Node.
- [PLAN.md](PLAN.md) holds the current package boundaries: describe first, then parse, then terminal (prompts included).
- The libraries are runtime-agnostic. They describe a command-line interface and interpret its input; the application owns execution and effects.
- Prefer breaking changes to compatibility adapters: migrate the consumers and tests directly.
- Do not publish to npm unless asked.
