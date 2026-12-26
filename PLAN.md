# Argix project plan

Argix is a pnpm workspace for development (dependencies, linting, formatting and builds) that publishes runtime-agnostic TypeScript ESM libraries. Applications own execution, process management, prompts and other effects. The libraries should be independently useful; each phase can ship without requiring later phases.

## Sequence

1. **Contracts and boundaries**
   - Establish package/export conventions, supported TypeScript and ESM targets, and the cross-package type contract.
   - Keep the first package independent of parser and terminal packages. Confirm that runtime dependencies are not required.
   - Record design decisions and compatibility expectations before implementation.

2. **Description — first package**
   - Define a stable, normalized, read-only description of CLI declarations, suitable for inspection and downstream rendering.
   - Cover nested commands, arguments, options, flags and counters; aliases, metadata, hidden/deprecated members, groups, examples, and lazy command metadata/loading.
   - Separate exportable description from runtime-only schema callbacks, symbol-keyed extension values, and lazy loaders. Specify which information is preserved, omitted, or represented by explicit metadata; do not serialize executable values or imply that arbitrary schemas can be inferred.
   - Keep the portable description format open. Use the Aegeus fixture to map fields against the [OpenCLI proposal](https://opencli.org/), the [Usage spec](https://usage.jdx.dev/spec/) and [argv grammar](https://usage.jdx.dev/spec/argv); record mappings and divergences without selecting a canonical external format.
   - Use the existing Aegeus CLI as a focused fixture: describe the default `analyze` command and nested `inspect coupling <repo-relative-file> [repo]`, including representative options such as repeatable `--include`, `--no-cache`, and `--ref`. Verify that descriptions preserve names, positional order, aliases/metadata where declared, and command nesting without requiring command execution.

3. **Parser — `@argix/parse`**
   - The parser consumes declarations made with the description API. It interprets argv according to the parsing contract, with Standard Schema-compatible value validation and inferred outputs; it does not implement or execute application commands.
   - Keep parsing separate from I/O, process exit, execution and terminal rendering. Expose a documented adapter boundary for Standard Schema; do not make the description package depend on parser execution.
   - Share `@argix/describe` as a peer dependency. Verify that packed consumers can use `[validate]` and `schema(cli)` on Node.js and Bun.
   - Use conformance cases for tokenization, nested commands, defaults, validation, errors and the agreed edge cases.

4. **Terminal and runner**
   - Keep `@argix/terminal` independent of the parser. Provide formatting, prompts and progress. Include adapters for Node.js, Bun and in-memory tests. Keep the existing `/deno` export for compatibility.
   - Use the host terminal's font and background. One accent identifies the active choice, spacing separates help sections, and a connecting line marks explicit groups. Delay progress by 150 ms to keep short operations quiet. Collapse completed prompts to preserve the answers.
   - Let `@argix/runner` render help and diagnostics, call the application's typed handler and set a graceful exit status. Keep results on stdout and feedback on stderr.
   - Share request recognition through `parseRequest`. Treat requiredness and default annotations as presentation hints. Never run a schema to generate help.

5. **Integration and release readiness**
   - Use Aegeus as a consumer of the current Argix API. Pass raw argv to the runner, dispatch on inferred command paths and generate help from the command tree.
   - Add shell completion and broader interoperability only after the description contract is stable. Treat these as follow-on work, not prerequisites for the initial libraries.

## Verification gates

- **Contracts:** package boundaries, public types, export format and compatibility decisions are written down; type-level examples compile.
- **Description:** fixtures round-trip through the normalized projection; lazy metadata can be inspected without loading definitions; runtime-only values are not accidentally exported; interoperability assessment is documented with evidence and explicit limitations.
- **Parser:** unit and conformance tests cover the agreed contract; type tests check inferred command outputs; tests run without a real process or terminal.
- **Terminal:** snapshot or golden tests cover help and diagnostics, including nested and lazy commands; prompt behavior is tested independently.
- **Aegeus integration:** the CLI tests cover the current grammar and domain behavior directly. Remove compatibility adapters when the API changes.
- **Release:** workspace lint, format check, typecheck, tests and package builds pass; published exports work in a clean consumer fixture without Bun runtime assumptions.

## Portable description field mapping

The sources describe different layers. OpenCLI 0.1 is explicitly marked as a proposal and models command, argument and option objects as exportable data. Usage defines a KDL command-line grammar, parsing behavior and generated artifacts. Argix declarations are TypeScript values and can include runtime schemas and lazy loaders. The mapping below is a fixture-level assessment, not a compatibility claim.

| Aegeus fixture field                                            | OpenCLI                                                                                                                                        | Usage                                                                                                                                        | Argix consideration                                                                                                                                                           |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Root/default `analyze`; nested `inspect coupling <file> [repo]` | Command objects have nested `commands`; `arguments` carry names and arity. The cited schema does not define an implicit default-command field. | Nested `cmd` blocks and declaration-ordered `arg` nodes; selected command path is part of parse behavior.                                    | Export canonical names, nesting, positional order and default-command metadata explicitly.                                                                                    |
| Aliases                                                         | Commands have `aliases`; options have `aliases`.                                                                                               | Command aliases are declared with `alias`; long flag aliases are supported.                                                                  | Preserve aliases as canonical metadata, while checking exact scope and spelling rules in adapters.                                                                            |
| Repeatable `--include <path>`                                   | Option `arguments` and argument `arity` can describe cardinality, but that is not the same declaration shape as repeated occurrences.          | Distinguishes a repeated flag (`var`) from one variadic flag occurrence; `--include a --include b` and `--include a b` can therefore differ. | Keep occurrence repetition and values-per-occurrence distinct. A lossy adapter must report the mismatch.                                                                      |
| Unknown option tokens                                           | The cited OpenCLI object fields do not specify unknown-token parsing policy.                                                                   | `unknown_flags` has lenient and error modes; lenient handling can leave an unknown flag-like word available as an argument.                  | Treat unknown-token policy as parser behavior, not a portable description field unless an adapter can represent it without changing semantics.                                |
| Schema transforms and validation                                | `acceptedValues`, `required`, and arity describe constraints; they do not encode arbitrary executable validation or transforms.                | The argv grammar binds values as strings; its docs put interpretation and conversion in the caller or post-binding layer.                    | Preserve runtime Standard Schema callbacks only in live declarations. Export plain metadata when explicitly supplied; do not claim a serialized schema reproduces transforms. |
| `--no-cache`, values and defaults                               | Boolean and option fields can describe names and arguments; parser tokenization semantics are outside the object shape.                        | Flag forms and value binding are grammar-defined, with defaults/configuration handled in subsequent resolution.                              | Test negation and default representation separately from a field-name mapping.                                                                                                |

Evidence checked: OpenCLI specification page (version 0.1, marked proposal, `Command Object`, `Argument Object`, `Option Object` and `Arity Object` fields); Usage specification (`cmd`, `arg`, `flag`, aliases, global flags and config); Usage argv grammar (unknown flags, aliases, repeatable versus variadic flags, short-option binding, and string-valued bindings). See the linked source pages above. Recheck these sources and cite any changed behavior when the assessment is revisited.

## Open decisions

- Which external description format, if any, should be the canonical projection, and which formats need adapters?
- Which mapped fields can be represented losslessly for the Aegeus fixture, and which require an adapter warning or omission?
- What is the exact stable serialization boundary for third-party symbol-keyed metadata, callbacks and lazy loaders?
- What completion and interoperability targets merit follow-up support?
