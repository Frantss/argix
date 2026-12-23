# Argix project plan

Argix is a Bun workspace for development (dependencies, linting, formatting and builds) that publishes runtime-agnostic TypeScript ESM libraries. Applications own execution, process management, prompts and other effects. The libraries should be independently useful; each phase can ship without requiring later phases.

## Sequence

1. **Contracts and boundaries**
   - Establish package/export conventions, supported TypeScript and ESM targets, and the cross-package type contract.
   - Keep the first package independent of parser and terminal packages. Confirm that runtime dependencies are not required.
   - Record design decisions and compatibility expectations before implementation.

2. **Description — first package**
   - Define a stable, normalized, read-only description of CLI declarations, suitable for inspection and downstream rendering.
   - Cover nested commands, arguments, options, flags and counters; aliases, metadata, hidden/deprecated members, groups, examples, and lazy command metadata/loading.
   - Separate exportable description from runtime-only schema callbacks, symbol-keyed extension values, and lazy loaders. Specify which information is preserved, omitted, or represented by explicit metadata; do not serialize executable values or imply that arbitrary schemas can be inferred.
   - Assess the portability and trade-offs of the [OpenCLI proposal](https://opencli.org/), the [Usage spec](https://usage.jdx.dev/spec/) and [argv grammar](https://usage.jdx.dev/spec/argv), and an independent projection with adapters. Decide whether to adopt, adapt, or defer each. Base conclusions on documented examples and a small representative fixture, not assumed feature support.
   - Use the existing Aegeus CLI as a focused fixture: describe the default `analyze` command and nested `inspect coupling <repo-relative-file> [repo]`, including representative options such as repeatable `--include`, `--no-cache`, and `--ref`. Verify that descriptions preserve names, positional order, aliases/metadata where declared, and command nesting without requiring command execution.

3. **Parser — next**
   - Implement the agreed command/argument/option/flag/count declarations and parsing contract, with Standard Schema-compatible value validation and inferred outputs.
   - Keep parsing separate from I/O, process exit, execution and terminal rendering. Expose a documented adapter boundary for Standard Schema; do not make the description package depend on parser execution.
   - Use conformance cases for tokenization, nested commands, defaults, validation, errors and the agreed edge cases.

4. **Terminal — later**
   - Build help and diagnostics as consumers of the description and parser results. Keep terminal I/O out of the description and parser packages.
   - Add prompts as a separate capability after help and diagnostics; applications retain control of prompting and validation flow.

5. **Integration and release readiness**
   - Migrate the Aegeus argument definitions to Argix before the first release and compare behavior against the existing CLI and tests.
   - Add shell completion and broader interoperability only after the description contract is stable. Treat these as follow-on work, not prerequisites for the initial libraries.

## Verification gates

- **Contracts:** package boundaries, public types, export format and compatibility decisions are written down; type-level examples compile.
- **Description:** fixtures round-trip through the normalized projection; lazy metadata can be inspected without loading definitions; runtime-only values are not accidentally exported; interoperability assessment is documented with evidence and explicit limitations.
- **Parser:** unit and conformance tests cover the agreed contract; type tests check inferred command outputs; tests run without a real process or terminal.
- **Terminal:** snapshot or golden tests cover help and diagnostics, including nested and lazy commands; prompt behavior is tested independently.
- **Aegeus integration:** existing behavior and tests pass after migration, with differences either resolved or explicitly accepted before release.
- **Release:** workspace lint, format check, typecheck, tests and package builds pass; published exports work in a clean consumer fixture without Bun runtime assumptions.

## Open decisions

- Which external description format, if any, should be the canonical projection, and which formats need adapters?
- What is the exact stable serialization boundary for third-party symbol-keyed metadata, callbacks and lazy loaders?
- Which parser edge cases and error representation are required for the first conformance suite?
- How should terminal output customization and prompt APIs be exposed without coupling the core packages to a runtime or UI?
- What completion and interoperability targets merit follow-up support?
