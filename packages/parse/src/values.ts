import type {
  ArgumentInfo,
  Issue,
  OptionLikeInfo,
  RestInfo,
} from "@argix/describe";

export type Source = "cli" | "env" | "config" | "absent";

export interface ParseOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly config?: Readonly<Record<string, unknown>>;
}

export type Binding = OptionLikeInfo | ArgumentInfo | RestInfo;

export async function resolveValues(
  members: readonly Binding[],
  inputs: ReadonlyMap<string, unknown>,
  options: ParseOptions,
): Promise<{
  data: Record<string, unknown>;
  sources: Record<string, Source>;
  issues: Issue[];
}> {
  const data: Record<string, unknown> = {};
  const sources: Record<string, Source> = {};
  const issues: Issue[] = [];
  for (const member of members) {
    let source: Source = "absent";
    let raw: unknown;
    if (member.kind === "rest") {
      raw = inputs.has(member.key) ? inputs.get(member.key) : [];
      source = inputs.has(member.key) ? "cli" : "absent";
    } else if (inputs.has(member.key)) {
      raw = inputs.get(member.key);
      source = "cli";
    } else if (
      member.kind !== "argument" &&
      member.env !== undefined &&
      Object.hasOwn(options.env ?? {}, member.env) &&
      options.env?.[member.env] !== undefined
    ) {
      raw = options.env[member.env];
      source = "env";
    } else if (
      Object.hasOwn(options.config ?? {}, member.key) &&
      options.config?.[member.key] !== undefined
    ) {
      raw = options.config?.[member.key];
      source = "config";
    }

    assign(sources, member.key, source);
    if (member.kind === "rest") {
      assign(data, member.key, raw);
      continue;
    }
    if (member.kind === "flag") {
      if (source === "env" && typeof raw === "string") {
        const normalized = raw.trim().toLowerCase();
        if (["true", "1", "yes", "on"].includes(normalized)) raw = true;
        else if (["false", "0", "no", "off"].includes(normalized)) raw = false;
        else
          issues.push({
            code: "invalid-env",
            severity: "error",
            message: `Invalid boolean environment value for ${member.key}`,
            path: [member.key],
          });
      }
      if (source === "config" && typeof raw !== "boolean") {
        issues.push({
          code: "invalid-config",
          severity: "error",
          message: `Invalid boolean config value for ${member.key}`,
          path: [member.key],
        });
      }
      assign(
        data,
        member.key,
        source === "absent" ? (member.default ?? false) : raw,
      );
      continue;
    }
    if (member.kind === "count") {
      if (
        source === "env" &&
        typeof raw === "string" &&
        /^\d+$/.test(raw.trim())
      )
        raw = Number(raw.trim());
      if (
        source !== "absent" &&
        (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw < 0)
      ) {
        issues.push({
          code: "invalid-count",
          severity: "error",
          message: `Invalid count value for ${member.key}`,
          path: [member.key],
        });
      }
      assign(data, member.key, source === "absent" ? 0 : raw);
      continue;
    }
    if (source === "config") raw = normalizeConfig(raw, member.multiple);
    else if (source === "absent") raw = member.multiple ? [] : undefined;

    const result = await member.schema["~standard"].validate(raw);
    if (result.issues) {
      for (const issue of result.issues) {
        const path =
          issue.path?.map((segment) =>
            typeof segment === "object" ? segment.key : segment,
          ) ?? [];
        issues.push({
          code: "validation",
          severity: "error",
          message: issue.message,
          path: [member.key, ...path],
        });
      }
    } else {
      assign(data, member.key, result.value);
    }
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
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    writable: true,
    value,
  });
}
