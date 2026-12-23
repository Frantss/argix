import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { CommandDescriptor, Entry, LazyDescriptor } from "./descriptor.js";
import { extensionsOf } from "./extensions.js";
import { kebab, toList } from "./naming.js";
import { commandTag } from "./symbols.js";
import type {
  AnyCommand,
  Deprecated,
  Extensions,
  MemberDescriptor,
  ParserPolicy,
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

export interface CommandInfo extends Presentation {
  readonly kind: "command";
  readonly key: string | undefined;
  readonly name: string | undefined;
  readonly version: string | undefined;
  readonly aliases: readonly string[];
  readonly defaultCommand: string | undefined;
  readonly examples: readonly string[];
  readonly parser: ParserPolicy;
  readonly arguments: readonly ArgumentInfo[];
  readonly options: readonly OptionLikeInfo[];
  readonly rest: RestInfo | undefined;
  readonly commands: readonly (CommandInfo | LazyInfo)[];
}

const defaultPolicy: ParserPolicy = {
  shortGroups: true,
  shortAttachedValues: true,
  duplicates: "last",
};

const cache = new WeakMap<object, CommandInfo>();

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

function present(config: object): Presentation {
  const values = config as Record<string, unknown>;
  return {
    description: values.description as string | undefined,
    hidden: values.hidden === true,
    group: values.group as string | undefined,
    deprecated:
      values.deprecated === undefined
        ? undefined
        : Object.freeze({ ...(values.deprecated as object) }),
    extensions: extensionsOf(config),
  };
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
  const name: string = c.name ?? kebab(entry.key);
  const base = { key: entry.key, name, ...present(c) };
  switch (m.kind) {
    case "argument":
      return Object.freeze({
        kind: "argument",
        ...base,
        metavar: c.metavar ?? name.toUpperCase(),
        multiple: c.multiple === true,
        schema: schemaOf(m),
      });
    case "rest":
      return Object.freeze({ kind: "rest", ...base, metavar: c.metavar });
    case "option":
      return Object.freeze({
        kind: "option",
        ...base,
        aliases: Object.freeze([...toList(c.alias)]),
        metavar: c.metavar ?? name.toUpperCase(),
        multiple: c.multiple === true,
        env: c.env,
        schema: schemaOf(m),
      });
    case "flag":
      return Object.freeze({
        kind: "flag",
        ...base,
        aliases: Object.freeze([...toList(c.alias)]),
        default: c.default,
        negatable: c.negatable === true,
        env: c.env,
      });
    case "count":
      return Object.freeze({
        kind: "count",
        ...base,
        aliases: Object.freeze([...toList(c.alias)]),
        env: c.env,
      });
  }
}

function describe(
  descriptor: CommandDescriptor,
  key: string | undefined,
  inherited: ParserPolicy,
): CommandInfo {
  const meta = descriptor.meta;
  const parser: ParserPolicy = Object.freeze({
    shortGroups: descriptor.parser.shortGroups ?? inherited.shortGroups,
    shortAttachedValues:
      descriptor.parser.shortAttachedValues ?? inherited.shortAttachedValues,
    duplicates: descriptor.parser.duplicates ?? inherited.duplicates,
  });
  const args: ArgumentInfo[] = [];
  const options: OptionLikeInfo[] = [];
  const commands: (CommandInfo | LazyInfo)[] = [];
  let rest: RestInfo | undefined;
  for (const entry of descriptor.entries) {
    if (entry.type === "member") {
      const info = member(entry);
      if (info.kind === "argument") args.push(info);
      else if (info.kind === "rest") rest = info;
      else options.push(info);
    } else if (entry.type === "command") {
      commands.push(describe(entry.command, entry.key, parser));
    } else {
      commands.push(lazyInfo(entry.key, entry.lazy));
    }
  }
  return Object.freeze({
    kind: "command",
    key,
    name: meta.name ?? (key === undefined ? undefined : kebab(key)),
    version: meta.version,
    aliases: Object.freeze([...toList(meta.alias)]),
    defaultCommand: meta.defaultCommand,
    examples: Object.freeze([...(meta.examples ?? [])]),
    parser,
    arguments: Object.freeze(args),
    options: Object.freeze(options),
    rest,
    commands: Object.freeze(commands),
    ...present({ ...meta, ...descriptor.extensions }),
    extensions: Object.freeze({
      ...extensionsOf(meta),
      ...descriptor.extensions,
    }),
  });
}

function lazyInfo(key: string, lazy: LazyDescriptor): LazyInfo {
  return Object.freeze({
    kind: "lazy",
    key,
    name: lazy.config.name ?? kebab(key),
    aliases: Object.freeze([...toList(lazy.config.alias)]),
    ...present(lazy.config),
  });
}
