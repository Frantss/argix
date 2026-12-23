import {
  type AnyCommand,
  type Deprecated,
  type InferOutput,
  type Issue,
  inspect,
  validate,
} from "@argix/describe";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { bind } from "./bind.js";
import { type ParseOptions, resolveValues, type Source } from "./values.js";

export type { ParseOptions, Source } from "./values.js";

type Keys<T> = T extends unknown ? keyof T : never;
export interface ParseResult<T> {
  readonly data: T;
  readonly warnings: readonly Issue[];
  readonly sources: Readonly<Partial<Record<Keys<T>, Source>>>;
}

export type Request<T> =
  | { readonly kind: "help"; readonly path: readonly string[] }
  | { readonly kind: "version" }
  | ({ readonly kind: "data" } & ParseResult<T>);

export type SafeParseResult<T> =
  | ({ readonly success: true } & ParseResult<T>)
  | {
      readonly success: false;
      readonly error: UsageError;
      readonly warnings: readonly Issue[];
    };

export class UsageError extends Error {
  readonly issues: readonly Issue[];
  readonly warnings: readonly Issue[];
  constructor(issues: readonly Issue[], warnings: readonly Issue[] = []) {
    super(issues.map((issue) => issue.message).join("\n"));
    this.name = "UsageError";
    this.issues = issues;
    this.warnings = warnings;
  }
}

function deprecated(
  warnings: Issue[],
  info: Deprecated | undefined,
  path: string[],
) {
  if (!info) return;
  const replacement = info.replacement
    ? ` Use ${info.replacement} instead.`
    : "";
  warnings.push({
    code: "deprecated",
    severity: "warning",
    path,
    message: info.message ?? `${path.join(" ")} is deprecated.${replacement}`,
  });
}

export async function parse<C extends AnyCommand>(
  cli: C,
  argv: readonly string[],
  options: ParseOptions = {},
): Promise<ParseResult<InferOutput<C>>> {
  return resolve<C>(await bind(inspect(cli), argv), options);
}

async function resolve<C extends AnyCommand>(
  { scopes, inputs, issues }: Awaited<ReturnType<typeof bind>>,
  options: ParseOptions,
): Promise<ParseResult<InferOutput<C>>> {
  const warnings: Issue[] = [];
  const path: string[] = [];
  for (const scope of scopes) {
    if (scope !== scopes[0] && scope.name) path.push(scope.name);
    deprecated(
      warnings,
      scope.deprecated,
      path.length ? [...path] : [scope.name ?? "command"],
    );
  }
  if (issues.length) throw new UsageError(issues, warnings);
  const leaf = scopes[scopes.length - 1];
  const members = [
    ...scopes.flatMap((scope) => scope.options),
    ...leaf.arguments,
    ...(leaf.rest ? [leaf.rest] : []),
  ];
  const values = await resolveValues(members, inputs, options);
  for (const member of members) {
    if (values.sources[member.key] !== "absent")
      deprecated(warnings, member.deprecated, [...path, member.key]);
  }
  if (values.issues.length) throw new UsageError(values.issues, warnings);
  for (const [depth, scope] of scopes.entries()) {
    const check = scope.extensions[validate];
    if (typeof check !== "function") continue;
    const local =
      depth < path.length
        ? { ...values.data, command: path.slice(depth).join(" ") }
        : { ...values.data };
    try {
      await check(local);
    } catch (error) {
      throw new UsageError(
        [
          {
            code: "validation",
            severity: "error",
            message: error instanceof Error ? error.message : String(error),
            path: path.slice(0, depth),
          },
        ],
        warnings,
      );
    }
  }
  if (path.length) values.data.command = path.join(" ");
  return {
    data: values.data as InferOutput<C>,
    sources: values.sources as ParseResult<InferOutput<C>>["sources"],
    warnings,
  };
}

export async function parseRequest<C extends AnyCommand>(
  cli: C,
  argv: readonly string[],
  options: ParseOptions = {},
): Promise<Request<InferOutput<C>>> {
  const root = inspect(cli);
  const bound = await bind(root, argv, root.version !== undefined);
  if (bound.request === "version") return { kind: "version" };
  if (bound.request === "help")
    return {
      kind: "help",
      path: bound.scopes
        .slice(1)
        .flatMap((scope) => (scope.name ? [scope.name] : [])),
    };
  const result = await resolve<C>(bound, options);
  return { kind: "data", ...result };
}

export async function safeParse<C extends AnyCommand>(
  cli: C,
  argv: readonly string[],
  options: ParseOptions = {},
): Promise<SafeParseResult<InferOutput<C>>> {
  try {
    return { success: true, ...(await parse(cli, argv, options)) };
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    return { success: false, error, warnings: error.warnings };
  }
}

export function schema<C extends AnyCommand>(
  cli: C,
  options: ParseOptions = {},
): StandardSchemaV1<readonly string[], InferOutput<C>> {
  return {
    "~standard": {
      version: 1,
      vendor: "argix",
      async validate(value) {
        if (
          !Array.isArray(value) ||
          !Array.from(value).every((token) => typeof token === "string")
        ) {
          return {
            issues: [{ message: "Expected an array of command-line strings" }],
          };
        }
        const result = await safeParse(cli, value, options);
        return result.success
          ? { value: result.data }
          : { issues: result.error.issues };
      },
    },
  };
}
