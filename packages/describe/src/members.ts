import type { StandardSchemaV1 } from "@standard-schema/spec";
import { DefinitionError, error } from "./issue.js";
import { toList, validName } from "./naming.js";
import {
  helpTag,
  memberTag,
  metaTag,
  parserTag,
  versionTag,
} from "./symbols.js";
import type {
  Argument,
  ArgumentConfig,
  Count,
  CountConfig,
  Flag,
  FlagConfig,
  HelpConfig,
  ListSchema,
  MemberConfig,
  MemberKind,
  MetaConfig,
  Option,
  OptionConfig,
  ParserConfig,
  Rest,
  RestConfig,
  ScalarSchema,
  VersionConfig,
  VersionDeclaration,
} from "./types.js";

type Infer<S extends StandardSchemaV1> = StandardSchemaV1.InferOutput<S>;

const EMPTY_CONFIG: Readonly<MemberConfig> = Object.freeze({});

function freezeConfig<T extends object>(config: T | undefined): Readonly<T> {
  if (config === undefined) return EMPTY_CONFIG as Readonly<T>;
  const keys = Object.keys(config);
  const symbols = Object.getOwnPropertySymbols(config);
  if (keys.length === 0 && symbols.length === 0) {
    return EMPTY_CONFIG as Readonly<T>;
  }
  const copy: Record<PropertyKey, unknown> = {};
  const src = config as Record<PropertyKey, unknown>;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i] as string;
    const value = src[key];
    copy[key] = Array.isArray(value)
      ? Object.freeze([...value])
      : value !== null && typeof value === "object"
        ? Object.freeze({ ...value })
        : value;
  }
  for (let i = 0; i < symbols.length; i++) {
    const sym = symbols[i] as symbol;
    if (!Object.prototype.propertyIsEnumerable.call(config, sym)) continue;
    const value = src[sym];
    copy[sym] = Array.isArray(value) ? Object.freeze([...value]) : value;
  }
  return Object.freeze(copy) as Readonly<T>;
}

function make(
  kind: MemberKind,
  schema: StandardSchemaV1 | undefined,
  config: object | undefined,
): unknown {
  if (kind === "argument" || kind === "option") {
    const std = (
      schema as { "~standard"?: { validate?: unknown } } | undefined
    )?.["~standard"];
    if (
      typeof std !== "object" ||
      std === null ||
      typeof std.validate !== "function"
    ) {
      throw new DefinitionError([
        error("invalid-schema", `${kind}() requires a Standard Schema value`),
      ]);
    }
  }
  const frozen = freezeConfig(config);
  return Object.freeze({
    [memberTag]: Object.freeze({
      kind,
      schema,
      config: frozen as MemberConfig,
    }),
  });
}

export function argument<S extends StandardSchemaV1>(
  schema: ScalarSchema<S>,
  config?: ArgumentConfig & { readonly multiple?: false },
): Argument<Infer<S>>;
export function argument<S extends StandardSchemaV1>(
  schema: ListSchema<S>,
  config: ArgumentConfig & { readonly multiple: true },
): Argument<Infer<S>>;
export function argument(schema: StandardSchemaV1, config?: object): unknown {
  return make("argument", schema, config);
}

export function option<
  S extends StandardSchemaV1,
  const C extends OptionConfig & { readonly multiple?: false } = Record<
    never,
    never
  >,
>(schema: ScalarSchema<S>, config?: C): Option<Infer<S>, NoInfer<C>>;
export function option<
  S extends StandardSchemaV1,
  const C extends OptionConfig & { readonly multiple: true },
>(schema: ListSchema<S>, config: C): Option<Infer<S>, NoInfer<C>>;
export function option(schema: StandardSchemaV1, config?: object): unknown {
  return make("option", schema, config);
}

export function flag<const C extends FlagConfig = Record<never, never>>(
  config?: C,
): Flag<NoInfer<C>> {
  return make("flag", undefined, config) as Flag<NoInfer<C>>;
}

export function count<const C extends CountConfig = Record<never, never>>(
  config?: C,
): Count<NoInfer<C>> {
  return make("count", undefined, config) as Count<NoInfer<C>>;
}

export function rest(config?: RestConfig): Rest {
  return make("rest", undefined, config) as Rest;
}

export function meta<const T extends MetaConfig>(
  config: T & Record<Exclude<keyof T, keyof MetaConfig>, never>,
): { readonly [metaTag]: T } {
  return Object.freeze({ [metaTag]: freezeConfig(config) as T });
}

export function parser<const T extends ParserConfig>(
  config: T,
): { readonly [parserTag]: T } {
  return Object.freeze({ [parserTag]: freezeConfig(config) as T });
}

function requestConfig(config: HelpConfig): HelpConfig {
  if (!toList(config.alias).every(validName))
    throw new DefinitionError([error("invalid-name", "Invalid request alias")]);
  return freezeConfig(config);
}

export function help(config: HelpConfig | false = {}): {
  readonly [helpTag]: HelpConfig | false;
} {
  return Object.freeze({
    [helpTag]: config === false ? false : requestConfig(config),
  });
}

export function version(
  value: string,
  config: VersionConfig = {},
): { readonly [versionTag]: VersionDeclaration } {
  if (typeof value !== "string" || !value.trim())
    throw new DefinitionError([
      error("invalid-version", "version() requires a non-empty string"),
    ]);
  return Object.freeze({
    [versionTag]: Object.freeze({ value, config: requestConfig(config) }),
  });
}
