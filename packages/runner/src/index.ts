import {
  type AnyCommand,
  type CommandInfo,
  DefinitionError,
  type InferOutput,
  type Issue,
  inspect,
} from "@argix/describe";
import {
  type ParseOptions,
  type ParseResult,
  parseRequest,
  UsageError,
} from "@argix/parse";
import type { InteractionResult, Terminal, Text, Theme } from "@argix/terminal";
import { commandForHelp, diagnostic, help, version } from "./help.js";

export { diagnostic, help, version };

export interface Context<T> extends Pick<
  ParseResult<T>,
  "warnings" | "sources"
> {
  readonly terminal: Terminal;
  readonly signal: AbortSignal;
}

export type Outcome = number | InteractionResult<unknown>;

export interface HelpContext {
  readonly path: readonly string[];
  readonly root: CommandInfo;
  readonly theme: Theme;
  readonly width: number;
}

export type HelpRenderer =
  | { readonly depth: number }
  | ((
      command: CommandInfo,
      context: HelpContext,
    ) => Text | string | Promise<Text | string>);

export interface RunOptions<C extends AnyCommand> extends ParseOptions {
  readonly cli: C;
  readonly terminal: Terminal;
  readonly help?: HelpRenderer;
  readonly argv?: readonly string[];
  readonly signal?: AbortSignal;
  readonly execute: (
    data: InferOutput<C>,
    context: Context<InferOutput<C>>,
  ) => void | Outcome | Promise<Outcome | undefined> | Promise<void>;
}

function report(term: Terminal, issues: readonly Issue[]) {
  for (const issue of issues) {
    const message = diagnostic(issue, term.theme);
    if (issue.severity === "warning") term.warn(message);
    else term.error(message);
  }
}

function status(outcome: Outcome | undefined, term: Terminal) {
  if (typeof outcome === "number") {
    if (!Number.isInteger(outcome) || outcome < 0 || outcome > 255)
      throw new RangeError("Exit codes must be integers between 0 and 255");
    return outcome;
  }
  if (!outcome || outcome.success || outcome.reason === "cancelled") return 0;
  if (outcome.reason === "interrupted") return 130;
  term.error("This command requires an interactive terminal.");
  return 1;
}

export async function run<C extends AnyCommand>(
  options: RunOptions<C>,
): Promise<number> {
  const {
    cli,
    terminal,
    execute,
    argv = terminal.runtime.argv,
    env = terminal.runtime.env,
    config,
  } = options;
  const code = await terminal.session(async (term) => {
    const { signal } = term;
    if (signal.aborted) return 130;
    try {
      const request = await parseRequest(cli, argv, { env, config });
      if (signal.aborted) return 130;
      if (request.kind === "help") {
        const columns = term.runtime.stdout.columns || 80;
        const rendered =
          typeof options.help === "function"
            ? await options.help(await commandForHelp(cli, request.path), {
                path: request.path,
                root: inspect(cli),
                theme: term.theme,
                width: columns,
              })
            : await help(
                cli,
                request.path,
                term.theme,
                columns,
                typeof options.help === "object" ? options.help.depth : 1,
              );
        term.line(rendered);
        return 0;
      }
      if (request.kind === "version") {
        term.line(version(cli, request.version));
        return 0;
      }
      const { data, warnings, sources } = request;
      report(term, warnings);
      const outcome = await execute(data, {
        terminal: term,
        signal,
        warnings,
        sources,
      });
      term.clear();
      return signal.aborted ? 130 : status(outcome ?? undefined, term);
    } catch (error) {
      term.clear();
      if (signal.aborted) return 130;
      if (error instanceof UsageError) {
        report(term, error.warnings);
        report(term, error.issues);
        return 2;
      }
      if (error instanceof DefinitionError) report(term, error.issues);
      else term.error(error instanceof Error ? error.message : String(error));
      return 1;
    }
  }, options.signal);
  terminal.runtime.setExitCode(code);
  return code;
}
