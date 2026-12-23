import type { StandardSchemaV1 } from "@standard-schema/spec";
import { loadDescriptor } from "./command.js";
import type { CommandDescriptor, Entry, LazyDescriptor } from "./descriptor.js";
import { EMPTY_EXTENSIONS, extensionsOf } from "./extensions.js";
import { DefinitionError, error } from "./issue.js";
import { EMPTY_STRING_ARRAY, kebab, spell } from "./naming.js";
import { commandTag } from "./symbols.js";
import type {
  AnyCommand,
  Deprecated,
  Extensions,
  HelpConfig,
  MemberDescriptor,
  ParserPolicy,
  VersionConfig,
} from "./types.js";

interface Presentation {
  readonly description: string | undefined;
  readonly hidden: boolean;
  readonly group: string | undefined;
  readonly deprecated: Deprecated | undefined;
  readonly extensions: Extensions;
}

export interface ArgumentInfo extends Presentation {
  readonly kind: "argument";
  readonly key: string;
  readonly name: string;
  readonly metavar: string | undefined;
  readonly multiple: boolean;
  readonly schema: StandardSchemaV1;
  readonly required: boolean | undefined;
  readonly defaultDescription: string | undefined;
}

export interface RestInfo extends Presentation {
  readonly kind: "rest";
  readonly key: string;
  readonly name: string;
  readonly metavar: string | undefined;
}

export interface OptionInfo extends Presentation {
  readonly kind: "option";
  readonly key: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly metavar: string | undefined;
  readonly multiple: boolean;
  readonly env: string | undefined;
  readonly schema: StandardSchemaV1;
  readonly required: boolean | undefined;
  readonly defaultDescription: string | undefined;
}

export interface FlagInfo extends Presentation {
  readonly kind: "flag";
  readonly key: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly default: boolean | undefined;
  readonly negatable: boolean;
  readonly env: string | undefined;
}

export interface CountInfo extends Presentation {
  readonly kind: "count";
  readonly key: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly env: string | undefined;
}

export type OptionLikeInfo = OptionInfo | FlagInfo | CountInfo;

export interface LazyInfo extends Presentation {
  readonly kind: "lazy";
  readonly key: string;
  readonly name: string;
  readonly aliases: readonly string[];
}

export interface BuiltinInfo {
  readonly aliases: readonly string[];
  readonly description: string;
  readonly hidden: boolean;
}

export interface CommandInfo extends Presentation {
  readonly kind: "command";
  readonly key: string | undefined;
  readonly name: string | undefined;
  readonly version: string | undefined;
  readonly help: BuiltinInfo | undefined;
  readonly versionFlag: BuiltinInfo | undefined;
  readonly aliases: readonly string[];
  readonly defaultCommand: string | undefined;
  readonly examples: readonly string[];
  readonly parser: ParserPolicy;
  readonly arguments: readonly ArgumentInfo[];
  readonly options: readonly OptionLikeInfo[];
  readonly rest: RestInfo | undefined;
  readonly commands: readonly (CommandInfo | LazyInfo)[];
}

const defaultPolicy: ParserPolicy = Object.freeze({
  shortGroups: true,
  shortAttachedValues: true,
  duplicates: "last",
  unknownOptions: "ignore",
  optionPlacement: "scoped",
  optionValues: "safe",
});

const EMPTY_ARGS: readonly ArgumentInfo[] = Object.freeze([]);
const EMPTY_OPTIONS: readonly OptionLikeInfo[] = Object.freeze([]);
const EMPTY_COMMANDS: readonly (CommandInfo | LazyInfo)[] = Object.freeze([]);

type Requests = Pick<CommandInfo, "help" | "version" | "versionFlag">;
const defaultRequests: Requests = {
  help: builtin({}, "h"),
  version: undefined,
  versionFlag: undefined,
};

function requestsFor(
  descriptor: CommandDescriptor,
  inherited: Requests,
): Requests {
  if (descriptor.help === undefined && descriptor.version === undefined)
    return inherited;
  const help =
    descriptor.help === undefined
      ? inherited.help
      : builtin(descriptor.help, "h");
  const versionFlag = descriptor.version
    ? builtin(descriptor.version.config, "V")
    : inherited.versionFlag;
  if (help && versionFlag) {
    const names = new Set(["help", ...help.aliases]);
    for (const alias of ["version", ...versionFlag.aliases]) {
      if (names.has(alias))
        throw new DefinitionError([
          error(
            "duplicate-spelling",
            `Help and version both use ${spell(alias)}`,
          ),
        ]);
    }
  }
  return {
    help,
    version: descriptor.version?.value ?? inherited.version,
    versionFlag,
  };
}
const cache = new WeakMap<object, CommandInfo>();
const lazySources = new WeakMap<
  LazyInfo,
  { descriptor: LazyDescriptor; parser: ParserPolicy; requests: Requests }
>();
const resolved = new WeakMap<
  LazyDescriptor,
  Map<string, Promise<CommandInfo>>
>();

export function inspect(cli: AnyCommand): CommandInfo {
  const descriptor = (cli as unknown as Record<symbol, unknown>)[commandTag] as
    | CommandDescriptor
    | undefined;
  if (descriptor === undefined)
    throw new TypeError("inspect() expects a command");
  const cached = cache.get(descriptor);
  if (cached !== undefined) return cached;
  const info = describe(descriptor, undefined, defaultPolicy);
  cache.set(descriptor, info);
  return info;
}

function freezeAliases(
  value: string | readonly string[] | undefined,
): readonly string[] {
  if (value === undefined) return EMPTY_STRING_ARRAY;
  if (typeof value === "string") return Object.freeze([value]);
  return value.length === 0
    ? EMPTY_STRING_ARRAY
    : Object.isFrozen(value)
      ? value
      : Object.freeze([...value]);
}

function freezeDeprecated(value: unknown): Deprecated | undefined {
  return value === undefined
    ? undefined
    : Object.freeze({ ...(value as Deprecated) });
}

function schemaOf(member: MemberDescriptor): StandardSchemaV1 {
  if (member.schema === undefined)
    throw new TypeError(`inspect() expected a schema for ${member.kind}`);
  return member.schema;
}

function member(
  entry: Extract<Entry, { type: "member" }>,
): ArgumentInfo | RestInfo | OptionLikeInfo {
  const m: MemberDescriptor = entry.member;
  const c = m.config;
  const name = entry.name;
  const description = c.description;
  const hidden = c.hidden === true;
  const group = c.group;
  const deprecated = freezeDeprecated(c.deprecated);
  const extensions = extensionsOf(c);
  switch (m.kind) {
    case "argument":
      return Object.freeze({
        kind: "argument",
        key: entry.key,
        name,
        description,
        hidden,
        group,
        deprecated,
        extensions,
        metavar: c.metavar ?? name.toUpperCase(),
        multiple: c.multiple === true,
        schema: schemaOf(m),
        required: c.required,
        defaultDescription: c.defaultDescription,
      });
    case "rest":
      return Object.freeze({
        kind: "rest",
        key: entry.key,
        name,
        description,
        hidden,
        group,
        deprecated,
        extensions,
        metavar: c.metavar,
      });
    case "option":
      return Object.freeze({
        kind: "option",
        key: entry.key,
        name,
        description,
        hidden,
        group,
        deprecated,
        extensions,
        aliases: freezeAliases(c.alias),
        metavar: c.metavar ?? name.toUpperCase(),
        multiple: c.multiple === true,
        env: c.env,
        schema: schemaOf(m),
        required: c.required,
        defaultDescription: c.defaultDescription,
      });
    case "flag":
      return Object.freeze({
        kind: "flag",
        key: entry.key,
        name,
        description,
        hidden,
        group,
        deprecated,
        extensions,
        aliases: freezeAliases(c.alias),
        default: c.default,
        negatable: c.negatable === true,
        env: c.env,
      });
    case "count":
      return Object.freeze({
        kind: "count",
        key: entry.key,
        name,
        description,
        hidden,
        group,
        deprecated,
        extensions,
        aliases: freezeAliases(c.alias),
        env: c.env,
      });
  }
}

function describe(
  descriptor: CommandDescriptor,
  key: string | undefined,
  inherited: ParserPolicy,
  inheritedRequests: Requests = defaultRequests,
): CommandInfo {
  const requests = requestsFor(descriptor, inheritedRequests);
  const meta = descriptor.meta;
  const dp = descriptor.parser;
  const parser: ParserPolicy =
    dp.shortGroups === undefined &&
    dp.shortAttachedValues === undefined &&
    dp.duplicates === undefined &&
    dp.unknownOptions === undefined &&
    dp.optionPlacement === undefined &&
    dp.optionValues === undefined
      ? inherited
      : Object.freeze({
          shortGroups: dp.shortGroups ?? inherited.shortGroups,
          shortAttachedValues:
            dp.shortAttachedValues ?? inherited.shortAttachedValues,
          duplicates: dp.duplicates ?? inherited.duplicates,
          unknownOptions: dp.unknownOptions ?? inherited.unknownOptions,
          optionPlacement: dp.optionPlacement ?? inherited.optionPlacement,
          optionValues: dp.optionValues ?? inherited.optionValues,
        });

  let args: ArgumentInfo[] | undefined;
  let options: OptionLikeInfo[] | undefined;
  let commands: (CommandInfo | LazyInfo)[] | undefined;
  let rest: RestInfo | undefined;
  const entries = descriptor.entries;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i] as Entry;
    if (entry.type === "member") {
      const info = member(entry);
      if (info.kind === "argument") {
        if (args === undefined) args = [];
        args.push(info);
      } else if (info.kind === "rest") {
        rest = info;
      } else {
        if (options === undefined) options = [];
        options.push(info);
      }
    } else if (entry.type === "command") {
      if (commands === undefined) commands = [];
      commands.push(describe(entry.command, entry.key, parser, requests));
    } else {
      const info = lazyInfo(entry.key, entry.lazy);
      lazySources.set(info, { descriptor: entry.lazy, parser, requests });
      if (commands === undefined) commands = [];
      commands.push(info);
    }
  }
  const metaExt = extensionsOf(meta);
  const descExt = descriptor.extensions;
  const extensions =
    metaExt === EMPTY_EXTENSIONS
      ? descExt
      : descExt === EMPTY_EXTENSIONS
        ? metaExt
        : Object.freeze({ ...metaExt, ...descExt });

  return Object.freeze({
    kind: "command",
    key,
    name: meta.name ?? (key === undefined ? undefined : kebab(key)),
    help: requests.help,
    version: requests.version,
    versionFlag: requests.versionFlag,
    aliases: freezeAliases(meta.alias),
    defaultCommand: meta.defaultCommand,
    examples:
      meta.examples === undefined || meta.examples.length === 0
        ? EMPTY_STRING_ARRAY
        : meta.examples,
    parser,
    arguments: args === undefined ? EMPTY_ARGS : Object.freeze(args),
    options: options === undefined ? EMPTY_OPTIONS : Object.freeze(options),
    rest,
    commands: commands === undefined ? EMPTY_COMMANDS : Object.freeze(commands),
    description: meta.description,
    hidden: meta.hidden === true,
    group: meta.group,
    deprecated: freezeDeprecated(meta.deprecated),
    extensions,
  });
}

function builtin(
  config: HelpConfig | VersionConfig | false,
  fallback: string,
): BuiltinInfo | undefined {
  if (config === false) return undefined;
  return Object.freeze({
    aliases: freezeAliases(config.alias ?? fallback),
    description:
      config.description ?? (fallback === "h" ? "Show help" : "Show version"),
    hidden: config.hidden === true,
  });
}

function lazyInfo(key: string, lazy: LazyDescriptor): LazyInfo {
  const c = lazy.config;
  return Object.freeze({
    kind: "lazy",
    key,
    name: c.name ?? kebab(key),
    aliases: freezeAliases(c.alias),
    description: c.description,
    hidden: c.hidden === true,
    group: c.group,
    deprecated: freezeDeprecated(c.deprecated),
    extensions: extensionsOf(c),
  });
}

export function resolveCommand(entry: LazyInfo): Promise<CommandInfo> {
  const source = lazySources.get(entry);
  if (source === undefined)
    return Promise.reject(
      new TypeError("resolveCommand() expects lazy info from inspect()"),
    );
  const instances =
    resolved.get(source.descriptor) ?? new Map<string, Promise<CommandInfo>>();
  const key = JSON.stringify([entry.key, source.parser, source.requests]);
  const cached = instances.get(key);
  if (cached !== undefined) return cached;
  const pending = loadDescriptor(source.descriptor).then((command) => {
    const descriptor = (command as unknown as Record<symbol, unknown>)[
      commandTag
    ] as CommandDescriptor;
    const loaded = describe(
      descriptor,
      entry.key,
      source.parser,
      source.requests,
    );
    const config = source.descriptor.config;
    return Object.freeze({
      ...loaded,
      name: entry.name,
      aliases: entry.aliases,
      description: entry.description ?? loaded.description,
      hidden: config.hidden ?? loaded.hidden,
      deprecated: entry.deprecated ?? loaded.deprecated,
      group: entry.group ?? loaded.group,
      extensions: Object.freeze({ ...loaded.extensions, ...entry.extensions }),
    });
  });
  instances.set(key, pending);
  resolved.set(source.descriptor, instances);
  pending.catch(() => instances.delete(key));
  return pending;
}
