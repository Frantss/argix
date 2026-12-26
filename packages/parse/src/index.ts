import {
  type AnyCommand,
  type Deprecated,
  type InferOutput,
  type Issue,
  inspect,
} from "@argix/describe";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { type BindResult, bind } from "./bind.js";
import {
  type ParseOptions,
  type ResolvedValues,
  resolveValuesArray,
  type Source,
} from "./values.js";

export type { ParseOptions, Source } from "./values.js";

type Keys<T> = T extends unknown ? keyof T : never;
export interface ParseResult<T> {
  readonly data: T;
  readonly warnings: readonly Issue[];
  readonly sources: Readonly<Partial<Record<Keys<T>, Source>>>;
}

export type Request<T> =
  | { readonly kind: "help"; readonly path: readonly string[] }
  | { readonly kind: "version"; readonly version: string }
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

const EMPTY_OPTIONS: ParseOptions = {};
const EMPTY_WARNINGS: readonly Issue[] = [];

function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as { then?: unknown }).then === "function"
  );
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

function finishResolve<C extends AnyCommand>(
  bound: BindResult,
  values: ResolvedValues,
  warnings: Issue[] | undefined,
): ParseResult<InferOutput<C>> | Promise<ParseResult<InferOutput<C>>> {
  const { compiled } = bound;
  const path = compiled.path;
  if (compiled.hasDeprecated) {
    const members = compiled.members;
    for (let i = 0; i < members.length; i++) {
      const member = members[i];
      if (
        member !== undefined &&
        member.deprecated !== undefined &&
        values.sources[member.key] !== "absent"
      ) {
        warnings ??= [];
        deprecated(warnings, member.deprecated, [...path, member.key]);
      }
    }
  }
  const finalWarnings = warnings ?? EMPTY_WARNINGS;
  if (values.issues.length > 0) {
    throw new UsageError(values.issues, finalWarnings);
  }
  const validators = compiled.validators;
  if (validators.length > 0) {
    for (let i = 0; i < validators.length; i++) {
      const entry = validators[i];
      if (entry === undefined) continue;
      const { depth, fn } = entry;
      const local =
        depth < path.length
          ? { ...values.data, command: path.slice(depth).join(" ") }
          : { ...values.data };
      let checkResult: unknown;
      try {
        checkResult = fn(local);
      } catch (err) {
        throw new UsageError(
          [
            {
              code: "validation",
              severity: "error",
              message: err instanceof Error ? err.message : String(err),
              path: path.slice(0, depth),
            },
          ],
          finalWarnings,
        );
      }
      if (isPromiseLike(checkResult)) {
        return finishValidatorsAsync<C>(
          checkResult,
          i,
          validators,
          path,
          compiled.pathStr,
          values,
          finalWarnings,
        );
      }
    }
  }
  if (compiled.pathStr.length > 0) values.data.command = compiled.pathStr;
  return {
    data: values.data as InferOutput<C>,
    sources: values.sources as ParseResult<InferOutput<C>>["sources"],
    warnings: finalWarnings,
  };
}

async function finishValidatorsAsync<C extends AnyCommand>(
  firstPromise: PromiseLike<unknown>,
  startIndex: number,
  validators: BindResult["compiled"]["validators"],
  path: readonly string[],
  pathStr: string,
  values: ResolvedValues,
  warnings: readonly Issue[],
): Promise<ParseResult<InferOutput<C>>> {
  try {
    await firstPromise;
  } catch (err) {
    throw new UsageError(
      [
        {
          code: "validation",
          severity: "error",
          message: err instanceof Error ? err.message : String(err),
          path: path.slice(0, validators[startIndex]?.depth),
        },
      ],
      warnings,
    );
  }
  for (let i = startIndex + 1; i < validators.length; i++) {
    const entry = validators[i];
    if (entry === undefined) continue;
    const { depth, fn } = entry;
    const local =
      depth < path.length
        ? { ...values.data, command: path.slice(depth).join(" ") }
        : { ...values.data };
    try {
      await fn(local);
    } catch (err) {
      throw new UsageError(
        [
          {
            code: "validation",
            severity: "error",
            message: err instanceof Error ? err.message : String(err),
            path: path.slice(0, depth),
          },
        ],
        warnings,
      );
    }
  }
  if (pathStr.length > 0) values.data.command = pathStr;
  return {
    data: values.data as InferOutput<C>,
    sources: values.sources as ParseResult<InferOutput<C>>["sources"],
    warnings,
  };
}

function resolveSyncOrAsync<C extends AnyCommand>(
  bound: BindResult,
  options: ParseOptions,
): ParseResult<InferOutput<C>> | Promise<ParseResult<InferOutput<C>>> {
  const { compiled, cliValues, issues } = bound;
  let warnings: Issue[] | undefined;
  if (compiled.hasDeprecated) {
    const scopes = compiled.scopes;
    const accPath: string[] = [];
    for (let i = 0; i < scopes.length; i++) {
      const scope = scopes[i];
      if (scope === undefined) continue;
      if (i > 0 && scope.name) accPath.push(scope.name);
      if (scope.deprecated !== undefined) {
        warnings ??= [];
        deprecated(
          warnings,
          scope.deprecated,
          accPath.length > 0 ? [...accPath] : [scope.name ?? "command"],
        );
      }
    }
  }
  if (issues.length > 0) {
    throw new UsageError(issues, warnings ?? EMPTY_WARNINGS);
  }
  const values = resolveValuesArray(compiled.members, cliValues, options);
  if (isPromiseLike<ResolvedValues>(values)) {
    return values.then((v) => finishResolve<C>(bound, v, warnings));
  }
  return finishResolve<C>(bound, values, warnings);
}

export function parse<C extends AnyCommand>(
  cli: C,
  argv: readonly string[],
  options: ParseOptions = EMPTY_OPTIONS,
): Promise<ParseResult<InferOutput<C>>> {
  try {
    const bound = bind(inspect(cli), argv);
    if (isPromiseLike<BindResult>(bound)) {
      return bound.then((b) => resolveSyncOrAsync<C>(b, options));
    }
    const res = resolveSyncOrAsync<C>(bound, options);
    return isPromiseLike<ParseResult<InferOutput<C>>>(res)
      ? Promise.resolve(res)
      : Promise.resolve(res);
  } catch (err) {
    return Promise.reject(err);
  }
}

function finishRequest<C extends AnyCommand>(
  bound: BindResult,
  options: ParseOptions,
): Request<InferOutput<C>> | Promise<Request<InferOutput<C>>> {
  if (bound.request === "version")
    return { kind: "version", version: bound.compiled.scope.version as string };
  if (bound.request === "help") {
    return {
      kind: "help",
      path: bound.compiled.path,
    };
  }
  const result = resolveSyncOrAsync<C>(bound, options);
  if (isPromiseLike<ParseResult<InferOutput<C>>>(result)) {
    return result.then((r) => ({ kind: "data", ...r }));
  }
  return { kind: "data", ...result };
}

export function parseRequest<C extends AnyCommand>(
  cli: C,
  argv: readonly string[],
  options: ParseOptions = EMPTY_OPTIONS,
): Promise<Request<InferOutput<C>>> {
  try {
    const root = inspect(cli);
    const bound = bind(root, argv, true);
    if (isPromiseLike<BindResult>(bound)) {
      return bound.then((b) => finishRequest<C>(b, options));
    }
    const res = finishRequest<C>(bound, options);
    return Promise.resolve(res);
  } catch (err) {
    return Promise.reject(err);
  }
}

export async function safeParse<C extends AnyCommand>(
  cli: C,
  argv: readonly string[],
  options: ParseOptions = EMPTY_OPTIONS,
): Promise<SafeParseResult<InferOutput<C>>> {
  try {
    return { success: true, ...(await parse(cli, argv, options)) };
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    return { success: false, error, warnings: error.warnings };
  }
}

export type CommandSchema<T> = StandardSchemaV1<readonly string[], T>;

export function schema<C extends AnyCommand>(
  cli: C,
  options: ParseOptions = EMPTY_OPTIONS,
): CommandSchema<InferOutput<C>> {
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
