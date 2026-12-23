import type {
  ArgumentInfo,
  Issue,
  OptionLikeInfo,
  RestInfo,
} from "@argix/describe";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { UNSET } from "./bind.js";

export type Source = "cli" | "env" | "config" | "absent";

export interface ParseOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly config?: Readonly<Record<string, unknown>>;
}

export type Binding = OptionLikeInfo | ArgumentInfo | RestInfo;

export interface ResolvedValues {
  readonly data: Record<string, unknown>;
  readonly sources: Record<string, Source>;
  readonly issues: Issue[];
}

const DIGITS = /^\d+$/;

function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

function applySchemaResult(
  result: StandardSchemaV1.Result<unknown>,
  key: string,
  data: Record<string, unknown>,
  issues: Issue[],
): void {
  if (result.issues) {
    for (let j = 0; j < result.issues.length; j++) {
      const issue = result.issues[j] as StandardSchemaV1.Issue;
      const path =
        issue.path?.map((segment) =>
          typeof segment === "object" ? segment.key : segment,
        ) ?? [];
      issues.push({
        code: "validation",
        severity: "error",
        message: issue.message,
        path: [key, ...path],
      });
    }
  } else {
    assign(data, key, result.value);
  }
}

export async function resolveValues(
  members: readonly Binding[],
  inputs: ReadonlyMap<string, unknown>,
  options: ParseOptions,
): Promise<ResolvedValues> {
  const cliValues: unknown[] = new Array(members.length);
  for (let i = 0; i < members.length; i++) {
    const key = (members[i] as Binding).key;
    cliValues[i] = inputs.has(key) ? inputs.get(key) : UNSET;
  }
  return resolveValuesArray(members, cliValues, options);
}

export function resolveValuesArray(
  members: readonly Binding[],
  cliValues: readonly unknown[],
  options: ParseOptions,
): ResolvedValues | Promise<ResolvedValues> {
  const data: Record<string, unknown> = {};
  const sources: Record<string, Source> = {};
  const issues: Issue[] = [];
  const env = options.env;
  const config = options.config;
  const len = members.length;

  for (let i = 0; i < len; i++) {
    const member = members[i] as Binding;
    const key = member.key;
    const cliVal = cliValues[i];
    let source: Source = "absent";
    let raw: unknown;

    if (member.kind === "rest") {
      if (cliVal !== UNSET) {
        raw = cliVal;
        source = "cli";
      } else {
        raw = [];
      }
      assign(sources, key, source);
      assign(data, key, raw);
      continue;
    }

    if (cliVal !== UNSET) {
      raw = cliVal;
      source = "cli";
    } else if (
      env !== undefined &&
      member.kind !== "argument" &&
      member.env !== undefined &&
      Object.hasOwn(env, member.env) &&
      env[member.env] !== undefined
    ) {
      raw = env[member.env];
      source = "env";
    } else if (
      config !== undefined &&
      Object.hasOwn(config, key) &&
      config[key] !== undefined
    ) {
      raw = config[key];
      source = "config";
    }

    assign(sources, key, source);

    if (member.kind === "flag") {
      if (source === "env" && typeof raw === "string") {
        const normalized = raw.trim().toLowerCase();
        if (
          normalized === "true" ||
          normalized === "1" ||
          normalized === "yes" ||
          normalized === "on"
        ) {
          raw = true;
        } else if (
          normalized === "false" ||
          normalized === "0" ||
          normalized === "no" ||
          normalized === "off"
        ) {
          raw = false;
        } else {
          issues.push({
            code: "invalid-env",
            severity: "error",
            message: `Invalid boolean environment value for ${key}`,
            path: [key],
          });
        }
      } else if (source === "config" && typeof raw !== "boolean") {
        issues.push({
          code: "invalid-config",
          severity: "error",
          message: `Invalid boolean config value for ${key}`,
          path: [key],
        });
      }
      assign(data, key, source === "absent" ? (member.default ?? false) : raw);
      continue;
    }

    if (member.kind === "count") {
      if (source === "env" && typeof raw === "string") {
        const trimmed = raw.trim();
        if (DIGITS.test(trimmed)) raw = Number(trimmed);
      }
      if (
        source !== "absent" &&
        (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw < 0)
      ) {
        issues.push({
          code: "invalid-count",
          severity: "error",
          message: `Invalid count value for ${key}`,
          path: [key],
        });
      }
      assign(data, key, source === "absent" ? 0 : raw);
      continue;
    }

    if (source === "config") raw = normalizeConfig(raw, member.multiple);
    else if (source === "absent") raw = member.multiple ? [] : undefined;

    const result = member.schema["~standard"].validate(raw);
    if (isPromiseLike<StandardSchemaV1.Result<unknown>>(result)) {
      return finishAsync(
        result,
        i,
        members,
        cliValues,
        options,
        data,
        sources,
        issues,
      );
    }
    applySchemaResult(result, key, data, issues);
  }
  return { data, sources, issues };
}

async function finishAsync(
  firstPromise: PromiseLike<StandardSchemaV1.Result<unknown>>,
  startIndex: number,
  members: readonly Binding[],
  cliValues: readonly unknown[],
  options: ParseOptions,
  data: Record<string, unknown>,
  sources: Record<string, Source>,
  issues: Issue[],
): Promise<ResolvedValues> {
  applySchemaResult(
    await firstPromise,
    (members[startIndex] as Binding).key,
    data,
    issues,
  );
  const env = options.env;
  const config = options.config;
  for (let i = startIndex + 1; i < members.length; i++) {
    const member = members[i] as Binding;
    const key = member.key;
    const cliVal = cliValues[i];
    let source: Source = "absent";
    let raw: unknown;

    if (member.kind === "rest") {
      if (cliVal !== UNSET) {
        raw = cliVal;
        source = "cli";
      } else {
        raw = [];
      }
      assign(sources, key, source);
      assign(data, key, raw);
      continue;
    }

    if (cliVal !== UNSET) {
      raw = cliVal;
      source = "cli";
    } else if (
      env !== undefined &&
      member.kind !== "argument" &&
      member.env !== undefined &&
      Object.hasOwn(env, member.env) &&
      env[member.env] !== undefined
    ) {
      raw = env[member.env];
      source = "env";
    } else if (
      config !== undefined &&
      Object.hasOwn(config, key) &&
      config[key] !== undefined
    ) {
      raw = config[key];
      source = "config";
    }

    assign(sources, key, source);

    if (member.kind === "flag") {
      if (source === "env" && typeof raw === "string") {
        const normalized = raw.trim().toLowerCase();
        if (
          normalized === "true" ||
          normalized === "1" ||
          normalized === "yes" ||
          normalized === "on"
        ) {
          raw = true;
        } else if (
          normalized === "false" ||
          normalized === "0" ||
          normalized === "no" ||
          normalized === "off"
        ) {
          raw = false;
        } else {
          issues.push({
            code: "invalid-env",
            severity: "error",
            message: `Invalid boolean environment value for ${key}`,
            path: [key],
          });
        }
      } else if (source === "config" && typeof raw !== "boolean") {
        issues.push({
          code: "invalid-config",
          severity: "error",
          message: `Invalid boolean config value for ${key}`,
          path: [key],
        });
      }
      assign(data, key, source === "absent" ? (member.default ?? false) : raw);
      continue;
    }

    if (member.kind === "count") {
      if (source === "env" && typeof raw === "string") {
        const trimmed = raw.trim();
        if (DIGITS.test(trimmed)) raw = Number(trimmed);
      }
      if (
        source !== "absent" &&
        (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw < 0)
      ) {
        issues.push({
          code: "invalid-count",
          severity: "error",
          message: `Invalid count value for ${key}`,
          path: [key],
        });
      }
      assign(data, key, source === "absent" ? 0 : raw);
      continue;
    }

    if (source === "config") raw = normalizeConfig(raw, member.multiple);
    else if (source === "absent") raw = member.multiple ? [] : undefined;

    const result = await member.schema["~standard"].validate(raw);
    applySchemaResult(result, key, data, issues);
  }
  return { data, sources, issues };
}

function normalizeConfig(value: unknown, multiple: boolean): unknown {
  if (multiple) {
    if (!Array.isArray(value)) return value;
    return value.map(normalizeScalar);
  }
  return normalizeScalar(value);
}

function normalizeScalar(value: unknown): unknown {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  return value;
}

function assign(
  target: Record<string, unknown>,
  key: string,
  value: unknown,
): void {
  if (key === "__proto__") {
    Object.defineProperty(target, key, {
      configurable: true,
      enumerable: true,
      writable: true,
      value,
    });
  } else {
    target[key] = value;
  }
}
